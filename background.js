/* global chrome */
(function initBrowserCompat() {
  // Firefox uses `browser`, Chrome uses `chrome`.
  // This simple shim avoids needing a build step right now.
  if (typeof globalThis.browser === "undefined" && typeof globalThis.chrome !== "undefined") {
    globalThis.browser = globalThis.chrome;
  }
})();

// Configuration
const FETCH_TIMEOUT_MS = 8000; // 8 seconds

async function handleLookup(message) {
  if (!message || message.type !== "TB_LOOKUP") return;

  const { isbn, title, author } = message.payload || {};
  const edition = isbn13(isbn);
  const query = edition ? cleanIsbn(isbn) : buildFallbackQuery(title, author);
  if (!query) return { ok: false, reason: "no_query" };

  const url = thriftbooksSearchUrl(query);
  const queryType = edition ? "isbn" : "text";

  // Base response (link-only mode)
  const response = { ok: true, url, queryType };

  // Check if we have permission to fetch prices
  const hasPermission = await checkThriftBooksPermission();
  if (!hasPermission) {
    // Permission denied - return link-only mode with flag
    return { ...response, permissionDenied: true };
  }

  if (edition) {
    Object.assign(response, await fetchThriftBooksOffers(url, edition));
  }

  return response;
}

function cleanIsbn(value) {
  return typeof value === "string" ? value.toUpperCase().replace(/[\s-]/g, "") : "";
}

function isbn13(value) {
  const isbn = cleanIsbn(value);
  if (/^97[89]\d{10}$/.test(isbn)) {
    return isbn.at(-1) === isbn13CheckDigit(isbn.slice(0, -1)) ? isbn : "";
  }
  if (!/^\d{9}[\dX]$/.test(isbn)) return "";
  const stem = isbn.slice(0, -1);
  if (isbn.at(-1) !== isbn10CheckDigit(stem)) return "";
  const prefix = `978${stem}`;
  return prefix + isbn13CheckDigit(prefix);
}

function isbn13CheckDigit(stem) {
  let sum = 0;
  for (let i = 0; i < stem.length; i++) sum += Number(stem[i]) * (i % 2 ? 3 : 1);
  return String((10 - sum % 10) % 10);
}

function isbn10CheckDigit(stem) {
  let sum = 0;
  for (let i = 0; i < stem.length; i++) sum += Number(stem[i]) * (10 - i);
  const digit = (11 - sum % 11) % 11;
  return digit === 10 ? "X" : String(digit);
}

function editionPageIsbn(edition) {
  if (!edition.startsWith("978")) return edition;
  const stem = edition.slice(3, -1);
  return stem + isbn10CheckDigit(stem);
}

function buildFallbackQuery(title, author) {
  const t = (title || "").trim();
  const a = (author || "").trim();
  if (!t) return "";
  return a ? `${t} ${a}` : t;
}

// Provider import without bundling: copy/paste the function for now.
// If you prefer a bundler later, you can do proper imports.
function thriftbooksSearchUrl(query) {
  const base = "https://www.thriftbooks.com/browse/";
  const url = new URL(base);
  url.searchParams.set("b.search", query);
  return url.toString();
}

// Permission management
async function checkThriftBooksPermission() {
  try {
    return await browser.permissions.contains({
      origins: ["https://www.thriftbooks.com/*"]
    });
  } catch (err) {
    console.warn("Permission check failed:", err);
    return false;
  }
}

async function fetchThriftBooksOffers(searchUrl, edition) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const result = { foundEdition: false };
  try {
    const work = await fetchThriftBooksWork(searchUrl, controller.signal);
    if (work) {
      collectOffers(work, edition, result);
      if (!result.offer) {
        // ISBN search can redirect to a recommended edition. Select the requested
        // ISBN explicitly: the default page may omit its in-stock copies.
        const selection = new URL("item/", work.url);
        selection.searchParams.set("isbn", editionPageIsbn(edition));
        const selectedWork = await fetchThriftBooksWork(selection, controller.signal);
        if (selectedWork?.url.href === work.url.href) collectOffers(selectedWork, edition, result);
      }
    }
  } catch (err) {
    console.warn("ThriftBooks offer lookup failed:", err);
  } finally {
    clearTimeout(timeout);
  }

  const { offer, otherEdition, foundEdition } = result;
  return foundEdition ? { offer, otherEdition } : {};
}

async function fetchThriftBooksWork(url, signal) {
  const response = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) return null;

  const source = new URL(response.url);
  if (source.origin !== "https://www.thriftbooks.com") return null;
  const workPath = source.pathname.match(/^(\/w\/[^/]+\/\d+\/)(?:item\/)?$/);
  if (!workPath) return null;

  // ThriftBooks serializes its offer rows in the server-rendered Next.js
  // payload. Free text and work-level prices do not identify particular copies.
  const html = await response.text();
  const script = html.match(/<script\b[^>]*\s+id\s*=\s*["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script\s*>/i);
  if (!script) return null;
  const formats = JSON.parse(script[1])?.props?.pageProps?.data?.formats;
  return Array.isArray(formats) ? { url: new URL(workPath[1], source), formats } : null;
}

function collectOffers(work, edition, result) {
  for (const format of work.formats) {
    if (offerIsbn(format?.fallbackCondition) === edition) result.foundEdition = true;
    if (!Array.isArray(format?.conditions)) continue;
    for (const row of format.conditions) {
      const isbn = offerIsbn(row);
      if (!isbn) continue;
      const exact = isbn === edition;
      if (exact) result.foundEdition = true;
      const { price, quantity } = row;
      if (!Number.isFinite(price) || price <= 0 || !(quantity > 0) ||
          row.isBackorder || row.isPreOrder || row.hasShipCountryRestriction) continue;

      const key = exact ? "offer" : "otherEdition";
      if (!result[key] || price < result[key].price) result[key] = makeOffer(row, isbn, work.url);
    }
  }
}

function offerIsbn(row) {
  const isbn = isbn13(row?.isbn);
  const ean = isbn13(row?.ean);
  return isbn && ean && isbn !== ean ? "" : isbn || ean;
}

function makeOffer(row, isbn, workUrl) {
  const url = new URL(workUrl);
  // ThriftBooks uses ASINs as selectors for some formats with a valid EAN.
  const selector = /^B[A-Z0-9]{9}$/.test(row.isbn) ? row.isbn : editionPageIsbn(isbn);
  url.searchParams.set("isbn", selector);
  if (Number.isSafeInteger(row.idIq) && row.idIq > 0) url.searchParams.set("idiq", row.idIq);
  const offer = { price: row.price, url: url.href };
  if (typeof row.name === "string" && row.name.trim()) offer.condition = row.name.trim();
  if (typeof row.estimatedShippingMessage === "string" && row.estimatedShippingMessage.trim()) {
    offer.shippingEstimate = row.estimatedShippingMessage.trim();
  }
  if (Number.isFinite(row.shippingSurcharge) && row.shippingSurcharge > 0) {
    offer.shippingSurcharge = row.shippingSurcharge;
  }
  return offer;
}

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Support both promise and callback styles.
  Promise.resolve(handleLookup(message))
    .then((resp) => sendResponse(resp))
    .catch((err) => sendResponse({ ok: false, reason: "error", error: String(err) }));
  return true;
});
