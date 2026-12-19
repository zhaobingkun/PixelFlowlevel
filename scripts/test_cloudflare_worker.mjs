#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import worker from "../src/worker.mjs";


const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");

if (typeof globalThis.Headers === "undefined") {
  globalThis.Headers = class Headers {
    constructor(init = {}) {
      this.values = new Map();
      if (init instanceof globalThis.Headers) {
        for (const [key, value] of init.values) this.set(key, value);
      } else {
        for (const [key, value] of Object.entries(init)) this.set(key, value);
      }
    }

    get(name) {
      return this.values.get(name.toLowerCase()) ?? null;
    }

    set(name, value) {
      this.values.set(name.toLowerCase(), String(value));
    }

    delete(name) {
      this.values.delete(name.toLowerCase());
    }
  };
}

if (typeof globalThis.Request === "undefined") {
  globalThis.Request = class Request {
    constructor(input) {
      this.url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
    }
  };
}

if (typeof globalThis.Response === "undefined") {
  globalThis.Response = class Response {
    constructor(body = null, init = {}) {
      this.body = body;
      this.status = init.status ?? 200;
      this.statusText = init.statusText ?? "";
      this.headers = new globalThis.Headers(init.headers);
    }

    static redirect(url, status = 302) {
      return new globalThis.Response(null, {
        status,
        headers: { Location: String(url) },
      });
    }

    async text() {
      if (this.body === null || this.body === undefined) return "";
      return Buffer.isBuffer(this.body) ? this.body.toString("utf8") : String(this.body);
    }
  };
}

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=UTF-8";
  if (filePath.endsWith(".css")) return "text/css; charset=UTF-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=UTF-8";
  if (filePath.endsWith(".xml")) return "application/xml; charset=UTF-8";
  return "application/octet-stream";
}

const env = {
  ASSETS: {
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      const relative = pathname.replace(/^\/+/, "");
      const filePath = path.resolve(DIST, relative);
      if (!filePath.startsWith(`${DIST}${path.sep}`)) {
        return new Response("not found", { status: 404 });
      }
      try {
        const body = await readFile(filePath);
        return new Response(body, {
          status: 200,
          headers: { "Content-Type": contentType(filePath) },
        });
      } catch {
        return new Response("not found", { status: 404 });
      }
    },
  },
};

async function fetchPath(
  pathname,
  hostname = "pixelflowlevel.app",
  options = {}
) {
  const req = new Request(`https://${hostname}${pathname}`, {
    method: options.method || "GET",
    headers: options.headers || {},
  });
  if (options.cf) {
    Object.defineProperty(req, "cf", { value: options.cf });
  }
  return worker.fetch(req, env);
}

let response = await fetchPath("/");
assert.equal(response.status, 200);
const homeHtml = await response.text();
assert.match(homeHtml, /Pixel Flow/i);
assert.match(homeHtml, /MIN_VISIBLE_MS_FOR_ADS = 4000/);
assert.match(homeHtml, /MIN_SCROLL_PX_FOR_INTERACTION = 150/);
assert.match(homeHtml, /America\/Sao_Paulo/);
assert.doesNotMatch(homeHtml, /FALLBACK_VISIBLE_MS_FOR_ADS/);
assert.doesNotMatch(homeHtml, /cancelTimerAndLoad/);
assert.equal(response.headers.get("x-content-type-options"), "nosniff");

response = await fetchPath("/levels.html");
assert.equal(response.status, 200);

response = await fetchPath("/missing_levels_1-5000.txt");
assert.equal(response.status, 200);
assert.match(await response.text(), /^\d+/m);

response = await fetchPath("/level/1/");
assert.equal(response.status, 200);
const levelHtml = await response.text();
assert.match(levelHtml, /isAdsPermanentlyBlocked/);
assert.doesNotMatch(levelHtml, /cancelTimerAndLoad/);

response = await fetchPath("/level/1");
assert.equal(response.status, 308);
assert.equal(response.headers.get("location"), "https://pixelflowlevel.app/level/1/");

response = await fetchPath("/level/1/index.html");
assert.equal(response.status, 308);
assert.equal(response.headers.get("location"), "https://pixelflowlevel.app/level/1/");

response = await fetchPath("/index.html");
assert.equal(response.status, 308);
assert.equal(response.headers.get("location"), "https://pixelflowlevel.app/");

response = await fetchPath("/level/999999/");
assert.equal(response.status, 404);
const notFoundHtml = await response.text();
assert.match(notFoundHtml, /404|not found/i);
assert.match(notFoundHtml, /data-adsense="off"/);

response = await fetchPath("/", "www.pixelflowlevel.app");
assert.equal(response.status, 308);
assert.equal(response.headers.get("location"), "https://pixelflowlevel.app/");

// Edge country & language blocking checks
for (const country of ["BR", "SG", "CN", "VN", "AR", "PK"]) {
  response = await fetchPath("/level/1/", "pixelflowlevel.app", { cf: { country } });
  assert.equal(response.status, 403, `expected 403 for country ${country}`);
  assert.equal(response.headers.get("x-pf-block"), `country:${country}`);
  assert.doesNotMatch(await response.text(), /adsbygoogle|gtag/i);
}

response = await fetchPath("/level/1/", "pixelflowlevel.app", {
  cf: { country: "US" },
  headers: { "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8" },
});
assert.equal(response.status, 403);
assert.equal(response.headers.get("x-pf-block"), "lang:pt-br");

response = await fetchPath("/level/1/", "pixelflowlevel.app", {
  cf: { country: "US" },
  headers: { "Accept-Language": "es-AR,es;q=0.9,en;q=0.7" },
});
assert.equal(response.status, 403);
assert.equal(response.headers.get("x-pf-block"), "lang:es-ar");

// Normal US / en-US visitors pass cleanly
response = await fetchPath("/level/1/", "pixelflowlevel.app", {
  cf: { country: "US" },
  headers: { "Accept-Language": "en-US,en;q=0.9,pt-BR;q=0.3" },
});
assert.equal(response.status, 200);

// Exempt technical files remain accessible for crawlers and AdSense verification
for (const exemptPath of ["/robots.txt", "/ads.txt", "/sitemap.xml"]) {
  response = await fetchPath(exemptPath, "pixelflowlevel.app", {
    cf: { country: "BR" },
    headers: { "Accept-Language": "pt-BR" },
  });
  assert.equal(response.status, 200, `expected 200 for exempt path ${exemptPath}`);
}

// Spoofed modern Chrome UA missing Sec-Fetch-* still gets 200 HTML (SEO-safe) but disables ads & gtag
response = await fetchPath("/level/1/", "pixelflowlevel.app", {
  cf: { country: "US" },
  headers: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36",
  },
});
assert.equal(response.status, 200);
assert.equal(response.headers.get("x-pf-bot-gate"), "missing-sec-fetch");
const spoofedHtml = await response.text();
assert.match(spoofedHtml, /data-adsense="off"/);
assert.match(spoofedHtml, /data-pf-bot-gate="1"/);

// Real modern Chrome with Sec-Fetch-Dest passes without bot gate
response = await fetchPath("/level/1/", "pixelflowlevel.app", {
  cf: { country: "US" },
  headers: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
  },
});
assert.equal(response.status, 200);
assert.equal(response.headers.get("x-pf-bot-gate"), null);
assert.doesNotMatch(await response.text(), /data-pf-bot-gate="1"/);

// Googlebot / Mediapartners-Google without Sec-Fetch-* is never gated
for (const botUa of [
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mediapartners-Google",
  "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
]) {
  response = await fetchPath("/level/1/", "pixelflowlevel.app", {
    cf: { country: "US" },
    headers: { "User-Agent": botUa },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-pf-bot-gate"), null);
}

// HEAD requests on HTML do not fail
response = await fetchPath("/", "pixelflowlevel.app", { method: "HEAD", cf: { country: "US" } });
assert.equal(response.status, 200);

console.log("Cloudflare Worker routing and IVT-hardening tests passed");
