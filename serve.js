#!/usr/bin/env node
/*
 * serve.js — zero-dependency static server + API proxy for the Dropits clone.
 *
 * The real Dropits backend only sends CORS headers for https://dropits.xyz,
 * so a browser on http://localhost cannot call it directly. This server
 * proxies /api/* to the backend (server-to-server requests ignore CORS) and
 * serves the static files, letting the clone work end-to-end locally.
 *
 * Usage:  node serve.js          (then open http://localhost:8080)
 *         PORT=3000 node serve.js
 */
"use strict";

const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 8080;
const BACKEND = "https://dropit-backend.sharebox.workers.dev";
const ROOT = __dirname;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

function sendError(res, status, message) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(message + "\n");
}

function proxy(req, res) {
  const target = new URL(req.url, BACKEND);
  const headers = Object.assign({}, req.headers);
  delete headers.host;
  delete headers.origin; // backend answers only for the dropits.xyz origin
  delete headers.referer;

  const upstream = https.request(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || 443,
      path: target.pathname + target.search,
      method: req.method,
      headers: headers,
    },
    (upRes) => {
      const outHeaders = Object.assign({}, upRes.headers);
      // Same-origin from the browser's point of view; drop CORS noise.
      delete outHeaders["access-control-allow-origin"];
      res.writeHead(upRes.statusCode || 502, outHeaders);
      upRes.pipe(res);
    }
  );

  upstream.on("error", (err) => {
    if (!res.headersSent) sendError(res, 502, "Upstream error: " + err.message);
    else res.end();
  });

  req.pipe(upstream);
}

function serveStatic(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch (e) {
    return sendError(res, 400, "Bad request");
  }
  if (pathname === "/") pathname = "/index.html";
  // Deep links like /receive?code=1234 are handled by the same client app.
  if (pathname === "/receive" || pathname === "/receive/") pathname = "/index.html";

  const filePath = path.join(ROOT, path.normalize(pathname));
  if (!filePath.startsWith(ROOT + path.sep) && filePath !== path.join(ROOT, "index.html")) {
    return sendError(res, 403, "Forbidden");
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) return sendError(res, 404, "Not found");
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": stat.size,
      "Cache-Control": "no-cache",
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith("/api/")) return proxy(req, res);
  serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log("Dropits clone running at http://localhost:" + PORT);
  console.log("API requests to /api/* are proxied to " + BACKEND);
});
