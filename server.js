#!/usr/bin/env node
/**
 * AgentReady local server — serves the agent site in ./site with the
 * CORS headers the Worldwide Agentic Web MVP Profile 0.3 requires for
 * cross-origin retrieval of public agent artifacts.
 * Usage: node server.js [port]   (default 8080)
 */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "site");
const PORT = parseInt(process.argv[2] || "8080", 10);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".md": "text/markdown; charset=utf-8"
};

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch (e) {
    // Malformed request target or bad percent-encoding: reject, never crash.
    res.writeHead(400, { "Content-Type": "text/plain" });
    return res.end("bad request");
  }
  if (urlPath.endsWith("/")) urlPath += "index.html";
  const file = path.join(ROOT, urlPath);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end("forbidden"); }
  fs.readFile(file, (err, data) => {
    // Public agent artifacts must be retrievable cross-origin (spec 3.3/3.4).
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (err) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("not found: " + urlPath); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log("AgentReady site at http://localhost:" + PORT + "/");
  console.log("  manifest:  http://localhost:" + PORT + "/agent-manifest.json");
  console.log("  demo shop: http://localhost:" + PORT + "/demo-shop/");
});
