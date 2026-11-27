import { storage } from "./_qoder/storage.mjs";

const downloads = {
  windows: {
    parts: ["downloads/hg5382a/windows7.part1", "downloads/hg5382a/windows7.part2"],
    filename: "HG5382A_ConfigTool.exe",
    contentType: "application/vnd.microsoft.portable-executable",
  },
  unix: {
    parts: ["downloads/hg5382a/unix.sh"],
    filename: "HG5382A_ConfigTool.sh",
    contentType: "application/x-sh",
  },
};

function relativePath(pathname) {
  return pathname.replace(/^\/(?:functions\/v1\/)?app(?:-d[0-9a-f]{32})?(?=\/|$)/, "") || "/";
}

function notFound() {
  return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
}

Deno.serve(async (request) => {
  const url = new URL(request.url);
  const path = relativePath(url.pathname);

  if (path === "/health" && request.method === "GET") {
    return Response.json({ ok: true });
  }

  if (path !== "/download" || (request.method !== "GET" && request.method !== "HEAD")) {
    return notFound();
  }

  const key = url.searchParams.get("file") || "";
  const item = downloads[key];
  if (!item) return notFound();

  try {
    const buffers = [];
    let total = 0;
    for (const part of item.parts) {
      const response = await storage.download(part);
      if (!response.ok) throw new Error("storage_download_failed");
      const bytes = new Uint8Array(await response.arrayBuffer());
      buffers.push(bytes);
      total += bytes.byteLength;
    }

    const headers = new Headers({
      "content-type": item.contentType,
      "content-disposition": `attachment; filename="${item.filename}"`,
      "content-length": String(total),
      "cache-control": "public, max-age=3600",
      "x-content-type-options": "nosniff",
    });

    if (request.method === "HEAD") return new Response(null, { headers });

    const body = new Blob(buffers);
    return new Response(body.stream(), { headers });
  } catch (error) {
    return new Response("Download temporarily unavailable", {
      status: 503,
      headers: { "cache-control": "no-store" },
    });
  }
});
