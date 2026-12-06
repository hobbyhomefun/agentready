"use strict";
/** AgentReady test-suite — run with: node --test tests/ */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const { audit, generateFixes } = require(path.join(ROOT, "site", "audit-core.js"));
const { validateNetwork } = require(path.join(ROOT, "site", "network-validate.js"));
require(path.join(ROOT, "site", "network-validate.js")); // also sets the global the runtime expects
const { Runtime, OfflinePlanner } = require(path.join(ROOT, "site", "runtime.js"));

const goodHtml = fs.readFileSync(path.join(ROOT, "samples", "good-site.html"), "utf8");
const badHtml = fs.readFileSync(path.join(ROOT, "samples", "bad-site.html"), "utf8");
const demoHtml = fs.readFileSync(path.join(ROOT, "site", "demo-shop", "index.html"), "utf8");
const fullExtras = { url: "https://harbourlight.example/", isHttps: true, hasLlmsTxt: true, hasAgentManifest: true, hasFeed: true };

test("good site with agent files scores an A", () => {
  const r = audit(goodHtml, fullExtras);
  assert.ok(r.score >= 85, "expected >= 85, got " + r.score);
  assert.strictEqual(r.grade, "A");
  assert.strictEqual(r.checks.filter(c => c.status === "fail").length, 0);
});

test("bad site scores poorly with concrete failures", () => {
  const r = audit(badHtml, { url: "http://bad.example/", isHttps: false, hasLlmsTxt: false, hasAgentManifest: false, hasFeed: false });
  assert.ok(r.score < 30, "expected < 30, got " + r.score);
  const fails = r.checks.filter(c => c.status === "fail").map(c => c.id);
  for (const id of ["title", "json-ld", "llms-txt", "agent-manifest", "contact-path", "https"]) {
    assert.ok(fails.includes(id), "expected fail: " + id + " in " + fails.join(","));
  }
  for (const c of r.checks) if (c.status === "fail") assert.ok(c.fix, "every fail carries a fix: " + c.id);
});

test("demo shop lands in the middle: real gaps, real strengths", () => {
  const r = audit(demoHtml, { url: "https://agentready.example/demo-shop/", isHttps: true, hasLlmsTxt: false, hasAgentManifest: false, hasFeed: false });
  assert.ok(r.score >= 25 && r.score < 70, "expected 25..69, got " + r.score);
  assert.strictEqual(r.checks.find(c => c.id === "machine-feed").status, "warn"); // prices in text, no feed
});

test("generated fixes measurably raise the score", () => {
  const extras = { url: "https://sunnyacres.example/", isHttps: true, hasLlmsTxt: false, hasAgentManifest: false, hasFeed: false };
  const before = audit(demoHtml, extras);
  const files = generateFixes(demoHtml, extras);
  assert.deepStrictEqual(Object.keys(files).sort(), ["agent-manifest.json", "json-ld.html", "llms.txt", "storefront.network.json"]);
  assert.match(files["llms.txt"], /Sunny Acres Garden Shop/);
  const fixedHtml = demoHtml.replace(/<\/head>/i, files["json-ld.html"] + "\n</head>");
  const after = audit(fixedHtml, Object.assign({}, extras, { hasLlmsTxt: true, hasAgentManifest: true, hasFeed: true }));
  assert.ok(after.score > before.score + 30, "expected a big jump, " + before.score + " -> " + after.score);
});

test("generated starter network passes spec validation", () => {
  const files = generateFixes(demoHtml, { url: "https://sunnyacres.example/" });
  const net = JSON.parse(files["storefront.network.json"]);
  const manifest = JSON.parse(files["agent-manifest.json"]);
  const v = validateNetwork(net, manifest.networks[0].front_man);
  assert.ok(v.ok, v.errors.join("; "));
});

test("the published AgentReady network is valid and matches its manifest", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "site", "agent-manifest.json"), "utf8"));
  const net = JSON.parse(fs.readFileSync(path.join(ROOT, "site", manifest.networks[0].hocon), "utf8"));
  const v = validateNetwork(net, manifest.networks[0].front_man);
  assert.ok(v.ok, v.errors.join("; "));
  assert.strictEqual(manifest.networks[0].front_man, "concierge");
});

test("validator rejects broken networks", () => {
  const dup = { metadata: { description: "x" }, tools: [
    { name: "a", function: { description: "d" }, tools: [] },
    { name: "a", function: { description: "d" }, tools: [] } ] };
  assert.ok(!validateNetwork(dup, "a").ok);
  const badFront = { metadata: { description: "x" }, tools: [{ name: "a", function: { description: "d" }, tools: [] }] };
  assert.ok(!validateNetwork(badFront, "nope").ok);
  const badRef = { metadata: { description: "x" }, tools: [{ name: "a", function: { description: "d" }, tools: ["ghost"] }] };
  assert.ok(!validateNetwork(badRef, "a").ok);
});

test("offline runtime runs the full audit -> fix conversation", async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "site", "agent-manifest.json"), "utf8"));
  const network = JSON.parse(fs.readFileSync(path.join(ROOT, "site", "agentready.network.json"), "utf8"));
  const rt = new Runtime({ inference: new OfflinePlanner() });
  rt.registerAction("audit_site", {
    description: "audit", parameters: { type: "object", properties: { target: { type: "string" } } }, effect: "read",
    handler: async () => audit(demoHtml, { url: "https://agentready.example/demo-shop/", isHttps: true, hasLlmsTxt: false, hasAgentManifest: false, hasFeed: false })
  });
  rt.registerAction("generate_fixes", {
    description: "fix", parameters: { type: "object", properties: {} }, effect: "read",
    handler: async (args, context) => {
      assert.ok(context.lastAudit, "runtime should carry the audit in session context");
      return generateFixes(demoHtml, { url: "https://agentready.example/demo-shop/" });
    }
  });
  const loaded = { manifest, entry: manifest.networks[0], network };
  const reply1 = await rt.run(loaded, "audit demo");
  assert.match(reply1, /Audit complete: \d+\/100/);
  const reply2 = await rt.run(loaded, "fix it");
  assert.match(reply2, /Generated 4 files/);
  const reply3 = await rt.run(loaded, "what is agent-readiness?");
  assert.match(reply3, /agent network/);
});
