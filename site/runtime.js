/**
 * AgentReady browser runtime — a small runtime for the Worldwide
 * Agentic Web MVP Profile 0.3.
 *
 * - Loads agent-manifest.json from a site base, resolves and VALIDATES
 *   the network definition before any model call (spec 3.1).
 * - Runs the front agent and internal agents in the browser, with
 *   agent-to-agent delegation and registered site actions whose
 *   arguments are validated and whose write effects need confirmation.
 * - Pluggable inference (spec Tenet Three): an OpenAI-compatible router
 *   with a visitor BYOK key, or the built-in deterministic offline
 *   planner used when no key is configured (demo mode — clearly
 *   labelled in the UI; the agent graph is identical either way).
 * - Bounded execution: max delegation depth, max agent invocations,
 *   max loop iterations (spec 3.1 "Bound execution").
 * - Peer loading: loadPeerNetwork(url) fetches a peer site's manifest
 *   and network definition; the UI asks for consent before any
 *   cross-origin contact (spec 3.2). Peer networks inherit THIS
 *   runtime's inference — a peer can never receive the visitor's key.
 */
(function (global) {
  "use strict";

  // In Node, pull in the validator if the host page/test did not load
  // network-validate.js first (in the browser, index.html loads it
  // before this file via a <script> tag).
  if (!global.AgentReadyValidate && typeof require !== "undefined") {
    try { require("./network-validate.js"); } catch (e) { /* surfaced clearly at load time below */ }
  }

  const LIMITS = { maxDepth: 3, maxInvocations: 12, maxLoop: 6 };

  function validateNetworkOrThrow(network, frontMan) {
    if (!global.AgentReadyValidate) {
      throw new Error("network-validate.js is not loaded — the runtime cannot validate networks without it.");
    }
    return global.AgentReadyValidate.validateNetwork(network, frontMan);
  }

  function extractUrl(text) {
    const m = String(text || "").match(/https?:\/\/[^\s)]+/i);
    return m ? m[0] : null;
  }

  /** Deterministic offline planner: routes by intent, executes the
   *  same agent graph the LLM would. Used only when no BYOK/router
   *  inference is configured. */
  function OfflinePlanner() {}
  OfflinePlanner.prototype.complete = async function ({ agent, input, context, toolResults }) {
    const text = String(input || "");
    if (agent.name === context.frontAgent) {
      const delegated = toolResults.find(r => r.name === "auditor" || r.name === "fixer");
      if (delegated) return { text: delegated.result };
      const wantsFix = /\bfix|generate|create|make|build\b/i.test(text) && context.lastAudit;
      const url = extractUrl(text);
      const wantsAudit = !!url || /\baudit|check|score|review|demo\b/i.test(text);
      if (wantsFix) {
        return { toolCalls: [{ name: "fixer", arguments: { report: "latest" } }] };
      }
      if (wantsAudit) {
        const target = url || (/\bdemo\b/i.test(text) ? "demo" : null);
        if (target) return { toolCalls: [{ name: "auditor", arguments: { target } }] };
        return { text: "Tell me a website URL (or say 'demo') and the auditor will score it for agent-readiness." };
      }
      return { text: "I run a small agent network. Say 'audit <url>' (or 'audit demo') and my auditor agent will score a site for agent-readiness; then say 'fix it' and my fixer agent will generate the missing llms.txt, JSON-LD and agent manifest files." };
    }
    if (agent.name === "auditor") {
      const done = toolResults.find(r => r.name === "audit_site");
      if (!done) {
        let target = "demo";
        try { target = (JSON.parse(text) || {}).target || "demo"; } catch (e) {
          target = extractUrl(text) || "demo";
        }
        return { toolCalls: [{ name: "audit_site", arguments: { target } }] };
      }
      const report = done.result;
      const fails = report.checks.filter(c => c.status === "fail").map(c => c.label);
      const warns = report.checks.filter(c => c.status === "warn").map(c => c.label);
      return { text: "Audit complete: " + report.score + "/100 (grade " + report.grade + "). " +
        (fails.length ? "Failing: " + fails.join("; ") + ". " : "") +
        (warns.length ? "Needs work: " + warns.join("; ") + ". " : "") +
        "The full scored report is in the panel. Say 'fix it' and the fixer agent will generate the missing files." };
    }
    if (agent.name === "fixer") {
      const done = toolResults.find(r => r.name === "generate_fixes");
      if (!done) return { toolCalls: [{ name: "generate_fixes", arguments: {} }] };
      const files = Object.keys(done.result);
      return { text: "Generated " + files.length + " files: " + files.join(", ") + ". llms.txt and agent-manifest.json go in the site root, storefront.network.json next to them, and the JSON-LD block goes inside the page <head>. The panel shows the projected score once they are in place." };
    }
    return { text: "Agent " + agent.name + " has no offline behaviour defined." };
  };

  /** OpenAI-compatible inference (BYOK or site router). */
  function OpenAIInference({ baseUrl, model, apiKey }) {
    this.baseUrl = String(baseUrl || "").replace(/\/$/, "");
    this.model = model;
    this.apiKey = apiKey || null;
  }
  OpenAIInference.prototype.complete = async function ({ agent, messages, tools }) {
    const res = await fetch(this.baseUrl + "/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(this.apiKey ? { "Authorization": "Bearer " + this.apiKey } : {})
      },
      body: JSON.stringify({ model: this.model, messages, tools, tool_choice: "auto" })
    });
    if (!res.ok) throw new Error("Router returned HTTP " + res.status + " — check the BYOK endpoint, model and key.");
    const data = await res.json();
    const msg = data.choices && data.choices[0] && data.choices[0].message;
    if (!msg) throw new Error("Router returned no message.");
    if (msg.tool_calls && msg.tool_calls.length) {
      return { toolCalls: msg.tool_calls.map(tc => {
        let args = {};
        try { args = JSON.parse(tc.function.arguments || "{}"); } catch (e) { /* leave {} */ }
        return { name: tc.function.name, arguments: args, id: tc.id };
      }), rawMessage: msg };
    }
    return { text: msg.content || "" };
  };

  function Runtime(opts) {
    opts = opts || {};
    this.fetchImpl = opts.fetchImpl || fetch.bind(global);
    this.inference = opts.inference || new OfflinePlanner();
    this.mode = opts.mode || "offline-demo";
    this.actions = new Map();
    this.confirm = opts.confirm || (async () => true);
    this.onEvent = opts.onEvent || (() => {});
  }

  Runtime.prototype.registerAction = function (name, def) {
    this.actions.set(name, def);
  };

  Runtime.prototype.loadManifest = async function (base) {
    const url = String(base).replace(/\/?$/, "/") + "agent-manifest.json";
    const res = await this.fetchImpl(url);
    if (!res.ok) throw new Error("Could not fetch " + url + " (HTTP " + res.status + ")");
    return res.json();
  };

  Runtime.prototype.loadNetwork = async function (base) {
    const manifest = await this.loadManifest(base);
    if (!manifest.networks || !manifest.networks.length) throw new Error("Manifest lists no networks.");
    const entry = manifest.networks[0];
    const defUrl = new URL(entry.hocon, String(base).replace(/\/?$/, "/")).href;
    const res = await this.fetchImpl(defUrl);
    if (!res.ok) throw new Error("Could not fetch network definition " + defUrl);
    const network = await res.json();
    const v = validateNetworkOrThrow(network, entry.front_man);
    if (!v.ok) throw new Error("Network failed validation: " + v.errors.join("; "));
    return { manifest, entry, network };
  };

  /** Load a peer site's network by its published network URL, e.g.
   *  https://peer.example/agents/transit (spec 3.2 protocol). */
  Runtime.prototype.loadPeerNetwork = async function (networkUrl) {
    const clean = String(networkUrl).replace(/\/$/, "");
    const name = clean.split("/").pop();
    const base = clean.slice(0, clean.length - name.length);
    const manifest = await this.loadManifest(base);
    const entry = (manifest.networks || []).find(n => n.name === name);
    if (!entry) throw new Error("Peer manifest has no network named '" + name + "' (exact match required).");
    const defUrl = new URL(entry.hocon, base).href;
    const res = await this.fetchImpl(defUrl);
    if (!res.ok) throw new Error("Could not fetch peer network definition (HTTP " + res.status + ")");
    const network = await res.json();
    const v = validateNetworkOrThrow(network, entry.front_man);
    if (!v.ok) throw new Error("Peer network failed validation: " + v.errors.join("; "));
    return { manifest, entry, network };
  };

  function toolSchemasFor(agent, network, actions) {
    const schemas = [];
    for (const t of agent.tools || []) {
      if (typeof t === "string") {
        const sub = network.tools.find(a => a.name === t);
        if (sub) schemas.push({
          type: "function",
          function: {
            name: sub.name,
            description: sub.function.description,
            parameters: sub.function.parameters || { type: "object", properties: { input: { type: "string" } } }
          }
        });
      } else if (t && t.type === "site_action" && actions.has(t.name)) {
        const a = actions.get(t.name);
        schemas.push({ type: "function", function: { name: t.name, description: a.description, parameters: a.parameters } });
      }
    }
    return schemas;
  }

  Runtime.prototype.run = async function (loaded, userText) {
    const { entry, network } = loaded;
    // Session context persists across messages in a conversation (so a
    // later "fix it" can use the audit an earlier message produced);
    // the invocation budget resets per message.
    if (!this.session) this.session = { frontAgent: entry.front_man, lastAudit: null, invocations: 0 };
    this.session.invocations = 0;
    const front = network.tools.find(a => a.name === entry.front_man);
    return this._runAgent(network, front, userText, this.session, 0);
  };

  Runtime.prototype._runAgent = async function (network, agent, input, context, depth) {
    if (depth > LIMITS.maxDepth) throw new Error("Delegation depth limit reached.");
    if (++context.invocations > LIMITS.maxInvocations) throw new Error("Agent invocation limit reached.");
    this.onEvent({ type: "agent-start", agent: agent.name, depth });
    const messages = [
      { role: "system", content: agent.instructions || agent.function.description },
      { role: "user", content: typeof input === "string" ? input : JSON.stringify(input) }
    ];
    const toolResults = [];
    for (let i = 0; i < LIMITS.maxLoop; i++) {
      const resp = await this.inference.complete({
        agent, input, context, toolResults, messages,
        tools: toolSchemasFor(agent, network, this.actions)
      });
      if (resp.text != null && !(resp.toolCalls && resp.toolCalls.length)) {
        this.onEvent({ type: "agent-final", agent: agent.name, text: resp.text });
        return resp.text;
      }
      if (resp.rawMessage) messages.push(resp.rawMessage);
      for (const call of resp.toolCalls || []) {
        const sub = network.tools.find(a => a.name === call.name);
        if (sub) {
          this.onEvent({ type: "delegation", from: agent.name, to: sub.name });
          const out = await this._runAgent(network, sub, JSON.stringify(call.arguments || {}), context, depth + 1);
          toolResults.push({ name: call.name, result: out });
          messages.push({ role: "tool", tool_call_id: call.id || call.name, content: String(out) });
        } else if (this.actions.has(call.name)) {
          const action = this.actions.get(call.name);
          if (action.effect === "write") {
            const ok = await this.confirm(call.name, call.arguments);
            if (!ok) throw new Error("Visitor declined site action " + call.name);
          }
          this.onEvent({ type: "action", agent: agent.name, action: call.name, arguments: call.arguments });
          const result = await action.handler(call.arguments || {}, context);
          if (call.name === "audit_site") context.lastAudit = result;
          toolResults.push({ name: call.name, result });
          messages.push({ role: "tool", tool_call_id: call.id || call.name, content: JSON.stringify(result).slice(0, 6000) });
        } else {
          throw new Error("Agent " + agent.name + " tried to call unknown capability '" + call.name + "'");
        }
      }
    }
    throw new Error("Agent " + agent.name + " exceeded the loop limit.");
  };

  const api = { Runtime, OfflinePlanner, OpenAIInference, LIMITS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AgentReadyRuntime = api;
})(typeof window !== "undefined" ? window : globalThis);
