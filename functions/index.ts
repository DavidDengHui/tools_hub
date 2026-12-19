const ISSUE_COMMENTS_URL = "https://cdn.gh-proxy.org/https://api.github.com/repos/DavidDengHui/tools_hub/issues/1/comments?per_page=100";
const downloads = {
  "hg5382a-windows-1.1.0": {
    url: "https://cdn.gh-proxy.org/https://github.com/DavidDengHui/HG5382A-Compact/releases/download/v1.1.0/HG5382A.Compact-1.1.0.exe",
    filename: "HG5382A.Compact-1.1.0.exe",
    contentType: "application/vnd.microsoft.portable-executable",
    size: 2819584
  },
  "hg5382a-unix-1.1.0": {
    url: "https://cdn.gh-proxy.org/https://github.com/DavidDengHui/HG5382A-Compact/releases/download/v1.1.0/HG5382A_ConfigTool-1.1.0.sh",
    filename: "HG5382A_ConfigTool-1.1.0.sh",
    contentType: "application/x-sh",
    size: 2630249
  },
  "hg5382a-windows-1.0.0": {
    url: "https://cdn.gh-proxy.org/https://github.com/DavidDengHui/HG5382A-Compact/releases/download/v1.0.0/HG5382A_ConfigTool-1.0.0.exe",
    filename: "HG5382A_ConfigTool-1.0.0.exe",
    contentType: "application/vnd.microsoft.portable-executable",
    size: 18552837
  },
  "hg5382a-unix-1.0.0": {
    url: "https://cdn.gh-proxy.org/https://github.com/DavidDengHui/HG5382A-Compact/releases/download/v1.0.0/HG5382A_ConfigTool-1.0.0.sh",
    filename: "HG5382A_ConfigTool-1.0.0.sh",
    contentType: "application/x-sh",
    size: 2604109
  }
};

function relativePath(pathname) {
  return pathname.replace(/^\/(?:functions\/v1\/)?app(?:-d[0-9a-f]{32})?(?=\/|$)/, "") || "/";
}

function notFound() {
  return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
}

function proxyGithubUrl(value) {
  const url = String(value || "").trim();
  return /^https:\/\/(?:raw\.githubusercontent\.com|github\.com)\//i.test(url) ? "https://cdn.gh-proxy.org/" + url : url;
}

function proxyToolItem(item) {
  if (!item || typeof item !== "object") return item;
  const copy = { ...item };
  for (const key of ["iconURL", "sourceWebsite", "page"]) {
    if (copy[key]) copy[key] = proxyGithubUrl(copy[key]);
  }
  if (Array.isArray(copy.downloads)) {
    copy.downloads = copy.downloads.map(function (download) {
      return { ...download, file: proxyGithubUrl(download.file) };
    });
  }
  if (Array.isArray(copy.downloadVersions)) {
    copy.downloadVersions = copy.downloadVersions.map(function (entry) {
      return {
        ...entry,
        downloads: Array.isArray(entry.downloads) ? entry.downloads.map(function (download) {
          return { ...download, file: proxyGithubUrl(download.file) };
        }) : []
      };
    });
  }
  if (copy.altstore && typeof copy.altstore === "object") {
    copy.altstore = { ...copy.altstore, iconURL: proxyGithubUrl(copy.altstore.iconURL) };
    if (Array.isArray(copy.altstore.versions)) {
      copy.altstore.versions = copy.altstore.versions.map(function (version) {
        return { ...version, downloadURL: proxyGithubUrl(version.downloadURL) };
      });
    }
  }
  return copy;
}

function extractJson(body) {
  const raw = String(body || "").trim();
  if (!/^```json/i.test(raw) && !raw.startsWith("{") && !raw.startsWith("[")) return null;
  const blocks = raw.match(/```json\s*([\s\S]*?)```/gi) || [];
  const candidates = blocks.length ? blocks : [String(body || "")];
  for (const candidate of candidates) {
    const text = candidate.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
    try {
      return JSON.parse(text);
    } catch (_error) {
      continue;
    }
  }
  return null;
}

function extractSourceUrl(body) {
  const raw = String(body || "").trim().replace(/^`+|`+$/g, "");
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? proxyGithubUrl(url.href) : null;
  } catch (_error) {
    return null;
  }
}

async function fetchSourcePayload(url) {
  const candidates = [url];
  const parsed = new URL(url);
  if (parsed.hostname === "raw.githubusercontent.com") {
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length >= 4) {
      candidates.push("https://cdn.jsdelivr.net/gh/" + parts[0] + "/" + parts[1] + "@" + parts[2] + "/" + parts.slice(3).join("/"));
    }
  }
  let lastError = null;
  for (const candidate of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(candidate, {
        cache: "no-store",
        headers: { accept: "application/json" },
        signal: controller.signal
      });
      if (!response.ok) throw new Error("source_unavailable");
      const text = await response.text();
      if (text.length > 2_000_000) throw new Error("source_too_large");
      return JSON.parse(text);
    } catch (error) {
      lastError = error;
      console.error("source_fetch_failed", candidate, String(error));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error("source_unavailable");
}

function isBetaVersion(version) {
  const value = version && typeof version === "object" ? version.version : version;
  const text = String(value || "");
  return /(?:^|[-._])beta(?:[.\-_]|$)/i.test(text) || Boolean(version && typeof version === "object" && (version.prerelease === true || version.channel === "beta"));
}

function altstoreVersionListFromApp(app) {
  const versions = new Map();
  function add(version) {
    if (isPlainObject(version) && version.version) versions.set(String(version.version), version);
  }
  if (app && Array.isArray(app.versions)) app.versions.forEach(add);
  if (app && Array.isArray(app.releaseTracks)) {
    app.releaseTracks.forEach(function (track) {
      if (isPlainObject(track) && Array.isArray(track.releases)) track.releases.forEach(add);
    });
  }
  return Array.from(versions.values());
}

function normalizeAltStore(source) {
  if (!source || !Array.isArray(source.apps)) return null;
  return source.apps.map(function (app) {
    const versions = altstoreVersionListFromApp(app);
    versions.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
    const latest = versions[0] || {};
    const latestFormal = versions.find(function (version) { return !isBetaVersion(version); }) || {};
    const showcase = latestFormal.version ? latestFormal : latest;
    const id = String(app.identifier || app.bundleIdentifier || app.name || "").trim();
    const licenseNotes = versions.map(function (version) {
      return [version.requiresLicense ? "需要授权" : "", version.trialNote || ""].filter(Boolean).join("；");
    }).filter(Boolean);
    return {
      id: id,
      name: String(app.name || id),
      shortName: String(app.name || id),
      category: "AltStore 软件源",
      tagline: String(app.subtitle || showcase.tagline || source.subtitle || "来自 AltStore 软件源"),
      description: String(showcase.localizedDescription || showcase.description || app.localizedDescription || app.description || source.description || source.subtitle || ""),
      version: String(showcase.version || ""),
      updated: String(showcase.date || ""),
      platforms: ["iOS", "iPadOS"],
      accent: String(app.tintColor || source.tintColor || "#2563eb"),
      iconURL: app.iconURL || source.iconURL || "",
      developerName: String(app.developerName || ""),
      minOSVersion: String(showcase.minOSVersion || app.minOSVersion || ""),
      permissions: Array.isArray(app.permissions) ? app.permissions : (Array.isArray(app.appPermissions) ? app.appPermissions : []),
      sourceName: String(source.name || "AltStore 软件源"),
      sourceDescription: String(source.description || ""),
      sourceWebsite: String(source.website || ""),
      sourceNews: Array.isArray(source.news) ? source.news : [],
      kind: "altstore",
      altstore: app,
      altstoreSource: source,
      downloads: showcase.downloadURL ? [{
        label: "下载 v" + String(showcase.version || "最新版"),
        detail: [showcase.size ? formatSize(showcase.size) : "", showcase.minOSVersion ? "最低 " + showcase.minOSVersion : "", showcase.buildVersion ? "Build " + showcase.buildVersion : ""].filter(Boolean).join(" · "),
        file: showcase.downloadURL,
        size: formatSize(showcase.size)
      }] : [],
      features: [],
      steps: ["在 AltStore 中添加该软件源。", "选择此应用并下载最新版本。"],
      requirements: [showcase.minOSVersion ? "最低系统版本：" + showcase.minOSVersion : "支持 AltStore 的 iOS/iPadOS 设备", app.developerName ? "开发者：" + app.developerName : "AltStore 软件源", licenseNotes[0] || ""].filter(Boolean),
      changelog: versions.map(function (version) {
        const stage = isBetaVersion(version) ? "测试版" : "正式版";
        const meta = [stage, version.buildVersion ? "Build " + version.buildVersion : "", version.systemImage || "", version.requiresLicense ? "需要授权" : "免费版", version.trialNote || ""].filter(Boolean).join(" · ");
        return {
          version: version.version || "",
          date: version.date || "",
          text: version.localizedDescription || version.description || version.releaseNotes || "",
          meta: meta,
          stage: isBetaVersion(version) ? "beta" : "formal"
        };
      })
    };
  }).filter(function (item) { return item.id; });
}

function formatSize(value) {
  if (value === undefined || value === null || value === "") return "";
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) return String(value);
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1) + " MB";
  return Math.max(1, Math.round(bytes / 1024)) + " KB";
}

function normalizeAppPermissions(value) {
  if (!isPlainObject(value)) return {};
  const copy = { ...value };
  copy.entitlements = Array.isArray(value.entitlements) ? value.entitlements.filter(function (item) {
    return typeof item === "string" && item.trim().length > 0;
  }) : [];
  copy.privacy = isPlainObject(value.privacy) ? { ...value.privacy } : {};
  return copy;
}

function normalizePayload(value) {
  if (value && Array.isArray(value.apps)) {
    const normalized = normalizeAltStore(value);
    return normalized ? normalized.map(proxyToolItem) : null;
  }
  if (Array.isArray(value)) return value.map(proxyToolItem);
  if (value && Array.isArray(value.tools)) return value.tools.map(proxyToolItem);
  if (isPlainObject(value) && value.id) return [proxyToolItem(value)];
  return null;
}

function isPlainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}

function mergeNamedItems(existing, incoming, key, sortByDate) {
  const items = new Map();
  function add(item) {
    if (!isPlainObject(item)) return;
    const identity = String(item[key] || item.label || item.file || item.date || JSON.stringify(item));
    items.set(identity, item);
  }
  if (Array.isArray(existing)) existing.forEach(add);
  if (Array.isArray(incoming)) incoming.forEach(add);
  const result = Array.from(items.values());
  if (sortByDate) result.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
  return result;
}

function mergeAltstoreSource(existing, incoming) {
  const result = { ...(isPlainObject(existing) ? existing : {}), ...incoming };
  if (Array.isArray(incoming.apps)) {
    const apps = new Map();
    function add(app) {
      if (!isPlainObject(app)) return;
      const id = String(app.bundleIdentifier || app.identifier || app.name || JSON.stringify(app));
      const previous = apps.get(id);
      const merged = previous ? { ...previous, ...app } : app;
      if (previous && Array.isArray(app.versions)) merged.versions = mergeNamedItems(previous.versions, app.versions, "version", true);
      apps.set(id, merged);
    }
    if (isPlainObject(existing) && Array.isArray(existing.apps)) existing.apps.forEach(add);
    incoming.apps.forEach(add);
    result.apps = Array.from(apps.values());
  }
  return result;
}

function mergeToolItem(existing, incoming) {
  if (!isPlainObject(existing) || !isPlainObject(incoming)) return incoming;
  const result = { ...existing };
  Object.keys(incoming).forEach(function (key) {
    const value = incoming[key];
    if (value === undefined) return;
    if (key === "changelog" || key === "downloadVersions") {
      result[key] = mergeNamedItems(existing[key], value, "version", true);
    } else if (key === "downloads") {
      result[key] = existing.kind === "altstore" || incoming.kind === "altstore" ? value : mergeNamedItems(existing[key], value, "label", false);
    } else if (key === "altstoreSource" && isPlainObject(value)) {
      result.altstoreSource = mergeAltstoreSource(existing.altstoreSource, value);
    } else if (key === "altstore" && isPlainObject(value)) {
      result.altstore = mergeToolItem(existing.altstore || {}, value);
      if (Array.isArray(value.versions)) result.altstore.versions = mergeNamedItems(existing.altstore && existing.altstore.versions, value.versions, "version", true);
    } else if (isPlainObject(value) && isPlainObject(existing[key])) {
      result[key] = mergeToolItem(existing[key], value);
    } else {
      result[key] = value;
    }
  });
  if (existing.kind === "altstore" || incoming.kind === "altstore") {
    const incomingNews = Array.isArray(incoming.sourceNews) ? incoming.sourceNews : [];
    const news = incomingNews.length ? incomingNews : (Array.isArray(existing.sourceNews) ? existing.sourceNews : []);
    if (news.length) {
      result.sourceNews = news;
      if (isPlainObject(result.altstoreSource)) result.altstoreSource = { ...result.altstoreSource, news: news };
    }
  }
  return result;
}

async function fetchTools() {
  const response = await fetch(ISSUE_COMMENTS_URL, { cache: "no-store" });
  if (!response.ok) throw new Error("github_unavailable");
  const comments = await response.json();
  if (!Array.isArray(comments)) throw new Error("github_invalid_response");
  const merged = new Map();
  for (const comment of comments) {
    let payload = extractJson(comment.body);
    if (!payload) {
      const sourceUrl = extractSourceUrl(comment.body);
      if (!sourceUrl) continue;
      try {
        payload = await fetchSourcePayload(sourceUrl);
      } catch (error) {
        console.error("source_fetch_failed", sourceUrl, String(error));
        continue;
      }
    }
    const tools = normalizePayload(payload);
    if (!tools) continue;
    for (const item of tools) {
      if (item && item.id) {
        const id = String(item.id);
        merged.set(id, mergeToolItem(merged.get(id), item));
      }
    }
  }
  if (!merged.size) throw new Error("tools_not_found");
  return Array.from(merged.values());
}

function altstoreApp(item) {
  const app = item.altstore && typeof item.altstore === "object" ? item.altstore : {};
  const id = String(app.bundleIdentifier || app.identifier || item.id || "");
  return {
    ...app,
    ...(app.downloadURL ? { downloadURL: proxyGithubUrl(app.downloadURL) } : {}),
    name: String(app.name || item.name || id),
    bundleIdentifier: id,
    identifier: String(app.identifier || id),
    subtitle: String(app.subtitle || item.tagline || ""),
    developerName: String(app.developerName || item.developerName || ""),
    iconURL: proxyGithubUrl(app.iconURL || item.iconURL),
    tintColor: String(app.tintColor || item.accent || "#2563eb"),
    category: String(app.category || "utilities"),
    localizedDescription: String(app.localizedDescription || app.description || item.description || ""),
    appPermissions: normalizeAppPermissions(app.appPermissions),
    minOSVersion: String(app.minOSVersion || item.minOSVersion || ""),
    versions: Array.isArray(app.versions) ? app.versions.map(function (version) {
      const normalized = { ...version };
      delete normalized.permissions;
      if (normalized.buildVersion === undefined || normalized.buildVersion === null) {
        normalized.buildVersion = String(version.version || "");
      } else {
        normalized.buildVersion = String(normalized.buildVersion);
      }
      normalized.downloadURL = proxyGithubUrl(version.downloadURL);
      return normalized;
    }) : []
  };
}

function altstoreSource(tools, preserveSource) {
  const altstoreTools = tools.filter(function (item) { return item.kind === "altstore"; });
  const first = altstoreTools[0] || {};
  const original = first.altstoreSource && typeof first.altstoreSource === "object" ? first.altstoreSource : {};
  const apps = altstoreTools.map(altstoreApp);
  if (preserveSource) {
    return {
      ...original,
      name: String(original.name || first.sourceName || "阿灰de小黑屋"),
      identifier: String(original.identifier || "com.daviddenghui.toolshub"),
      subtitle: String(original.subtitle || "小工具，大妙用！"),
      description: String(original.description || first.sourceDescription || ""),
      iconURL: proxyGithubUrl(original.iconURL || first.iconURL),
      website: proxyGithubUrl(original.website || first.sourceWebsite || "https://thub-sajbma2ryjz.qoder.zone"),
      tintColor: String(original.tintColor || first.accent || "#2563eb"),
      featuredApps: Array.isArray(original.featuredApps) ? original.featuredApps : apps.map(function (app) { return app.bundleIdentifier; }),
      apps: apps,
      news: Array.isArray(original.news) ? original.news : (Array.isArray(first.sourceNews) ? first.sourceNews : [])
    };
  }
  return {
    name: "阿灰de小黑屋",
    identifier: "com.daviddenghui.toolshub",
    subtitle: "小工具，大妙用！",
    description: "阿灰de小黑屋整合的 IPA 侧载工具源。",
    iconURL: "https://thub-sajbma2ryjz.qoder.zone/assets/logo-512.png",
    website: "https://thub-sajbma2ryjz.qoder.zone",
    tintColor: "#2563eb",
    featuredApps: apps.map(function (app) { return app.bundleIdentifier; }),
    apps: apps
  };
}

async function shellScriptResponse(scriptPath, headOnly) {
  const parts = scriptPath.split("/");
  if (!scriptPath.endsWith(".sh") || parts.some(function (part) { return !part || part === "." || part === ".."; })) return notFound();
  const apiPath = parts.map(encodeURIComponent).join("/");
  const response = await fetch("https://gitee.com/api/v5/repos/DavidDengHui/shell_tools/contents/" + apiPath + "?ref=master", { cache: "no-store" });
  if (!response.ok) return notFound();
  const data = await response.json();
  if (data.type !== "file" || data.encoding !== "base64" || typeof data.content !== "string") return notFound();
  const binary = atob(data.content.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, function (char) { return char.charCodeAt(0); });
  const filename = parts[parts.length - 1];
  const headers = new Headers({
    "content-type": "text/x-shellscript; charset=utf-8",
    "content-disposition": 'attachment; filename="' + filename + '"',
    "content-length": String(bytes.byteLength),
    "cache-control": "public, max-age=3600",
    "x-content-type-options": "nosniff"
  });
  return new Response(headOnly ? null : bytes, { headers });
}

Deno.serve(async function (request) {
  const url = new URL(request.url);
  const path = relativePath(url.pathname);

  if (path === "/health" && request.method === "GET") {
    return Response.json({ ok: true });
  }

  if (path === "/api/tools" && request.method === "GET") {
    try {
      const tools = await fetchTools();
      return Response.json({ tools: tools }, { headers: { "cache-control": "public, max-age=60", "content-type": "application/json; charset=utf-8" } });
    } catch (_error) {
      return new Response("Tool data temporarily unavailable", { status: 503, headers: { "cache-control": "no-store" } });
    }
  }

  if (path === "/altstore.json" && request.method === "GET") {
    try {
      return Response.json(altstoreSource(await fetchTools()), { headers: { "cache-control": "public, max-age=60", "content-type": "application/json; charset=utf-8" } });
    } catch (_error) {
      return new Response("AltStore source temporarily unavailable", { status: 503, headers: { "cache-control": "no-store" } });
    }
  }

  const altstoreMatch = path.match(/^\/altstore\/([^/]+)\.json$/);
  if (altstoreMatch && request.method === "GET") {
    try {
      const id = decodeURIComponent(altstoreMatch[1]);
      const tools = (await fetchTools()).filter(function (item) { return item.id === id; });
      if (!tools.length) return notFound();
      return Response.json(altstoreSource(tools, true), { headers: { "cache-control": "public, max-age=60", "content-type": "application/json; charset=utf-8" } });
    } catch (_error) {
      return new Response("AltStore source temporarily unavailable", { status: 503, headers: { "cache-control": "no-store" } });
    }
  }

  const shellMatch = path.match(/^\/shell-tools\/(.+)\.sh$/);
  if (shellMatch && (request.method === "GET" || request.method === "HEAD")) {
    try {
      const scriptPath = decodeURIComponent(shellMatch[1] + ".sh");
      return await shellScriptResponse(scriptPath, request.method === "HEAD");
    } catch (_error) {
      return new Response("Shell script temporarily unavailable", { status: 503, headers: { "cache-control": "no-store" } });
    }
  }

  if (path !== "/download" || (request.method !== "GET" && request.method !== "HEAD")) {
    return notFound();
  }

  const key = url.searchParams.get("file") || "";
  const item = downloads[key];
  if (!item) return notFound();

  const headers = new Headers({
    "content-type": item.contentType,
    "content-disposition": `attachment; filename="${item.filename}"`,
    "content-length": String(item.size),
    "cache-control": "public, max-age=3600",
    "x-content-type-options": "nosniff",
    "location": item.url
  });
  return new Response(null, { status: 302, headers });
});
