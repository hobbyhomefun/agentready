# Devpost Submission Pack — Open Agentic Web Challenge (Cognizant)

**Deadline: January 11, 2027, 16:00 UTC (10:00 AM CST).** Prizes: $5,000 / $3,000 / $2,000 + Otari credits.
Rules source: https://cognizant-agenticweb.devpost.com/ and the MVP Profile 0.3 spec in the
cognizant-ai-labs/agentic-web GitHub repo. **Nothing has been submitted or registered — this pack is ready to use.**

---

## Title

**AgentReady**

## Tagline

Make your website legible to agents: an agent site that audits any small-business website for agent-readiness and generates the missing pieces.

## Description (paste into Devpost)

**The problem.** Customers are beginning to shop through AI agents — but the average small-business website is illegible to them. No structured data, prices trapped in prose, no machine-readable catalog, no `llms.txt`, and no contact path an agent can follow. The business doesn't lose the sale loudly; the agent just books with the competitor it *can* read. The open agentic web has a spec for fixing this (MVP Profile 0.3) — but the people who most need it, small shop owners, have no way to know where they stand or what to publish.

**What AgentReady does.** AgentReady is itself a conforming open agentic web site that closes that gap:

- It publishes an `agent-manifest.json`, a resolved Neuro SAN network definition, and a `links.json`, and runs a three-agent network — **concierge → auditor → fixer** — entirely in the visitor's browser using a small runtime written for this project (validation before any model call, bounded execution, consent before cross-origin contact, peer-network loading by published URL).
- The **auditor** agent scores any website on 11 agent-readiness checks (discovery, comprehension, the agentic-web surface, and transacting), with a plain-language fix for every failure.
- The **fixer** agent generates the actual artifacts the business is missing: an `llms.txt`, a LocalBusiness JSON-LD block, and a starter agent-manifest + network definition of its own — plus the projected score once they're published.
- A **companion CLI** (shared code with the website) lets any shop audit and fix itself from the command line — a community tool, shared openly.
- Inference is pluggable per Tenet Three: a deterministic offline planner makes the network fully demonstrable with no key, and an optional BYOK panel points the identical graph at any OpenAI-compatible router. Keys stay in the visitor's browser and are never sent to this site or to peers.

A built-in demo shop scores 29/100; AgentReady's own homepage — which publishes everything it preaches — scores 100/100.

**Why it matters.** The agentic web only becomes *worldwide* when ordinary businesses can join it. AgentReady is the on-ramp: it turns an abstract specification into a score, a checklist, and four files a shop owner can publish in an afternoon — and it dogfoods the spec by being an agent site itself.

## How it was built

- **Stack:** vanilla JavaScript + Node.js, zero dependencies. Static site + tiny Node server that adds the CORS headers the spec requires.
- **Spec artifacts:** `agent-manifest.json` (networks, `front_man`, `hocon`, router metadata, peer policy), resolved JSON network definition in the Neuro SAN data model, `links.json`.
- **Runtime** (`site/runtime.js`): manifest loading, schema/reference validation, agent loop with delegation and registered site actions (name, purpose, JSON Schema, effect), execution limits, peer loading with exact-name matching and fail-closed validation, and two inference backends (offline planner, OpenAI-compatible BYOK).
- **Audit core** (`site/audit-core.js`): one implementation shared by the browser site actions and the CLI, so both always agree.
- **Tests:** 9 Node tests — audit scoring on fixtures, fix generation measurably raising scores, spec validation of the published network (and rejection of broken ones), a full offline audit→fix agent conversation, and a server test (CORS artifacts served; a malformed-URI request is rejected without crashing the server).

## Try it

```bash
node server.js        # http://localhost:8080 — say "audit demo", then "fix it"
npm test
node cli/agentready.js audit https://your-site.example/
```

---

## Demo video script (target 1:45 — rules cap at 2:00; Jayden must record this himself, in his own voice, per the rules)

| Time | On screen | Say (approx.) |
|---|---|---|
| 0:00–0:15 | AgentReady homepage | "This is AgentReady. Customers are starting to shop through AI agents — and most small-business websites are invisible to them. AgentReady checks that, and fixes it. And it does it as an agent site itself." |
| 0:15–0:35 | Click "Audit the demo shop"; trace lines appear | "The concierge agent delegates to my auditor agent, which calls a site action to fetch and score this demo garden shop — 29 out of 100. No structured data, no llms.txt, no agent manifest." |
| 0:35–0:55 | Scroll the report panel | "Every failed check explains, in plain language, what an agent can't do with this site and exactly how to fix it." |
| 0:55–1:20 | Click "Fix it"; file tabs appear | "The fixer agent generates the missing files — llms.txt, a JSON-LD block, and a starter agent manifest and network — and shows the projected score once they're published." |
| 1:20–1:35 | Open agent-manifest.json in a tab; show the BYOK panel briefly | "The whole network is published as data — manifest, network definition, links — and runs in your browser. Bring your own key if you want a live model; the graph doesn't change." |
| 1:35–1:45 | Back to homepage, score visible | "The agentic web only works if ordinary businesses can join it. AgentReady is the on-ramp." |

## Screenshots to capture (Devpost requires ≥1)

1. Homepage with the chat trace showing concierge → auditor delegation.
2. The audit report panel for the demo shop (29/100 with failing checks).
3. The generated-fixes panel showing the projected score and a generated file.
4. (Optional) The BYOK panel / peer-loader panel.

## What Jayden still needs to do (only he can)

1. **Register** for the hackathon on the Devpost page (the earlier Devpost session shortlisted only — no registration was made). Sign in with Google, per his standing preference.
2. **Host the site publicly** — the `site/` folder is fully static; GitHub Pages works (it serves `Access-Control-Allow-Origin: *`). Any static host is fine; note the demo and manifest must be reachable at the submitted URL.
3. **Create a public GitHub repo** and push this folder (the challenge requires open source; MIT license included). Suggested repo name: `agentready`.
4. **Update two placeholders** after hosting: the `agentready.example` URLs in `site/llms.txt` and the `hello@agentready.example` contact in `site/index.html` / `site/llms.txt` → the real domain/email.
5. **Record the demo video himself** (rules: under 2 minutes, entrant explaining, *not* AI-generated), upload it to YouTube as public, and keep the link for the form.
6. **Submit the form** on Devpost before Jan 11, 2027, 16:00 UTC with: live URL, video link, screenshots, and the description above.

## Pre-submission checklist (verified in the build session, 2026-12-06)

- [x] `npm test` — 9/9 pass (re-verified 2026-12-06 after a code evaluation pass: server malformed-URI crash fixed with a regression test; runtime validator loading hardened; browser loopback check tightened)
- [x] Server serves index, manifest, network with `Access-Control-Allow-Origin: *`
- [x] CLI audits the live demo shop (29/100 F) and the AgentReady root (100/100 A)
- [x] CLI `fix` writes all four artifacts
- [x] Published network validates against the project's Profile 0.3 validator
- [ ] Hosted publicly + placeholders updated (Jayden, step 4 above)
- [ ] Video recorded + uploaded (Jayden)
- [ ] Form submitted (Jayden)
