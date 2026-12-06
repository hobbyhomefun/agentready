# AgentReady

**Make your website legible to agents.**

Customers are starting to shop through AI agents. Most small-business websites are invisible or illegible to those agents: no structured data, no machine-readable catalog, no `llms.txt`, no way to make contact except a form a human has to read. AgentReady fixes that — and it does so *as an agent site itself*, built to the [Worldwide Agentic Web MVP Profile 0.3](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md).

## What it does

AgentReady publishes a small agent network (`concierge` → `auditor`, `fixer`) that runs **entirely in the visitor's browser**:

1. **Audit** — the auditor agent calls the `audit_site` site action, which fetches a page and scores it on 11 checks across discovery (title, meta, Open Graph), comprehension (JSON-LD, headings, alt text), the agentic-web surface (`llms.txt`, `agent-manifest.json`), and transacting (contact path, machine-readable product data, HTTPS). Every failing check comes with a plain-language fix.
2. **Fix** — the fixer agent generates the actual missing artifacts: an `llms.txt`, a LocalBusiness JSON-LD block, and a starter `agent-manifest.json` + network definition for the business, and shows the projected score once they're published.
3. **Compose** — the page can also load *another* site's published agent network (with explicit consent), demonstrating the peer-loading protocol from the spec.

A built-in demo shop (a deliberately mediocre garden-shop page, scoring 29/100) makes the whole loop demonstrable in one click. AgentReady's own homepage audits at 100/100.

## Run it

Requires Node 18+. No dependencies, nothing to install.

```bash
node server.js            # serves the site on http://localhost:8080 with CORS enabled
npm test                  # 9 tests: audit core, spec validation, full offline agent conversation, server hardening
```

Then open http://localhost:8080, say **“audit demo”** to the concierge, then **“fix it”**.

### CLI (same audit core as the website)

```bash
node cli/agentready.js audit https://any-site.example/          # human report, exit 1 if score < 50
node cli/agentready.js audit https://any-site.example/ --json   # machine-readable report
node cli/agentready.js fix   https://any-site.example/ ./out    # writes llms.txt, json-ld.html,
                                                                # agent-manifest.json, storefront.network.json
node cli/agentready.js audit samples/good-site.html             # works on local files too
```

### Bring your own key (optional)

The site runs offline by default using a deterministic local planner, so the demo never depends on a key or a network. In the **BYOK panel** you can point the *same agent graph* at any OpenAI-compatible router (base URL + model + key). The key stays in the browser's localStorage, is sent only to the router you choose, and is never sent to this site or to any peer site — per Tenet Three of the spec. A stored profile can be deleted from the same panel.

## How it maps to the spec (MVP Profile 0.3)

| Spec requirement | Where |
|---|---|
| `agent-manifest.json` with name, `front_man`, `hocon`, router metadata, peer policy | `site/agent-manifest.json` |
| Resolved, data-only network definition (Neuro SAN model, JSON serialization) | `site/agentready.network.json` |
| `links.json` peer link map | `site/links.json` |
| Browser runtime: parse + **validate before any model call**, front/internal agents, delegation, site actions with validated arguments, bounded execution (depth/invocation/loop limits) | `site/runtime.js`, `site/network-validate.js` |
| Peer loading by published network URL, exact-name match, fail-closed validation | `Runtime.loadPeerNetwork` + consent dialog in `site/index.html` |
| Consent before cross-origin contact; destinations named | audit + peer flows in `site/index.html` |
| Pluggable inference: site default or visitor BYOK; peer inherits caller's router; keys never leave the browser for peer sites | `site/runtime.js` (`OpenAIInference`, `OfflinePlanner`) |
| CORS-enabled hosting for public artifacts | `server.js` (`Access-Control-Allow-Origin: *`) |
| Site actions registered with name, purpose, JSON Schema, effect classification | `site/index.html` (`registerAction`) |

## Layout

```
server.js                  static server with CORS headers
site/
  index.html               the agent site (chat UI, report panel, BYOK, peer loader)
  agent-manifest.json      published manifest
  agentready.network.json  published network definition (concierge/auditor/fixer)
  links.json               peer link map
  runtime.js               the browser runtime (also loadable in Node for tests)
  network-validate.js      Profile 0.3 network validation
  audit-core.js            the 11-check audit + fix generator (browser + Node)
  llms.txt                 AgentReady's own llms.txt
  demo-shop/               the built-in mediocre shop used for the demo
cli/agentready.js          command-line auditor/fixer (shares audit-core.js)
samples/                   good-site.html (74-100 depending on probes) and bad-site.html (18)
tests/                     node --test suite (agentready.test.js, server.test.js)
SUBMISSION.md              Devpost submission pack (copy, video script, checklist)
```

## Honest limitations

- The offline planner is a deterministic intent router, not an LLM; it exists so the network is demonstrable with zero setup. BYOK mode runs the identical graph on a real model.
- Browser audits of third-party sites are limited by CORS: when a probe is blocked, the report says “unknown” rather than guessing (the CLI checks definitively).
- The audit checks one page plus root-level agent files; it is a legibility audit, not a full crawler or a security scan.

## License

MIT — see `LICENSE`.
