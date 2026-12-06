/**
 * AgentReady audit core — pure, dependency-free checks for how ready a
 * small-business web page is for AI agents (discovery, comprehension,
 * and transacting). Shared by the browser runtime (site actions) and
 * the Node CLI so both produce identical reports.
 *
 * audit(html, extras) -> { score, grade, checks: [...], summary }
 * extras: { url, isHttps, hasLlmsTxt, hasAgentManifest, hasFeed }
 *   - hasLlmsTxt / hasAgentManifest / hasFeed: true | false | null
 *     (null = could not be determined, e.g. browser CORS blocked the probe)
 */
(function (global) {
  "use strict";

  function countMatches(re, s) {
    const m = s.match(re);
    return m ? m.length : 0;
  }

  function check(id, label, status, points, maxPoints, detail, fix) {
    return { id, label, status, points, maxPoints, detail, fix };
  }

  function audit(html, extras) {
    extras = extras || {};
    const doc = String(html || "");
    const lower = doc.toLowerCase();
    const checks = [];

    // --- Discovery: can an agent find and identify the business? ---
    const hasTitle = /<title[^>]*>[^<]{3,}<\/title>/i.test(doc);
    checks.push(check(
      "title", "Page title present", hasTitle ? "pass" : "fail", hasTitle ? 5 : 0, 5,
      hasTitle ? "Agents and search tools can name this page." : "No <title> — agents cannot reliably identify the page.",
      hasTitle ? null : "Add a descriptive <title> with the business name and what it sells."
    ));

    const metaDesc = /<meta[^>]+name=["']description["'][^>]+content=["'][^"']{20,}["']/i.test(doc);
    checks.push(check(
      "meta-description", "Meta description present", metaDesc ? "pass" : "fail", metaDesc ? 5 : 0, 5,
      metaDesc ? "A summary agents can quote when describing the business." : "No meta description — agents must guess what the business does.",
      metaDesc ? null : 'Add <meta name="description" content="One or two sentences: what you sell, who for, and where.">'
    ));

    const hasOg = /property=["']og:(title|description|image)["']/i.test(doc);
    checks.push(check(
      "open-graph", "Open Graph tags", hasOg ? "pass" : "warn", hasOg ? 5 : 2, 5,
      hasOg ? "Social/agent previews have title, description and image." : "Missing Open Graph tags — shared and agent-generated previews will be thin.",
      hasOg ? null : 'Add og:title, og:description and og:image meta tags.'
    ));

    // --- Comprehension: structured, machine-readable facts ---
    const jsonLdBlocks = [];
    const ldRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = ldRe.exec(doc)) !== null) jsonLdBlocks.push(m[1]);
    let ldTypes = [];
    let ldValid = 0;
    for (const block of jsonLdBlocks) {
      try {
        const parsed = JSON.parse(block);
        ldValid++;
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const it of items) {
          if (it && it["@type"]) ldTypes.push(it["@type"]);
          if (it && Array.isArray(it["@graph"])) for (const g of it["@graph"]) if (g["@type"]) ldTypes.push(g["@type"]);
        }
      } catch (e) { /* invalid JSON-LD counts against the check below */ }
    }
    const hasBizType = ldTypes.some(t => /Organization|LocalBusiness|Store|Restaurant|Product/i.test(t));
    if (jsonLdBlocks.length && ldValid && hasBizType) {
      checks.push(check("json-ld", "JSON-LD structured data (business/product)", "pass", 20, 20,
        "Valid JSON-LD found with types: " + ldTypes.join(", ") + ". Agents can extract facts without scraping prose.",
        null));
    } else if (jsonLdBlocks.length && ldValid) {
      checks.push(check("json-ld", "JSON-LD structured data (business/product)", "warn", 10, 20,
        "JSON-LD exists (" + ldTypes.join(", ") + ") but no Organization/LocalBusiness/Product type an agent can act on.",
        'Add a LocalBusiness or Organization JSON-LD block, and Product blocks for items you sell. AgentReady\'s fixer generates one.'));
    } else {
      checks.push(check("json-ld", "JSON-LD structured data (business/product)", "fail", 0, 20,
        jsonLdBlocks.length ? "JSON-LD blocks found but none parse as valid JSON." : "No JSON-LD at all — the single highest-value fix for agent comprehension.",
        'Add a LocalBusiness JSON-LD block with name, description, telephone, address and openingHours. AgentReady\'s fixer generates one.'));
    }

    const h1Count = countMatches(/<h1[\s>]/gi, doc);
    checks.push(check(
      "heading-structure", "Exactly one <h1>, semantic headings", h1Count === 1 ? "pass" : "warn", h1Count === 1 ? 5 : 2, 5,
      h1Count === 1 ? "One clear page topic for agents to anchor on." : "Found " + h1Count + " <h1> elements — agents may misread the page topic.",
      h1Count === 1 ? null : "Use exactly one <h1> (the page's main topic) and <h2>/<h3> for sections."
    ));

    const imgTotal = countMatches(/<img[\s>]/gi, doc);
    const imgAlt = countMatches(/<img[^>]+alt=["'][^"']+["']/gi, doc);
    const altRatio = imgTotal === 0 ? 1 : imgAlt / imgTotal;
    checks.push(check(
      "image-alt", "Image alt text coverage", altRatio >= 0.8 ? "pass" : (altRatio >= 0.4 ? "warn" : "fail"),
      altRatio >= 0.8 ? 5 : (altRatio >= 0.4 ? 2 : 0), 5,
      imgTotal === 0 ? "No images to describe." : imgAlt + " of " + imgTotal + " images have meaningful alt text — agents are vision-limited on the rest.",
      altRatio >= 0.8 ? null : "Add short, factual alt text to every product/content image."
    ));

    // --- Agent-native files: the open agentic web surface ---
    if (extras.hasLlmsTxt === true) {
      checks.push(check("llms-txt", "llms.txt published", "pass", 15, 15,
        "An llms.txt gives visiting agents a curated, plain-language map of the business.", null));
    } else if (extras.hasLlmsTxt === false) {
      checks.push(check("llms-txt", "llms.txt published", "fail", 0, 15,
        "No /llms.txt — agents have no curated summary of what this business offers or how to engage it.",
        "Publish an llms.txt at the site root. AgentReady's fixer generates one from your page."));
    } else {
      checks.push(check("llms-txt", "llms.txt published", "unknown", 7, 15,
        "Could not probe /llms.txt from here (often browser CORS). The CLI audit checks this definitively.",
        "Publish an llms.txt at the site root. AgentReady's fixer generates one."));
    }

    if (extras.hasAgentManifest === true) {
      checks.push(check("agent-manifest", "Agent manifest published (agent-manifest.json)", "pass", 15, 15,
        "This site publishes an agent network other agents can load and run — full open-agentic-web participation.", null));
    } else if (extras.hasAgentManifest === false) {
      checks.push(check("agent-manifest", "Agent manifest published (agent-manifest.json)", "fail", 0, 15,
        "No agent-manifest.json — other agents cannot discover or call this business's agents.",
        "Publish an agent-manifest.json + network definition (MVP Profile 0.3). AgentReady's fixer generates a starter network."));
    } else {
      checks.push(check("agent-manifest", "Agent manifest published (agent-manifest.json)", "unknown", 7, 15,
        "Could not probe /agent-manifest.json from here. The CLI audit checks this definitively.",
        "Publish an agent-manifest.json + network definition (MVP Profile 0.3). AgentReady's fixer generates a starter network."));
    }

    // --- Transacting: can an agent actually do business here? ---
    const hasMailto = /href=["']mailto:/i.test(doc);
    const hasTel = /href=["']tel:/i.test(doc);
    const hasContact = hasMailto || hasTel || /\/contact/i.test(doc);
    checks.push(check(
      "contact-path", "Machine-followable contact path", hasContact ? "pass" : "fail", hasContact ? 10 : 0, 10,
      hasContact ? "Found " + [hasMailto && "mailto:", hasTel && "tel:", /\/contact/i.test(doc) && "a contact page link"].filter(Boolean).join(", ") + " — an agent can route an enquiry without guessing."
        : "No mailto:, tel: or contact-page link — an agent cannot start a conversation with this business.",
      hasContact ? null : "Add a visible contact page link plus mailto: and tel: links in the footer."
    ));

    const hasPrice = /(\$|£|€)\s?\d+(\.\d{2})?/.test(doc) || /itemprop=["']price["']/i.test(doc);
    const hasFeed = extras.hasFeed === true || /\.(xml|json|csv)["'\s>]/i.test(doc) && /(feed|products|catalog)/i.test(doc);
    if (hasFeed) {
      checks.push(check("machine-feed", "Machine-readable product/feed data", "pass", 10, 10,
        "A product feed or catalog file is linked — agents can enumerate real, priced inventory.", null));
    } else if (hasPrice) {
      checks.push(check("machine-feed", "Machine-readable product/feed data", "warn", 5, 10,
        "Prices appear in page text, but no linked product feed/catalog file was found for agents to enumerate.",
        "Publish a product feed (CSV/JSON/XML) and link it from the page; also mark prices up with Product JSON-LD."));
    } else {
      checks.push(check("machine-feed", "Machine-readable product/feed data", "fail", 0, 10,
        "No prices or feed found — an agent cannot tell what is for sale or what it costs.",
        "Publish a product feed (CSV/JSON/XML) and Product JSON-LD with offers/price for each item."));
    }

    const isHttps = extras.isHttps !== false; // unknown counts as pass-with-note only if URL known http
    checks.push(check(
      "https", "Served over HTTPS", isHttps ? "pass" : "fail", isHttps ? 5 : 0, 5,
      isHttps ? "Agents and browsers can fetch this page securely." : "Plain HTTP — many agent runtimes refuse or downgrade non-HTTPS origins.",
      isHttps ? null : "Serve the site over HTTPS (required by the agentic-web spec outside local development)."
    ));

    const score = checks.reduce((a, c) => a + c.points, 0);
    const grade = score >= 85 ? "A" : score >= 70 ? "B" : score >= 50 ? "C" : score >= 30 ? "D" : "F";
    const fails = checks.filter(c => c.status === "fail").length;
    const summary = score >= 70
      ? "Agent-ready foundation is in place; close the remaining gaps to reach full marks."
      : "Agents will struggle with this site today: " + fails + " failing check(s). The fixes below are ordered by impact.";

    return { score, grade, checks, summary, url: extras.url || null };
  }

  /**
   * Generate the fix artifacts for a page: llms.txt, a LocalBusiness
   * JSON-LD block, and a starter agent-manifest + network definition
   * conforming to the Worldwide Agentic Web MVP Profile 0.3 shape.
   */
  function generateFixes(html, extras) {
    extras = extras || {};
    const doc = String(html || "");
    const titleM = doc.match(/<title[^>]*>([^<]+)<\/title>/i);
    const name = (titleM ? titleM[1].trim().split(/[|–—-]/)[0].trim() : "My Business") || "My Business";
    const descM = doc.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
    const desc = descM ? descM[1].trim() : (name + " — describe what you sell, who you serve, and how to order, in one or two sentences.");
    const telM = doc.match(/href=["']tel:([^"']+)["']/i);
    const mailM = doc.match(/href=["']mailto:([^"']+)["']/i);
    const base = (extras.url || "https://example.com/").replace(/[^/]*$/, "");

    const llmsTxt = [
      "# " + name,
      "",
      "> " + desc,
      "",
      "## Key pages",
      "- [Home](" + base + "): what we sell and how to order",
      "- [Contact](" + base + "contact): reach a human" + (mailM ? " — " + mailM[1] : ""),
      "",
      "## For agents",
      "- Product data: " + base + "products.json",
      "- Agent network: " + base + "agent-manifest.json",
      "- Ordering: use the contact path above; a human confirms every order.",
      ""
    ].join("\n");

    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      "name": name,
      "description": desc,
      "url": base
    };
    if (telM) jsonLd.telephone = telM[1];
    if (mailM) jsonLd.email = mailM[1];

    const manifest = {
      "version": "0.3",
      "site": { "name": name, "description": desc },
      "llm": { "router": "openai-compatible", "model_hint": "gpt-4o-mini", "byok": true },
      "peer_policy": { "allow": [], "consent": "prompt" },
      "networks": [
        { "name": "storefront", "front_man": "concierge", "hocon": "storefront.network.json" }
      ]
    };

    const network = {
      "metadata": { "description": name + " storefront agent network (starter, generated by AgentReady)" },
      "tools": [
        {
          "name": "concierge",
          "function": { "description": "Front agent: answers visitor questions about " + name + " and routes tasks" },
          "instructions": "You are the front agent for " + name + ". Answer questions using only the business facts provided in the site context. For product questions, delegate to catalog. For contact or ordering requests, delegate to contact.",
          "tools": ["catalog", "contact"]
        },
        {
          "name": "catalog",
          "function": { "description": "Answers product and price questions from the published product feed" },
          "instructions": "Use the site's published product feed (products.json) as the only source of prices and availability. Never invent a price.",
          "tools": []
        },
        {
          "name": "contact",
          "function": { "description": "Routes an enquiry to the business through its published contact path" },
          "instructions": "Collect the visitor's name, contact detail and message, then hand it to the business via the contact path in llms.txt. Never promise an order is confirmed; a human confirms.",
          "tools": []
        }
      ]
    };

    return {
      "llms.txt": llmsTxt,
      "json-ld.html": '<script type="application/ld+json">\n' + JSON.stringify(jsonLd, null, 2) + "\n</script>",
      "agent-manifest.json": JSON.stringify(manifest, null, 2),
      "storefront.network.json": JSON.stringify(network, null, 2)
    };
  }

  const api = { audit, generateFixes };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AgentReadyAudit = api;
})(typeof window !== "undefined" ? window : globalThis);
