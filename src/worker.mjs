const CANONICAL_HOST = "pixelflowlevel.app";

const BLOCKED_COUNTRIES = new Set(["BR", "SG", "CN", "VN", "AR", "PK"]);
const BLOCKED_PRIMARY_LANGUAGES = new Set(["pt-br", "es-ar"]);
const EDGE_EXEMPT_PATHS = new Set(["/robots.txt", "/ads.txt", "/sitemap.xml"]);

const LEGACY_GOOGLE_LOADER_RE =
  /<script>\s*window\.__pf_load_google\s*=[\s\S]*?<\/script>/;

const KNOWN_GOOD_BOT_UA_RE =
  /bot|crawl|spider|google|bing|applebot|mediapartners|adsbot|facebookexternalhit|twitterbot|slurp|yandex|duckduck|lighthouse|pagespeed/i;
const MODERN_CHROME_UA_RE = /\bChrome\/(\d+)\./i;

const HARDENED_GOOGLE_LOADER_SCRIPT = `<script>
  (function () {
    const CANONICAL_HOST = 'pixelflowlevel.app';
    const BLOCKED_LANGUAGES = ['pt-br', 'es-ar', 'ur-pk'];
    const BLOCKED_TIMEZONES = new Set([
      'America/Sao_Paulo',
      'America/Fortaleza',
      'America/Recife',
      'America/Bahia',
      'America/Belem',
      'America/Manaus',
      'America/Cuiaba',
      'America/Campo_Grande',
      'America/Porto_Velho',
      'America/Boa_Vista',
      'America/Rio_Branco',
      'America/Noronha',
      'America/Maceio',
      'America/Araguaina',
      'America/Santarem',
      'America/Eirunepe',
      'America/Buenos_Aires',
      'Asia/Karachi',
      'Asia/Singapore',
      'Asia/Ho_Chi_Minh',
      'Asia/Saigon',
      'Asia/Shanghai',
      'Asia/Chongqing',
      'Asia/Harbin',
      'Asia/Urumqi'
    ]);

    function isAutomatedBrowser() {
      const ua = navigator.userAgent || '';
      if (navigator.webdriver) return true;
      if (window.__nightmare || window._phantom || window.callPhantom) return true;
      if (/HeadlessChrome|PhantomJS|Playwright|Puppeteer/i.test(ua)) return true;
      return false;
    }

    function isAndroidWebView() {
      const ua = navigator.userAgent || '';
      return /Android/i.test(ua) && (
        ua.includes('; wv)') ||
        ua.includes(' wv)') ||
        (ua.includes('Version/4.0') && ua.includes('Chrome/'))
      );
    }

    function hasBlockedLocaleOrTimezone() {
      const primaryLang = (
        (Array.isArray(navigator.languages) && navigator.languages[0]) ||
        navigator.language ||
        ''
      ).toLowerCase();
      if (BLOCKED_LANGUAGES.some((tag) => primaryLang === tag || primaryLang.startsWith(tag + '-'))) {
        return true;
      }
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
        if (BLOCKED_TIMEZONES.has(tz) || tz.startsWith('America/Argentina/')) {
          return true;
        }
      } catch (e) {
        /* ignore timezone lookup errors */
      }
      return false;
    }

    function isCanonicalProductionHost() {
      return window.location.hostname === CANONICAL_HOST;
    }

    function isAnalyticsDisabledByEdge() {
      return Boolean(document.body && document.body.dataset.pfBotGate === '1');
    }

    function isAdsPermanentlyBlocked() {
      if (!isCanonicalProductionHost()) return true;
      if (isAnalyticsDisabledByEdge()) return true;
      if (document.body && document.body.dataset.adsense === 'off') return true;
      if (isAutomatedBrowser() || isAndroidWebView() || hasBlockedLocaleOrTimezone()) return true;
      return false;
    }

    function canLoadAds() {
      if (isAdsPermanentlyBlocked()) return false;
      if (document.visibilityState && document.visibilityState !== 'visible') return false;
      return true;
    }

    function loadGtag() {
      if (window.__pf_gtag_loaded) return;
      if (!isCanonicalProductionHost() || isAutomatedBrowser() || isAnalyticsDisabledByEdge()) return;
      window.__pf_gtag_loaded = true;
      const gtagScript = document.createElement('script');
      gtagScript.async = true;
      gtagScript.src = 'https://www.googletagmanager.com/gtag/js?id=G-HCVTYH1N52';
      gtagScript.onload = () => {
        window.dataLayer = window.dataLayer || [];
        function gtag() { dataLayer.push(arguments); }
        window.gtag = gtag;
        gtag('js', new Date());
        gtag('config', 'G-HCVTYH1N52');
      };
      document.head.appendChild(gtagScript);
    }

    function loadAds() {
      if (window.__pf_ads_loaded) return;
      if (!canLoadAds()) return;
      window.__pf_ads_loaded = true;
      const ads = document.createElement('script');
      ads.async = true;
      ads.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-6428701926694635';
      ads.crossOrigin = 'anonymous';
      document.head.appendChild(ads);
    }

    window.__pf_load_google = function (options = {}) {
      window.__pf_google_loaded = true;
      if (!options.skipAds) {
        loadAds();
      }
      loadGtag();
    };

    window.addEventListener('load', () => {
      if (!isCanonicalProductionHost() || isAutomatedBrowser() || isAnalyticsDisabledByEdge()) return;

      const MIN_VISIBLE_MS_FOR_ADS = 4000;
      const MIN_SCROLL_PX_FOR_INTERACTION = 150;
      const GTAG_DELAY_MS = 3000;
      const initialScrollY = window.scrollY || 0;

      let visibleMs = 0;
      let lastVisibleAt = document.visibilityState === 'visible' ? Date.now() : null;
      let hasMeaningfulInteraction = false;

      function currentVisibleMs() {
        if (lastVisibleAt === null) return visibleMs;
        return visibleMs + Math.max(0, Date.now() - lastVisibleAt);
      }

      function evaluate() {
        const elapsed = currentVisibleMs();
        if (!window.__pf_gtag_loaded && (hasMeaningfulInteraction || elapsed >= GTAG_DELAY_MS)) {
          loadGtag();
        }
        if (
          !window.__pf_ads_loaded &&
          hasMeaningfulInteraction &&
          elapsed >= MIN_VISIBLE_MS_FOR_ADS
        ) {
          loadAds();
        }
        if (window.__pf_gtag_loaded && (window.__pf_ads_loaded || isAdsPermanentlyBlocked())) {
          clearInterval(ticker);
        }
      }

      function onRealInteraction() {
        hasMeaningfulInteraction = true;
        evaluate();
      }

      function onScroll() {
        if (Math.abs((window.scrollY || 0) - initialScrollY) >= MIN_SCROLL_PX_FOR_INTERACTION) {
          hasMeaningfulInteraction = true;
          window.removeEventListener('scroll', onScroll);
          evaluate();
        }
      }

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          if (lastVisibleAt === null) lastVisibleAt = Date.now();
          evaluate();
        } else if (lastVisibleAt !== null) {
          visibleMs += Math.max(0, Date.now() - lastVisibleAt);
          lastVisibleAt = null;
        }
      });

      window.addEventListener('pointerdown', onRealInteraction, { once: true, passive: true });
      window.addEventListener('keydown', onRealInteraction, { once: true, passive: true });
      window.addEventListener('scroll', onScroll, { passive: true });

      const ticker = setInterval(evaluate, 500);
    });
  })();
</script>`;

function redirect(url) {
  return Response.redirect(url.toString(), 308);
}

function assetRequest(request, pathname) {
  const url = new URL(request.url);
  url.pathname = pathname;
  return new Request(url, request);
}

function withSecurityHeaders(response, extraHeaders = {}) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  for (const [key, value] of Object.entries(extraHeaders)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function getBlockedPrimaryLanguage(acceptLanguage) {
  if (!acceptLanguage) return null;
  let bestLang = "";
  let bestQ = -1;

  for (const part of acceptLanguage.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const segments = trimmed.split(";").map((s) => s.trim());
    const lang = (segments[0] || "").toLowerCase();
    if (!lang || lang === "*") continue;

    let q = 1;
    for (const param of segments.slice(1)) {
      if (param.toLowerCase().startsWith("q=")) {
        const parsed = Number.parseFloat(param.slice(2));
        if (!Number.isNaN(parsed)) q = parsed;
      }
    }
    if (q > bestQ) {
      bestQ = q;
      bestLang = lang;
    }
  }

  if (bestQ <= 0 || !bestLang) return null;
  for (const blocked of BLOCKED_PRIMARY_LANGUAGES) {
    if (bestLang === blocked || bestLang.startsWith(`${blocked}-`)) {
      return blocked;
    }
  }
  return null;
}

function getEdgeBlockReason(request, pathname) {
  if (EDGE_EXEMPT_PATHS.has(pathname)) {
    return null;
  }

  const cfCountry = (request.cf?.country || "").toUpperCase();
  if (cfCountry && BLOCKED_COUNTRIES.has(cfCountry)) {
    return `country:${cfCountry}`;
  }

  const blockedLang = getBlockedPrimaryLanguage(
    request.headers?.get?.("accept-language") || ""
  );
  if (blockedLang) {
    return `lang:${blockedLang}`;
  }

  return null;
}

function isSuspiciousSpoofedChrome(request) {
  const ua = request.headers?.get?.("user-agent") || "";
  if (!ua || KNOWN_GOOD_BOT_UA_RE.test(ua)) {
    return false;
  }
  const match = ua.match(MODERN_CHROME_UA_RE);
  if (!match) return false;
  const majorVersion = Number.parseInt(match[1], 10);
  if (Number.isNaN(majorVersion) || majorVersion < 120) {
    return false;
  }
  const secFetchDest = request.headers?.get?.("sec-fetch-dest");
  const secFetchMode = request.headers?.get?.("sec-fetch-mode");
  return !secFetchDest && !secFetchMode;
}

function isHtmlResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  return contentType.toLowerCase().includes("text/html");
}

async function applyHardenedHtmlLoader(request, response) {
  if (request.method === "HEAD" || !isHtmlResponse(response)) {
    return response;
  }

  const html = await response.text();
  if (!LEGACY_GOOGLE_LOADER_RE.test(html)) {
    return new Response(html, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  }

  const spoofedChrome = isSuspiciousSpoofedChrome(request);
  let updatedHtml = html.replace(LEGACY_GOOGLE_LOADER_RE, HARDENED_GOOGLE_LOADER_SCRIPT);
  if ((response.status === 404 || spoofedChrome) && !/data-adsense=["']off["']/i.test(updatedHtml)) {
    updatedHtml = updatedHtml.replace(/<body(\b[^>]*)>/i, '<body$1 data-adsense="off">');
  }
  if (spoofedChrome && !/data-pf-bot-gate=["']1["']/i.test(updatedHtml)) {
    updatedHtml = updatedHtml.replace(/<body(\b[^>]*)>/i, '<body$1 data-pf-bot-gate="1">');
  }

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("etag");
  if (spoofedChrome) {
    headers.set("X-PF-Bot-Gate", "missing-sec-fetch");
  }

  return new Response(updatedHtml, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    const blockReason = getEdgeBlockReason(request, url.pathname);
    if (blockReason) {
      return withSecurityHeaders(
        new Response("Forbidden", {
          status: 403,
          headers: {
            "Content-Type": "text/plain; charset=UTF-8",
            "Cache-Control": "no-store",
            "X-PF-Block": blockReason,
          },
        })
      );
    }

    if (url.hostname === `www.${CANONICAL_HOST}`) {
      url.hostname = CANONICAL_HOST;
      return redirect(url);
    }

    if (url.pathname === "/index.html") {
      url.pathname = "/";
      return redirect(url);
    }

    const levelIndex = url.pathname.match(/^\/level\/(\d+)\/index\.html$/);
    if (levelIndex) {
      url.pathname = `/level/${levelIndex[1]}/`;
      return redirect(url);
    }

    const levelWithoutSlash = url.pathname.match(/^\/level\/(\d+)$/);
    if (levelWithoutSlash) {
      url.pathname = `/level/${levelWithoutSlash[1]}/`;
      return redirect(url);
    }

    const assetPath = url.pathname.endsWith("/")
      ? `${url.pathname}index.html`
      : url.pathname;
    let response = await env.ASSETS.fetch(assetRequest(request, assetPath));

    if (response.status === 404 && url.pathname !== "/404.html") {
      const fallback = await env.ASSETS.fetch(assetRequest(request, "/404.html"));
      response = new Response(fallback.body, {
        status: 404,
        headers: fallback.headers,
      });
    }

    response = await applyHardenedHtmlLoader(request, response);
    return withSecurityHeaders(response);
  },
};
