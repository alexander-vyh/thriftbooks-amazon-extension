const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const { Script } = require("node:vm");

const filename = join(__dirname, "..", "content_script.js");
const script = new Script(readFileSync(filename, "utf8"), { filename });
const isbn = "9780140328721";
const searchUrl = `https://www.thriftbooks.com/browse/?b.search=${isbn}`;
const offer = {
  url: "https://www.thriftbooks.com/w/matilda/250130/item/123/",
  price: 12.49,
  condition: "Very Good",
};
const otherEdition = {
  url: "https://www.thriftbooks.com/w/matilda/250130/item/456/",
  price: 4.99,
};

class Element {
  #text = "";
  children = [];

  constructor(tag) {
    this.tagName = tag.toUpperCase();
  }

  append(...children) {
    this.children.push(...children);
  }

  replaceChildren(...children) {
    this.children = children;
    this.#text = "";
  }

  get textContent() {
    return this.#text + this.children.map((child) => child.textContent).join("");
  }

  set textContent(value) {
    this.replaceChildren();
    this.#text = String(value);
  }
}

async function render(result = {}) {
  let box;
  const document = {
    documentElement: { dataset: {} },
    querySelector: () => null,
    querySelectorAll: () => [{ textContent: JSON.stringify({ "@type": "Book", isbn }) }],
    createElement: (tag) => new Element(tag),
    body: { prepend(element) { box = element; } },
  };
  const browser = {
    runtime: {
      async sendMessage() {
        return { ok: true, url: searchUrl, queryType: "isbn", ...result };
      },
    },
  };
  await script.runInNewContext({ document, browser });
  return box;
}

function listings(box) {
  return box.children.map((row) => {
    const [header] = row.children;
    const [link, price] = header.children;
    assert.equal(link.tagName, "A");
    assert.equal(link.target, "_blank");
    assert.equal(link.rel, "noopener noreferrer");
    return [link.textContent, link.href, price?.textContent];
  });
}

test("the same-edition offer stays primary ahead of a cheaper other edition", async () => {
  const box = await render({ offer, otherEdition });

  assert.deepEqual(listings(box), [
    ["Same edition on ThriftBooks", offer.url, "$12.49"],
    ["Other edition", otherEdition.url, "$4.99"],
  ]);
  assert.match(box.textContent, /Condition: Very Good/);
});

test("an other-edition offer does not put a price on the primary ISBN search", async () => {
  const box = await render({ otherEdition });

  assert.deepEqual(listings(box), [
    ["Find on ThriftBooks", searchUrl, undefined],
    ["Other edition", otherEdition.url, "$4.99"],
  ]);
  assert.match(box.textContent, /Same-edition price not verified/);
});

test("an unverified price leaves a neutral, link-only result", async () => {
  const box = await render();

  assert.deepEqual(listings(box), [["Find on ThriftBooks", searchUrl, undefined]]);
  assert.match(box.textContent, /Same-edition price not verified/);
  assert.doesNotMatch(box.textContent, /\$\d|out of stock|sold out|shipping/i);
});

test("missing ThriftBooks site access leaves the ISBN search link and an explanatory status", async () => {
  const box = await render({ permissionDenied: true });

  assert.deepEqual(listings(box), [["Find on ThriftBooks", searchUrl, undefined]]);
  assert.match(box.textContent, /Price checks need ThriftBooks site access/);
  assert.doesNotMatch(box.textContent, /Enable price checking/i);
});

test("offers without shipping details do not imply free shipping", async () => {
  const { textContent } = await render({ offer });

  assert.match(textContent, /Shipping total unknown/);
  assert.doesNotMatch(textContent, /free shipping|shipping surcharge|estimated shipping time/i);
  assert.deepEqual(textContent.match(/\$\d+\.\d{2}/g), ["$12.49"]);
});

for (const [name, withEstimate, withSurcharge] of [
  ["estimate only", true, false],
  ["surcharge only", false, true],
  ["estimate and surcharge", true, true],
]) {
  test(`shipping details stay separate from the item price: ${name}`, async () => {
    const box = await render({
      offer: {
        ...offer,
        condition: "Good <reader copy>",
        shippingEstimate: withEstimate ? "1–2 days <estimated>" : undefined,
        shippingSurcharge: withSurcharge ? 2.5 : undefined,
      },
    });

    const { textContent } = box;
    assert.deepEqual(listings(box), [["Same edition on ThriftBooks", offer.url, "$12.49"]]);
    assert.match(textContent, /Condition: Good <reader copy>/);
    assert.match(textContent, /Shipping total unknown/);
    assert.equal(textContent.includes("Estimated shipping time: 1–2 days <estimated>"), withEstimate);
    assert.equal(textContent.includes("Shipping surcharge: $2.50"), withSurcharge);
    assert.deepEqual(textContent.match(/\$\d+\.\d{2}/g), withSurcharge ? ["$12.49", "$2.50"] : ["$12.49"]);
    assert.doesNotMatch(textContent, /free shipping/i);
  });
}
