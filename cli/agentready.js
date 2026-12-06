#!/usr/bin/env node
/**
 * AgentReady CLI — audit any website for agent-readiness from the
 * command line, and generate the missing agentic-web files.
 *
 *   node cli/agentready.js audit <url-or-file> [--json]
 *   node cli/agentready.js fix   <url-or-file> <output-dir>
 *
 * Uses the exact same audit core as the website (site/audit-core.js),
 * so the CLI and the in-browser auditor always agree.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { audit, generateFixes } = require("../site/audit-core.js");

async function loadTarget(target) {
  if (/^https?:\/\//i.test(target)) {
    const res = await fetch(target);
    if (!res.ok) throw new Error("HTTP " + res.status + " fetching " + target);
    return { html: await res.text(), url: target };
  }
  return { html: fs.readFileSync(target, "utf8"), url: "file://" + path.resolve(target) };
}

async function probe(url) {
  try {
    const r = await fetch(url, { method: "GET" });
    return r.ok;
  } catch (e) { return null; }
}

async function extrasFor(url) {
  if (!/^https?:\/\//i.test(url)) {
    return { url, isHttps: false, hasLlmsTxt: null, hasAgentManifest: null, hasFeed: null };
  }
  const root = new URL("/", url).href;
  // A "site" may live under a subpath (e.g. /demo-shop/): probe for the
  // agent files relative to the page's own directory, the feed at root.
  const dir = url.replace(/[^/]*$/, "");
  const [hasLlmsTxt, hasAgentManifest, hasFeed] = await Promise.all([
    probe(dir + "llms.txt"),
    probe(dir + "agent-manifest.json"),
    probe(root + "products.json")
  ]);
  const loopback = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url);
  return { url, isHttps: url.startsWith("https:") || loopback, hasLlmsTxt, hasAgentManifest, hasFeed };
}

function printReport(report) {
  console.log("\nAgentReady audit: " + (report.url || ""));
  console.log("Score: " + report.score + "/100  Grade: " + report.grade);
  console.log(report.summary + "\n");
  for (const c of report.checks) {
    const tag = c.status.toUpperCase().padEnd(7);
    console.log("[" + tag + "] " + c.label + " (" + c.points + "/" + c.maxPoints + ")");
    console.log("         " + c.detail);
    if (c.fix) console.log("         Fix: " + c.fix);
  }
  console.log("");
}

async function main() {
  const [cmd, target, outDir] = process.argv.slice(2);
  const json = process.argv.includes("--json");
  if (!cmd || !target || !["audit", "fix"].includes(cmd)) {
    console.error("Usage:\n  node cli/agentready.js audit <url-or-file> [--json]\n  node cli/agentready.js fix   <url-or-file> <output-dir>");
    process.exit(2);
  }
  const { html, url } = await loadTarget(target);
  const extras = await extrasFor(url);
  const report = audit(html, extras);
  if (cmd === "audit") {
    if (json) console.log(JSON.stringify(report, null, 2));
    else printReport(report);
    process.exit(report.score >= 50 ? 0 : 1);
  }
  // fix
  if (!outDir) { console.error("fix needs an output directory"); process.exit(2); }
  const files = generateFixes(html, extras);
  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(outDir, name), content);
    console.log("wrote " + path.join(outDir, name));
  }
  printReport(report);
  console.log("Publish llms.txt, agent-manifest.json and storefront.network.json at your site root,");
  console.log("paste json-ld.html into your page <head>, and re-run `audit` to see the new score.");
}

main().catch(e => { console.error("Error: " + e.message); process.exit(1); });
