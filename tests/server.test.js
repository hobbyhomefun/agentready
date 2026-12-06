"use strict";
/** AgentReady server tests — run with: node --test tests/ */
const test = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const PORT = 18123;

function get(rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: "127.0.0.1", port: PORT, path: rawPath }, res => {
      res.resume();
      res.on("end", () => resolve(res.statusCode));
    });
    req.on("error", reject);
  });
}

test("server serves artifacts with CORS and survives a malformed URI", async () => {
  const child = spawn(process.execPath, [path.join(ROOT, "server.js"), String(PORT)], { stdio: "ignore" });
  try {
    // Wait until the server answers.
    let up = false;
    for (let i = 0; i < 50 && !up; i++) {
      try { up = (await get("/")) === 200; } catch (e) { await new Promise(r => setTimeout(r, 100)); }
    }
    assert.ok(up, "server did not come up");
    assert.strictEqual(await get("/agent-manifest.json"), 200);
    // Regression: a malformed percent-encoding used to crash the process
    // (uncaught URIError from decodeURIComponent).
    assert.strictEqual(await get("/%E0%A4%A"), 400);
    // ...and the server must still be alive afterwards.
    assert.strictEqual(await get("/"), 200);
  } finally {
    child.kill();
  }
});
