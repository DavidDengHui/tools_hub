(function () {
  "use strict";

  const PAGE_SIZE = 6;
  const ISSUE_COMMENTS_URL = "https://cdn.gh-proxy.org/https://api.github.com/repos/DavidDengHui/tools_hub/issues/1/comments?per_page=100";
  const state = { tools: [], page: 1 };

  const icons = {
    router: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 17h.01M11 17h.01M15 17h.01M6 10a6 6 0 0 1 12 0M12 4v1M3 7l2 1M21 7l-2 1"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4.5 6v5.5c0 4.5 3.2 7.7 7.5 9.5 4.3-1.8 7.5-5 7.5-9.5V6L12 3Z"/><path d="m9 12 2 2 4-4"/></svg>',
    auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4v16"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" stroke="none"/></svg>',
    light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/></svg>'
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function safeUrl(value) {
    const url = String(value || "").trim();
    return /^(https?:\/\/|\/(?!\/))/i.test(url) ? escapeHtml(url) : "";
  }

  function proxyGithubUrl(value) {
    const url = String(value || "").trim();
    return /^https:\/\/(?:raw\.githubusercontent\.com|github\.com)\//i.test(url) ? "https://cdn.gh-proxy.org/" + url : url;
  }

  function proxyToolItem(item) {
    if (!item || typeof item !== "object") return item;
    const copy = { ...item };
    ["iconURL", "sourceWebsite", "page"].forEach(function (key) {
      if (copy[key]) copy[key] = proxyGithubUrl(copy[key]);
    });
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

  function formatDescription(value) {
    const lines = String(value || "").replace(/\\r\\n|\\n|\\r/g, "\n").split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean);
    let html = "";
    let list = "";
    function flushList() {
      if (!list) return;
      html += '<ul class="description-list">' + list + "</ul>";
      list = "";
    }
    for (const line of lines) {
      const bullet = line.match(/^[•·\-]\s*(.+)$/);
      if (bullet) {
        list += "<li>" + escapeHtml(bullet[1]) + "</li>";
      } else {
        flushList();
        html += "<p>" + escapeHtml(line) + "</p>";
      }
    }
    flushList();
    return html || "<p>暂无详细介绍。</p>";
  }

  function formatSize(value) {
    if (value === undefined || value === null || value === "") return "";
    const bytes = Number(value);
    if (!Number.isFinite(bytes) || bytes <= 0) return String(value);
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1) + " MB";
    return Math.max(1, Math.round(bytes / 1024)) + " KB";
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
        permissions: app.permissions || [],
        sourceName: String(source.name || "AltStore 软件源"),
        sourceDescription: String(source.description || ""),
        sourceWebsite: String(source.website || ""),
        sourceNews: Array.isArray(source.news) ? source.news : [],
        kind: "altstore",
        altstore: app,
        altstoreSource: source,
        downloads: showcase.downloadURL ? [{
          label: "下载 v" + String(showcase.version || "最新版"),
          detail: [formatSize(showcase.size), showcase.minOSVersion ? "最低 " + showcase.minOSVersion : "", showcase.buildVersion ? "Build " + showcase.buildVersion : ""].filter(Boolean).join(" · "),
          file: showcase.downloadURL,
          size: formatSize(showcase.size)
        }] : [],
        features: [],
        steps: ["在 AltStore 中添加该软件源。", "选择此应用并下载最新版本。"],
        requirements: [showcase.minOSVersion ? "最低系统版本：" + showcase.minOSVersion : "支持 AltStore 的 iOS/iPadOS 设备", app.developerName ? "开发者：" + app.developerName : "AltStore 软件源", licenseNotes[0] || ""].filter(Boolean),
        changelog: versions.map(function (version, index) {
          const stage = isBetaVersion(version) ? "测试版" : "正式版";
          const meta = [stage, version.buildVersion ? "Build " + version.buildVersion : "", version.systemImage || "", version.requiresLicense ? "需要授权" : "免费版", version.trialNote || ""].filter(Boolean).join(" · ");
          return {
            version: version.version || "",
            date: version.date || "",
            text: version.localizedDescription || version.description || version.releaseNotes || "",
            meta: meta,
            stage: isBetaVersion(version) ? "beta" : "formal",
            licenseNote: index === 0 ? licenseNotes[index] : ""
          };
        })
      };
    }).filter(function (item) { return item.id; });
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
      if (parts.length >= 4) candidates.push("https://cdn.jsdelivr.net/gh/" + parts[0] + "/" + parts[1] + "@" + parts[2] + "/" + parts.slice(3).join("/"));
    }
    let lastError = null;
    for (const candidate of candidates) {
      try {
        const response = await fetch(candidate, { cache: "no-store", headers: { accept: "application/json" } });
        if (!response.ok) throw new Error("软件源地址读取失败");
        return await response.json();
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error("软件源地址读取失败");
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

  async function toolsFromComments(comments) {
    const merged = new Map();
    for (const comment of comments) {
      let payload = extractJson(comment.body);
      if (!payload) {
        const sourceUrl = extractSourceUrl(comment.body);
        if (!sourceUrl) continue;
        try {
          payload = await fetchSourcePayload(sourceUrl);
        } catch (_error) {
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
    if (!merged.size) throw new Error("TOOLS_LIST 评论中还没有可识别的工具 JSON 或 AltStore 软件源地址");
    return Array.from(merged.values());
  }

  async function loadTools() {
    try {
      const response = await fetch(ISSUE_COMMENTS_URL, { cache: "no-store" });
      if (!response.ok) throw new Error("GitHub Issue 直连失败");
      return await toolsFromComments(await response.json());
    } catch (_error) {
      try {
        const response = await fetch("/functions/v1/app/api/tools", { cache: "no-store" });
        if (!response.ok) throw new Error("工具数据代理读取失败");
        const data = await response.json();
        const tools = Array.isArray(data) ? data : data.tools;
        if (!Array.isArray(tools)) throw new Error("工具数据格式不正确");
        return tools;
      } catch (_proxyError) {
        const response = await fetch("tools.json", { cache: "no-store" });
        if (!response.ok) throw new Error("工具数据读取失败");
        const tools = normalizePayload(await response.json());
        if (!tools) throw new Error("工具数据格式不正确");
        return tools;
      }
    }
  }

  function platformLabels(item) {
    return (item.platforms || []).map(function (platform) {
      return '<span class="platform">' + escapeHtml(platform) + "</span>";
    }).join("");
  }

  function appIcon(item, large) {
    const url = safeUrl(item.iconURL);
    if (url) {
      return '<div class="app-icon' + (large ? " large" : "") + ' image-icon"><img src="' + url + '" alt="" loading="lazy"></div>';
    }
    return '<div class="app-icon' + (large ? " large" : "") + '">' + icons.router + "</div>";
  }

  function softwareCard(item) {
    const href = item.page || ("software.html?id=" + encodeURIComponent(item.id));
    const meta = item.kind === "altstore"
      ? '<span>AltStore</span><span>v' + escapeHtml(item.version || "—") + "</span>"
      : '<span>' + escapeHtml(item.category || "工具") + "</span><span>v" + escapeHtml(item.version || "1.0") + "</span>";
    return (
      '<article class="software-card" style="--card-accent:' + (item.kind === "altstore" ? "var(--site-accent)" : escapeHtml(item.accent || "#2563eb")) + '">' +
        '<div class="card-top">' + appIcon(item, false) + '<div class="card-meta">' + meta + "</div></div>" +
        "<h2>" + escapeHtml(item.name) + "</h2>" +
        '<p class="card-tagline">' + escapeHtml(item.tagline || item.description || "") + "</p>" +
        (item.developerName ? '<p class="card-developer">' + escapeHtml(item.developerName) + "</p>" : "") +
        '<div class="platform-row">' + platformLabels(item) + "</div>" +
        '<a class="card-link" href="' + escapeHtml(href) + '">查看详情 <span>' + icons.arrow + "</span></a>" +
      "</article>"
    );
  }

  function renderPagination(total) {
    const container = document.querySelector("#pagination");
    if (!container) return;
    const pages = Math.ceil(total / PAGE_SIZE);
    if (pages <= 1) {
      container.innerHTML = "";
      return;
    }
    let html = '<a class="page-button' + (state.page === 1 ? " disabled" : "") + '" data-page="' + (state.page - 1) + '" aria-disabled="' + (state.page === 1) + '" href="?page=' + (state.page - 1) + '#library">上一页</a>';
    for (let page = 1; page <= pages; page += 1) {
      html += '<a class="page-button' + (page === state.page ? " active" : "") + '" data-page="' + page + '" aria-current="' + (page === state.page ? "page" : "false") + '" href="?page=' + page + '#library">' + page + "</a>";
    }
    html += '<a class="page-button' + (state.page === pages ? " disabled" : "") + '" data-page="' + (state.page + 1) + '" aria-disabled="' + (state.page === pages) + '" href="?page=' + (state.page + 1) + '#library">下一页</a>';
    container.innerHTML = html;
  }

  function loadingState(message) {
    return '<div class="loading-state" role="status"><span class="loading-spinner" aria-hidden="true"></span><strong>' + escapeHtml(message) + "</strong><span>正在读取 GitHub Issue 评论与软件源数据…</span></div>";
  }

  function pageFromUrl(total) {
    const requested = Number.parseInt(new URLSearchParams(window.location.search).get("page") || "1", 10);
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    return Number.isFinite(requested) ? Math.min(Math.max(requested, 1), pages) : 1;
  }

  function renderHomePage() {
    const grid = document.querySelector("#software-grid");
    if (!grid || !state.tools.length) return;
    const start = (state.page - 1) * PAGE_SIZE;
    grid.innerHTML = state.tools.slice(start, start + PAGE_SIZE).map(softwareCard).join("");
    const count = document.querySelector("#tool-count");
    if (count) count.textContent = String(state.tools.length);
    renderPagination(state.tools.length);
  }

  function goToPage(page) {
    const pages = Math.max(1, Math.ceil(state.tools.length / PAGE_SIZE));
    state.page = Math.min(Math.max(page, 1), pages);
    const url = new URL(window.location.href);
    if (state.page === 1) url.searchParams.delete("page");
    else url.searchParams.set("page", String(state.page));
    url.hash = "library";
    history.pushState({ page: state.page }, "", url);
    renderHomePage();
    const library = document.querySelector("#library");
    if (library) library.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function setupBackNavigation() {
    document.querySelectorAll(".nav-back").forEach(function (link) {
      link.addEventListener("click", function (event) {
        if (history.length > 1) {
          event.preventDefault();
          history.back();
        }
      });
    });
  }

  function setupHomeNavigation() {
    const pagination = document.querySelector("#pagination");
    if (!pagination) return;
    pagination.addEventListener("click", function (event) {
      const link = event.target.closest("a.page-button");
      if (!link || link.classList.contains("disabled")) return;
      event.preventDefault();
      goToPage(Number(link.dataset.page));
    });
    window.addEventListener("popstate", function () {
      if (!state.tools.length) return;
      state.page = pageFromUrl(state.tools.length);
      renderHomePage();
    });
  }

  async function renderHome() {
    const grid = document.querySelector("#software-grid");
    if (!grid) return;
    grid.innerHTML = loadingState("正在加载工具库");
    const count = document.querySelector("#tool-count");
    if (count) count.textContent = "…";
    const pagination = document.querySelector("#pagination");
    if (pagination) pagination.innerHTML = "";
    try {
      state.tools = await loadTools();
      state.page = pageFromUrl(state.tools.length);
      renderHomePage();
    } catch (error) {
      grid.innerHTML = '<div class="empty-state"><h2>工具列表加载失败</h2><p>' + escapeHtml(error.message) + "</p></div>";
    }
  }

  function downloadButton(download, primary) {
    const detail = String(download.detail || "");
    const size = String(download.size || "");
    const summary = size && !detail.includes(size) ? [detail, size].filter(Boolean).join(" · ") : detail;
    return (
      '<a class="download-button' + (primary ? " primary" : "") + '" href="' + escapeHtml(download.file) + '" download>' +
        '<span class="download-icon">' + icons.download + "</span>" +
        '<span class="download-copy"><strong>' + escapeHtml(download.label) + "</strong><small>" + escapeHtml(summary) + "</small></span>" +
        '<span class="download-arrow">' + icons.arrow + "</span>" +
      "</a>"
    );
  }

  function versionedDownloadPanel(item) {
    const versions = Array.isArray(item.downloadVersions) ? item.downloadVersions : [];
    const selectedIndex = Math.max(0, versions.findIndex(function (entry) { return !entry.prerelease; }));
    const options = versions.map(function (entry, index) {
      const stage = entry.prerelease ? "测试版" : "正式版";
      return '<option value="' + index + '"' + (index === selectedIndex ? " selected" : "") + '>v' + escapeHtml(entry.version || "—") + " · " + stage + (entry.date ? " · " + escapeHtml(entry.date) : "") + "</option>";
    }).join("");
    return (
      '<aside class="download-panel">' +
        '<div class="download-panel-head"><span class="feature-icon">' + icons.shield + '</span><div><strong>安全下载</strong><small>官方发布文件</small></div></div>' +
        "<h2>选择版本</h2>" +
        '<label class="version-select-label" for="download-version-select">版本号</label>' +
        '<select class="version-select" id="download-version-select">' + options + "</select>" +
        '<div class="download-list" id="versioned-download-list">' + (versions[selectedIndex]?.downloads || []).map(function (download, index) { return downloadButton(download, index === 0); }).join("") + "</div>" +
        '<p class="download-note">默认选择最新正式版；测试版会在版本号中标注。</p>' +
      "</aside>"
    );
  }

  function setupVersionedDownloads(item) {
    if (!Array.isArray(item.downloadVersions) || !item.downloadVersions.length) return;
    const select = document.querySelector("#download-version-select");
    const list = document.querySelector("#versioned-download-list");
    if (!select || !list) return;
    select.addEventListener("change", function () {
      const entry = item.downloadVersions[Number(select.value)];
      if (!entry) return;
      list.innerHTML = (entry.downloads || []).map(function (download, index) { return downloadButton(download, index === 0); }).join("");
    });
  }

  function shortDate(value) {
    return String(value || "").slice(0, 10);
  }

  function isBetaVersion(version) {
    const value = version && typeof version === "object" ? version.version : version;
    const text = String(value || "");
    return /(?:^|[-._])beta(?:[.\-_]|$)/i.test(text) || Boolean(version && typeof version === "object" && (version.prerelease === true || version.channel === "beta"));
  }

  function splitAltstoreVersions(versions) {
    const formal = [];
    const beta = [];
    versions.forEach(function (version) {
      if (isBetaVersion(version)) beta.push(version); else formal.push(version);
    });
    return { formal: formal, beta: beta };
  }

  function altstoreVersions(item) {
    const versions = altstoreVersionListFromApp(item.altstore || {});
    versions.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
    return versions;
  }

  function versionSummary(version) {
    const size = formatSize(version.size);
    const minOS = version.minOSVersion ? "最低 " + version.minOSVersion : "";
    const build = version.buildVersion ? "Build " + version.buildVersion : "";
    const license = version.requiresLicense ? "需要授权" : "免费版";
    const trial = version.trialNote || "";
    return [size, minOS, build, license, trial].filter(Boolean).join(" · ");
  }

  function altstoreVersionDownloadButton(version, primary) {
    if (!version || !version.downloadURL) return "";
    return (
      '<a class="download-button' + (primary ? " primary" : " beta-button") + '" href="' + safeUrl(version.downloadURL) + '" download>' +
        '<span class="download-icon">' + icons.download + "</span>" +
        '<span class="download-copy"><strong>下载 v' + escapeHtml(version.version || "最新版") + '</strong><small>' + escapeHtml(versionSummary(version)) + "</small></span>" +
        '<span class="download-arrow">' + icons.arrow + "</span>" +
      "</a>"
    );
  }

  function altstoreHistoryList(versions, isBeta) {
    if (!versions.length) return "";
    const rows = versions.map(function (version) {
      const date = shortDate(version.date);
      const size = formatSize(version.size);
      const meta = [date, size, version.buildVersion ? "Build " + version.buildVersion : ""].filter(Boolean).join(" · ");
      const action = version.downloadURL
        ? '<a class="history-download" href="' + safeUrl(version.downloadURL) + '" download>下载</a>'
        : '<span class="history-download disabled">无包</span>';
      return (
        '<li class="history-item">' +
          '<div class="history-copy"><strong>v' + escapeHtml(version.version || "未知版本") + '</strong><small>' + escapeHtml(meta) + "</small></div>" +
          action +
        "</li>"
      );
    }).join("");
    return (
      '<details class="version-history"' + (isBeta ? "" : " open") + '>' +
        "<summary><span>" + (isBeta ? "测试版历史" : "正式版历史") + '</span><span class="history-count">' + versions.length + "</span></summary>" +
        '<ul class="history-list">' + rows + "</ul>" +
      "</details>"
    );
  }

  function altstoreDownloadPanel(item) {
    const versions = altstoreVersions(item);
    if (!versions.some(function (version) { return version.downloadURL; })) {
      return '<aside class="download-panel"><div class="download-panel-head"><span class="feature-icon">' + icons.shield + '</span><div><strong>安全下载</strong><small>官方发布文件</small></div></div><h2>暂无可用下载</h2><p class="download-note">该软件源暂未提供可下载的安装包。</p></aside>';
    }
    const groups = splitAltstoreVersions(versions);
    const latestFormal = groups.formal.find(function (version) { return version.downloadURL; }) || null;
    const latestBeta = groups.beta.find(function (version) { return version.downloadURL; }) || null;
    const formalSection =
      '<section class="download-channel formal-channel">' +
        '<div class="channel-head"><span class="channel-badge formal">正式版</span><small>' + (latestFormal ? "最新 v" + escapeHtml(latestFormal.version || "—") : "暂未发布") + "</small></div>" +
        (latestFormal ? altstoreVersionDownloadButton(latestFormal, true) : '<p class="download-note">暂未提供正式版安装包。</p>') +
        altstoreHistoryList(groups.formal, false) +
      "</section>";
    const betaSection = groups.beta.length
      ? '<section class="download-channel beta-channel">' +
          '<div class="channel-head"><span class="channel-badge beta">测试版</span><small>' + (latestBeta ? "最新 v" + escapeHtml(latestBeta.version || "—") : "暂未发布") + "</small></div>" +
          (latestBeta ? altstoreVersionDownloadButton(latestBeta, !latestFormal) : '<p class="download-note">暂未提供测试版安装包。</p>') +
          altstoreHistoryList(groups.beta, true) +
        "</section>"
      : "";
    return (
      '<aside class="download-panel">' +
        '<div class="download-panel-head"><span class="feature-icon">' + icons.shield + '</span><div><strong>安全下载</strong><small>官方发布文件</small></div></div>' +
        "<h2>正式版 / 测试版</h2>" +
        formalSection + betaSection +
        '<p class="download-note">正式版为稳定发布；测试版包含实验功能，可能不稳定。历史列表可直接选择对应版本下载。</p>' +
      "</aside>"
    );
  }

  function setupSubscriptionCopy() {
    document.addEventListener("click", async function (event) {
      const button = event.target.closest(".source-copy");
      if (!button) return;
      const path = button.dataset.subscriptionPath;
      if (!path) return;
      if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
      const url = new URL(path, window.location.origin).href;
      try {
        let copied = false;
        if (navigator.clipboard && window.isSecureContext) {
          try {
            await navigator.clipboard.writeText(url);
            copied = true;
          } catch (_error) {
            copied = false;
          }
        }
        if (!copied) {
          const textarea = document.createElement("textarea");
          textarea.value = url;
          textarea.style.position = "fixed";
          textarea.style.opacity = "0";
          document.body.appendChild(textarea);
          textarea.select();
          copied = document.execCommand("copy");
          textarea.remove();
        }
        button.innerHTML = copied ? "已复制" : "复制失败";
        button.classList.toggle("copied", copied);
      } catch (_error) {
        button.innerHTML = "复制失败";
      }
      window.setTimeout(function () {
        button.innerHTML = button.dataset.originalHtml;
        button.classList.remove("copied");
      }, 1800);
    });
  }

  function changelogTimeline(entries) {
    if (!Array.isArray(entries) || !entries.length) return "";
    return '<div class="changelog-timeline">' + entries.map(function (entry) {
      const stageBadge = entry.stage === "beta"
        ? '<span class="stage-pill beta">测试版</span>'
        : (entry.stage === "formal" ? '<span class="stage-pill formal">正式版</span>' : "");
      return (
        '<details class="changelog-item">' +
          '<summary><span class="timeline-dot" aria-hidden="true"></span><strong>v' + escapeHtml(entry.version || "—") + stageBadge + '</strong><time>' + escapeHtml(shortDate(entry.date)) + '</time><span class="changelog-toggle" aria-hidden="true"></span></summary>' +
          '<div class="changelog-body">' +
            (entry.meta ? '<div class="changelog-meta">' + escapeHtml(entry.meta) + "</div>" : "") +
            '<div class="changelog-description description-content">' + formatDescription(entry.text) + "</div>" +
          "</div>" +
        "</details>"
      );
    }).join("") + "</div>";
  }

  function altstoreDetails(item) {
    if (item.kind !== "altstore") return "";
    const permissions = Array.isArray(item.permissions)
      ? item.permissions.map(function (permission) {
          if (typeof permission === "string") return "<li>" + escapeHtml(permission) + "</li>";
          const label = [permission.name || permission.title || "", permission.usageDescription || ""].filter(Boolean).join(" — ");
          return "<li>" + escapeHtml(label || JSON.stringify(permission)) + "</li>";
        }).join("")
      : "";
    const groups = splitAltstoreVersions(altstoreVersions(item));
    const formalLatest = groups.formal.find(function (version) { return version.downloadURL; }) || groups.formal[0] || null;
    const betaLatest = groups.beta.find(function (version) { return version.downloadURL; }) || groups.beta[0] || null;
    const news = Array.isArray(item.sourceNews)
      ? item.sourceNews.map(function (entry) {
          return '<article class="source-news-item"><strong>' + escapeHtml(entry.title || "") + "</strong><time>" + escapeHtml(entry.date || "") + "</time><p>" + escapeHtml(entry.caption || "") + "</p></article>";
        }).join("")
      : "";
    return (
      '<section class="content-section altstore-source-card">' +
        '<div class="eyebrow">AltStore 软件源</div>' +
        "<h2>" + escapeHtml(item.sourceName) + "</h2>" +
        (item.sourceDescription ? '<div class="source-description description-content">' + formatDescription(item.sourceDescription) + "</div>" : "") +
        (item.sourceWebsite || item.id ? '<div class="source-actions">' +
          (item.sourceWebsite ? '<a class="source-link" href="' + safeUrl(item.sourceWebsite) + '" target="_blank" rel="noopener noreferrer">访问软件源网站 ↗</a>' : "") +
          '<button class="source-copy" type="button" data-subscription-path="/functions/v1/app/altstore/' + encodeURIComponent(item.id) + '.json">复制订阅链接</button>' +
        "</div>" : "") +
        '<div class="source-facts">' +
          (item.developerName ? "<div><span>开发者</span><strong>" + escapeHtml(item.developerName) + "</strong></div>" : "") +
          (item.minOSVersion ? "<div><span>最低系统</span><strong>" + escapeHtml(item.minOSVersion) + "</strong></div>" : "") +
          (formalLatest ? "<div><span>正式版</span><strong>v" + escapeHtml(formalLatest.version || "—") + "</strong></div>" : "") +
          (betaLatest ? "<div><span>测试版</span><strong>v" + escapeHtml(betaLatest.version || "—") + "</strong></div>" : "") +
        "</div>" +
        (permissions ? '<h3>权限说明</h3><ul class="permission-list">' + permissions + "</ul>" : "") +
        (news ? '<h3>软件源动态</h3><div class="source-news">' + news + "</div>" : "") +
      "</section>"
    );
  }

  async function renderDetail() {
    const root = document.querySelector("#detail-root");
    if (!root) return;
    root.innerHTML = loadingState("正在加载软件详情");
    try {
      const tools = await loadTools();
      const params = new URLSearchParams(window.location.search);
      const id = params.get("id") || (tools[0] && tools[0].id);
      const item = tools.find(function (entry) { return entry.id === id; }) || tools[0];
      if (!item) {
        root.innerHTML = '<div class="empty-state"><h1>暂无软件</h1><p>软件库正在准备中，请稍后再来。</p><a class="button primary" href="index.html">返回首页</a></div>';
        return;
      }

      document.title = item.name + " · 阿灰de小黑屋 · 小工具，大妙用！";
      root.style.setProperty("--detail-accent", item.kind === "altstore" ? "var(--site-accent)" : (item.accent || "#2563eb"));
      root.innerHTML =
        '<section class="detail-hero">' +
          '<div class="detail-heading">' + appIcon(item, true) +
            "<div>" +
              '<div class="eyebrow">' + escapeHtml(item.category || "工具") + " · v" + escapeHtml(item.version || "1.0") + "</div>" +
              "<h1>" + escapeHtml(item.name) + "</h1>" +
              '<p class="detail-tagline">' + escapeHtml(item.tagline || item.description || "") + "</p>" +
              '<div class="detail-badges">' + platformLabels(item) + '<span class="updated">更新于 ' + escapeHtml(item.updated || "") + "</span></div>" +
            "</div>" +
          "</div>" +
        "</section>" +
        '<div class="detail-layout">' +
          '<div class="detail-content">' +
            '<section class="content-section"><h2>软件介绍</h2><div class="description-content">' + formatDescription(item.description) + "</div></section>" +
            altstoreDetails(item) +
            (item.features && item.features.length ? '<section class="content-section"><h2>功能概览</h2><div class="feature-grid">' + item.features.map(function (feature) {
              return '<article class="feature-card"><span class="feature-icon">' + icons.check + "</span><h3>" + escapeHtml(feature.title) + "</h3><p>" + escapeHtml(feature.text) + "</p></article>";
            }).join("") + "</div></section>" : "") +
            (item.kind === "altstore" ? "" : '<section class="content-section"><h2>使用步骤</h2><ol class="step-list">' + (item.steps || []).map(function (step, index) {
              return '<li><span class="step-number">' + String(index + 1).padStart(2, "0") + "</span><p>" + escapeHtml(step) + "</p></li>";
            }).join("") + "</ol></section>") +
            '<section class="content-section"><h2>运行要求</h2><ul class="requirement-list">' + (item.requirements || []).map(function (requirement) {
              return "<li>" + icons.check + "<span>" + escapeHtml(requirement) + "</span></li>";
            }).join("") + "</ul></section>" +
            (item.changelog && item.changelog.length ? '<section class="content-section"><h2>更新日志</h2>' + changelogTimeline(item.changelog) + "</section>" : "") +
          "</div>" +
          (item.kind === "altstore" ? altstoreDownloadPanel(item) :
            (Array.isArray(item.downloadVersions) && item.downloadVersions.length ? versionedDownloadPanel(item) :
            '<aside class="download-panel">' +
              '<div class="download-panel-head"><span class="feature-icon">' + icons.shield + "</span><div><strong>安全下载</strong><small>官方发布文件</small></div></div>" +
              "<h2>选择你的平台</h2>" +
              '<div class="download-list">' + (item.downloads || []).map(function (download, index) { return downloadButton(download, index === 0); }).join("") + "</div>" +
              '<p class="download-note">下载前请确认设备型号与系统版本。工具仅供自有或获授权设备使用。</p>' +
            "</aside>")) +
        "</div>";
      setupVersionedDownloads(item);
    } catch (error) {
      root.innerHTML = '<div class="empty-state"><h1>详情加载失败</h1><p>' + escapeHtml(error.message) + "</p></div>";
    }
  }

  function setupTheme() {
    const button = document.querySelector("#theme-toggle");
    if (!button) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    let mode = localStorage.getItem("hm-theme") || "auto";
    function apply(next) {
      mode = next;
      localStorage.setItem("hm-theme", mode);
      document.documentElement.dataset.theme = mode === "auto" ? (media.matches ? "dark" : "light") : mode;
      const label = mode === "auto" ? "自动" : (mode === "light" ? "浅色" : "深色");
      button.querySelector(".theme-label").textContent = label;
      button.querySelector(".theme-icon").innerHTML = icons[mode];
      button.setAttribute("aria-label", "当前主题：" + label + "，点击切换");
    }
    button.addEventListener("click", function () {
      const order = ["auto", "light", "dark"];
      apply(order[(order.indexOf(mode) + 1) % order.length]);
    });
    media.addEventListener("change", function () { if (mode === "auto") apply("auto"); });
    apply(mode);
  }

  function setupYear() {
    const year = document.querySelector("#year");
    if (year) year.textContent = new Date().getFullYear();
  }

  function removeQoderWatermark() {
    document.querySelectorAll("#qoder-sites-watermark, script[data-qoder-watermark]").forEach(function (element) {
      element.remove();
    });
  }

  removeQoderWatermark();
  new MutationObserver(removeQoderWatermark).observe(document.documentElement, { childList: true, subtree: true });
  setupTheme();
  setupYear();
  setupSubscriptionCopy();
  setupBackNavigation();
  setupHomeNavigation();
  renderHome();
  renderDetail();
})();
