/**
 * Validation for Worldwide Agentic Web MVP Profile 0.3 network
 * definitions (Neuro SAN data model, JSON serialization).
 * Shared by the browser runtime and the Node test-suite.
 * validateNetwork(network, frontMan) -> { ok, errors: [string] }
 */
(function (global) {
  "use strict";

  function validateNetwork(network, frontMan) {
    const errors = [];
    if (!network || typeof network !== "object") return { ok: false, errors: ["network is not an object"] };
    if (!network.metadata || typeof network.metadata.description !== "string" || !network.metadata.description) {
      errors.push("metadata.description is required");
    }
    if (!Array.isArray(network.tools) || network.tools.length === 0) {
      errors.push("tools must be a non-empty array of agent definitions");
      return { ok: false, errors };
    }
    const names = new Set();
    for (const agent of network.tools) {
      if (!agent.name) errors.push("every agent needs a name");
      else if (names.has(agent.name)) errors.push("duplicate agent name: " + agent.name);
      else names.add(agent.name);
      if (!agent.function || !agent.function.description) {
        errors.push("agent " + (agent.name || "?") + " is missing function.description");
      }
      if (agent.function && agent.function.parameters) {
        const p = agent.function.parameters;
        if (p.type !== "object" || typeof p.properties !== "object") {
          errors.push("agent " + agent.name + " function.parameters must be a JSON Schema object");
        }
      }
    }
    if (frontMan && !names.has(frontMan)) errors.push("front agent '" + frontMan + "' is not defined in tools");
    for (const agent of network.tools) {
      for (const t of agent.tools || []) {
        if (typeof t === "string") {
          if (!names.has(t) && !/^https?:\/\//.test(t)) {
            errors.push("agent " + agent.name + " references unknown agent/tool '" + t + "'");
          }
        } else if (t && typeof t === "object") {
          if (t.url) {
            // MCP descriptor — fine
          } else if (t.name && t.type === "site_action") {
            // site action reference — resolved against the runtime's action registry at run time
          } else if (!t.name) {
            errors.push("agent " + agent.name + " has a malformed tool entry");
          }
        }
      }
    }
    return { ok: errors.length === 0, errors };
  }

  const api = { validateNetwork };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AgentReadyValidate = api;
})(typeof window !== "undefined" ? window : globalThis);
