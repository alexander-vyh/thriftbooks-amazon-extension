/* global chrome */
(function initBrowserCompat() {
  // Firefox uses `browser`, Chrome uses `chrome`.
  // This simple shim avoids needing a build step right now.
  if (typeof globalThis.browser === "undefined" && typeof globalThis.chrome !== "undefined") {
    globalThis.browser = globalThis.chrome;
  }
})();

(async function main() {
  // Avoid double-injection on SPA-like navigations
  if (document.documentElement.dataset.tbInjected === "1") return;
  document.documentElement.dataset.tbInjected = "1";

  const isbn = findIsbnOnPage();
  if (!isbn) return;

  const offers = injectBookPanel(isbn);
  const resp = await browser.runtime.sendMessage({
    type: "TB_LOOKUP",
    payload: { isbn }
  }).catch(() => null);

  if (!resp?.ok || !resp.url) {
    offers.remove();
    return;
  }

  updateThriftbooksLink(offers, resp, isbn);
})();

function findIsbnOnPage() {
  // Strategy 1: JSON-LD (if present)
  const isbnFromLd = findIsbnInJsonLd();
  if (isbnFromLd) return isbnFromLd;

  // Strategy 2: Product details text scan (robust to layout changes)
  const containers = [
    document.querySelector("#detailBullets_feature_div"),
    document.querySelector("#productDetails_feature_div"),
    document.querySelector("#prodDetails"),
    document.body
  ].filter(Boolean);

  for (const el of containers) {
    const text = el.innerText || "";
    const isbn = extractIsbn(text);
    if (isbn) return isbn;
  }

  return "";
}

function findIsbnInJsonLd() {
  const nodes = document.querySelectorAll('script[type="application/ld+json"]');
  for (const n of nodes) {
    const raw = n.textContent?.trim();
    if (!raw) continue;
    try {
      const data = JSON.parse(raw);
      const found = deepFindIsbn(data);
      if (found) return found;
    } catch {
      // ignore
    }
  }
  return "";
}

function deepFindIsbn(obj) {
  if (!obj) return "";
  if (Array.isArray(obj)) {
    for (const x of obj) {
      const r = deepFindIsbn(x);
      if (r) return r;
    }
    return "";
  }
  if (typeof obj === "object") {
    // Common keys: isbn, isbn13, isbn10
    for (const k of ["isbn", "isbn13", "isbn10"]) {
      const v = obj[k];
      const r = extractIsbn(String(v || ""));
      if (r) return r;
    }
    for (const v of Object.values(obj)) {
      const r = deepFindIsbn(v);
      if (r) return r;
    }
  }
  return "";
}

function extractIsbn(text) {
  if (!text) return "";

  // Prefer ISBN-13 if both exist
  const isbn13 = text.match(/ISBN-13\s*[:\)]?\s*([0-9][0-9\-\s]{11,}[0-9])/i);
  if (isbn13) {
    const cleaned = isbn13[1].replace(/[^0-9]/g, "");
    if (/^\d{13}$/.test(cleaned)) return cleaned;
  }

  const isbn10 = text.match(/ISBN-10\s*[:\)]?\s*([0-9X][0-9X\-\s]{8,}[0-9X])/i);
  if (isbn10) {
    const cleaned = isbn10[1].toUpperCase().replace(/[^0-9X]/g, "");
    if (/^\d{9}[\dX]$/.test(cleaned)) return cleaned;
  }

  // Fallback: any 13-digit sequence that often shows up as ISBN
  const any13 = text.match(/\b97[89][0-9]{10}\b/);
  if (any13) return any13[0];

  return "";
}

function injectBookPanel(isbn) {
  const anchorTarget =
    document.querySelector("#buybox") ||
    document.querySelector("#rightCol") ||
    document.querySelector("#centerCol") ||
    document.body;

  const box = createWidgetElement("div", "tb-box");
  const offers = createWidgetElement("div", "tb-offers tb-loading");
  const row = createWidgetElement("div", "tb-row");
  const header = createWidgetElement("div", "tb-header");
  header.append(
    createWidgetElement("span", "tb-spinner"),
    createWidgetElement("span", "tb-link-text", "Checking ThriftBooks..."),
  );
  row.append(header, createWidgetElement("div", "tb-sub", `ISBN: ${isbn}`));
  offers.append(row);

  // Use ordinary ISBN links: no affiliate tracking, price scraping, or requests before a click.
  const searches = createWidgetElement("div", "tb-search-links");
  searches.append(
    createExternalLink(`https://www.abebooks.com/servlet/SearchResults?isbn=${isbn}`, "Search AbeBooks"),
    createExternalLink(`https://bookshop.org/search?keywords=${bookshopIsbn(isbn)}`, "Search Bookshop.org"),
    createExternalLink(`https://search.worldcat.org/search?q=${encodeURIComponent(`bn:${isbn}`)}`, "Find at a library"),
  );
  box.append(offers, searches);

  anchorTarget.prepend(box);
  return offers;
}

function bookshopIsbn(isbn) {
  // Bookshop.org searches the ISBN-13 form, even when the page only shows ISBN-10.
  if (isbn.length === 13) return isbn;
  const stem = `978${isbn.slice(0, -1)}`;
  let sum = 0;
  for (let i = 0; i < stem.length; i++) sum += Number(stem[i]) * (i % 2 ? 3 : 1);
  return `${stem}${(10 - sum % 10) % 10}`;
}

function updateThriftbooksLink(offers, resp, isbn) {
  const { url, offer, otherEdition, permissionDenied } = resp;
  let details = `ISBN: ${isbn}`;
  if (permissionDenied) {
    details += " • Price checks need ThriftBooks site access";
  } else if (!offer) {
    details += " • Same-edition price not verified";
  }

  offers.className = "tb-offers";
  const primary = renderThriftbooksListing(
    offer?.url ?? url, offer ? "Same edition on ThriftBooks" : "Find on ThriftBooks", offer, details,
  );
  if (otherEdition) {
    const alternative = renderThriftbooksListing(otherEdition.url, "Other edition", otherEdition);
    alternative.className += " tb-other-edition";
    offers.replaceChildren(primary, alternative);
  } else {
    offers.replaceChildren(primary);
  }
}

function renderThriftbooksListing(url, label, offer, details = "") {
  const row = createWidgetElement("div", "tb-row");
  const header = createWidgetElement("div", "tb-header");
  header.append(createExternalLink(url, label));

  if (offer) {
    header.append(createWidgetElement("div", "tb-price", `$${offer.price.toFixed(2)}`));
    if (details) details += " • ";
    if (offer.condition) details += `Condition: ${offer.condition} • `;
    details += "Shipping total unknown";
    if (offer.shippingEstimate) details += ` • Estimated shipping time: ${offer.shippingEstimate}`;
    if (offer.shippingSurcharge) details += ` • Shipping surcharge: $${offer.shippingSurcharge.toFixed(2)}`;
  }

  row.append(header, createWidgetElement("div", "tb-sub", details));
  return row;
}

function createExternalLink(url, label) {
  const link = createWidgetElement("a", "tb-link", label);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function createWidgetElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
