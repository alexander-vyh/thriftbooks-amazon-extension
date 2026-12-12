const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const script = readFileSync(join(__dirname, '..', 'background.js'), 'utf8');
const work = 'https://www.thriftbooks.com/w/example/123/';
const search = isbn => `https://www.thriftbooks.com/browse/?b.search=${isbn}`;
const selection = isbn => `${work}item/?isbn=${isbn}`;
const exact = { isbn: '0262033844', ean: '9780262033848', name: 'Acceptable', price: 11.39, quantity: 1, idIq: 1234 };
const other = { isbn: '026204630X', ean: '9780262046305', name: 'Very Good', price: 9.79, quantity: 1, idIq: 5678 };

function page(formats, url = `${work}item/`) {
  const data = JSON.stringify({ props: { pageProps: { data: { formats } } } });
  return { ok: true, url, text: async () => `<script type="application/json" id="__NEXT_DATA__">${data}</script>` };
}

function lookup(isbn, pages, hasPermission = true) {
  let handler;
  const unexpected = [];
  runInNewContext(script, {
    URL, AbortController, setTimeout, clearTimeout,
    console: { warn() {} },
    browser: {
      permissions: { contains: async () => hasPermission },
      runtime: { onMessage: { addListener(fn) { handler = fn; } } }
    },
    async fetch(url) {
      if (!pages.has(String(url))) {
        unexpected.push(String(url));
        throw new Error('Unexpected request');
      }
      const response = pages.get(String(url));
      if (response instanceof Error) throw response;
      return response;
    }
  });
  return new Promise(resolve => handler({ type: 'TB_LOOKUP', payload: { isbn } }, null, resolve))
    .then(result => {
      assert.deepEqual(unexpected, []);
      return JSON.parse(JSON.stringify(result));
    });
}

test('keeps the cheapest available same-ISBN copy separate from cheaper other editions', async () => {
  const result = await lookup(exact.ean, new Map([[search(exact.ean), page([{ conditions: [
    other,
    { ...exact, price: 2, quantity: 0 },
    { ...exact, price: 3, isBackorder: true },
    { ...exact, price: 4, isPreOrder: true },
    { ...exact, price: 5, hasShipCountryRestriction: true },
    { ...exact, price: 6, ean: other.ean },
    { ...exact, price: 7, isbn: '0262033845', ean: '9780262033849' },
    { ...exact, price: 17.29, name: 'Good', idIq: 2222 },
    { ...exact, ean: '', estimatedShippingMessage: 'Ships within 24 hours', shippingSurcharge: 2.5 }
  ] }])]]));
  assert.deepEqual(result.offer, {
    url: `${work}?isbn=0262033844&idiq=1234`, price: 11.39, condition: 'Acceptable',
    shippingEstimate: 'Ships within 24 hours', shippingSurcharge: 2.5
  });
  assert.deepEqual(result.otherEdition, {
    url: `${work}?isbn=026204630X&idiq=5678`, price: 9.79, condition: 'Very Good'
  });
});

test('selects the requested edition when the default work page only lists recommendations', async () => {
  const result = await lookup(exact.ean, new Map([
    [search(exact.ean), page([{ conditions: [other] }])],
    [selection(exact.isbn), page([{ conditions: [{ ...exact, isbn: '' }] }], selection(exact.isbn))]
  ]));
  assert.equal(result.offer.url, `${work}?isbn=0262033844&idiq=1234`);
  assert.equal(result.offer.price, 11.39);
  assert.equal(result.otherEdition.price, 9.79);
});

test('recognizes ISBN-10 with X and matches it against ISBN-13', async () => {
  const result = await lookup('0-262-04630-x', new Map([
    [search(other.isbn), page([{ conditions: [{ ...other, isbn: '' }] }])]
  ]));
  assert.equal(result.offer.url, `${work}?isbn=026204630X&idiq=5678`);
  assert.equal(result.offer.price, 9.79);
});

test('returns only the separate alternative when the exact edition is confirmed but unsellable', async () => {
  const result = await lookup(exact.ean, new Map([
    [search(exact.ean), page([{ fallbackCondition: exact, conditions: [other] }])],
    [selection(exact.isbn), new Error('Temporarily unavailable')]
  ]));
  assert.equal(result.url, search(exact.ean));
  assert.equal(result.offer, undefined);
  assert.equal(result.otherEdition.price, 9.79);
});

test('shows no price if the work never confirms the requested ISBN', async () => {
  const result = await lookup(exact.ean, new Map([
    [search(exact.ean), page([{ conditions: [other] }])],
    [selection(exact.isbn), page([{ conditions: [exact] }], 'https://www.thriftbooks.com/w/unrelated/456/item/')]
  ]));
  assert.deepEqual(result, { ok: true, url: search(exact.ean), queryType: 'isbn' });
});

test('keeps the search link for unstructured prices, failed responses, or missing permission', async () => {
  const base = { ok: true, url: search(exact.ean), queryType: 'isbn' };
  const textOnly = { ok: true, url: `${work}item/`, text: async () => `<p>ISBN ${exact.ean} $1.99</p>` };
  assert.deepEqual(await lookup(exact.ean, new Map([[search(exact.ean), textOnly]])), base);
  assert.deepEqual(await lookup(exact.ean, new Map([[search(exact.ean), { ok: false }]])), base);
  assert.deepEqual(await lookup(exact.ean, new Map(), false), { ...base, permissionDenied: true });
});
