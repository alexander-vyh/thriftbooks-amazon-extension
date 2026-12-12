import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { submitFirefox } from '../scripts/submit-firefox.mjs';

const ROOT = 'https://addons.mozilla.org/api/v5/';
const ADDON = `${ROOT}addons/addon/3156378/`;
const UPLOAD = `${ROOT}addons/upload/`;
const UUID = '123e4567e89b12d3a456426614174000';
const POLL = `${UPLOAD}${UUID}/?full_check=true&addon=3156378`;
const GECKO_ID = '@thriftbooks-amazon-extension.alexander-vyh';
const env = { AMO_JWT_ISSUER: 'test-issuer', AMO_JWT_SECRET: 'test-secret' };

async function makeZip(t, version, id = GECKO_ID) {
  const dir = await mkdtemp(join(tmpdir(), 'firefox-submit-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'manifest.json'), JSON.stringify({
    version,
    browser_specific_settings: { gecko: { id } },
  }));
  const zip = join(dir, 'add-on.zip');
  execFileSync('zip', ['-q', '-X', zip, 'manifest.json'], { cwd: dir });
  return zip;
}

function listing(current, latest = current) {
  return {
    id: 3156378,
    guid: GECKO_ID,
    current_version: { version: current },
    latest_listed_version: { version: latest },
  };
}

function mockAmo(...responses) {
  const requests = [];
  const logs = [];
  return {
    requests,
    logs,
    async run(zip, credentials = env) {
      await submitFirefox(zip, {
        env: credentials,
        log: text => logs.push(text),
        wait: async () => {},
        fetch: async (url, options) => {
          const response = responses[requests.length];
          requests.push({ url, ...options });
          if (response instanceof Error) throw response;
          if (!response) throw new Error('Unexpected AMO request');
          return Response.json(response.body ?? response, { status: response.status ?? 200 });
        },
      });
    },
  };
}

function assertRequests(amo, expected) {
  assert.deepEqual(amo.requests.map(({ method, url }) => [method, url]), expected);
}

const preflight = ['GET', ADDON];
const upload = ['POST', UPLOAD];
const poll = ['GET', POLL];
const create = ['POST', `${ADDON}versions/`];
const uploaded = { status: 201, body: { uuid: UUID } };

test('skips public, pending and stale versions without writing to AMO', async t => {
  const cases = [
    ['public with omitted zero component', '0.2.5.0', '0.2.5', '0.2.6', /already public/],
    ['pending', '0.2.6', '0.2.5', '0.2.6', /already submitted.*under review/],
    ['below pending', '0.2.9', '0.2.5', '0.2.10', /older than AMO version 0\.2\.10/],
    ['below public despite a lower latest submission', '0.2.9', '0.2.10', '0.2.8', /older than AMO version 0\.2\.10/],
  ];
  for (const [name, local, current, latest, message] of cases) {
    await t.test(name, async subtest => {
      const zip = await makeZip(subtest, local);
      const amo = mockAmo(listing(current, latest));
      await amo.run(zip);
      assertRequests(amo, [preflight]);
      assert.match(amo.logs.join('\n'), message);
    });
  }
});

test('uploads the original ZIP, waits for full validation and creates a desktop listed version', async t => {
  const zip = await makeZip(t, '0.2.10');
  const amo = mockAmo(
    listing('0.2.9'),
    { status: 201, body: { uuid: UUID, processed: true, valid: true } },
    { processed: false, valid: false },
    { processed: true, valid: true, version: '0.2.10' },
    { status: 201, body: { id: 1, version: '0.2.10' } },
  );
  await amo.run(zip);
  assertRequests(amo, [preflight, upload, poll, poll, create]);

  const form = amo.requests[1].body;
  assert.deepEqual([...form.keys()].sort(), ['channel', 'upload']);
  assert.equal(form.get('channel'), 'listed');
  const file = form.get('upload');
  assert.equal(file.name, basename(zip));
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), await readFile(zip));
  assert.equal(amo.requests[1].headers['Content-Type'], undefined);
  assert.equal(amo.requests[4].headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(amo.requests[4].body), { upload: UUID, compatibility: ['firefox'] });
  assert.match(amo.logs.join('\n'), /Submitted Firefox 0\.2\.10 to AMO; Mozilla review may be pending/);

  const nonces = new Set();
  for (const { headers, redirect, signal } of amo.requests) {
    assert.equal(redirect, 'error');
    assert.ok(signal instanceof AbortSignal);
    assert.match(headers.Authorization, /^JWT /);
    const [header, claims, signature] = headers.Authorization.slice(4).split('.');
    const decode = field => JSON.parse(Buffer.from(field, 'base64url').toString());
    assert.equal(decode(header).alg, 'HS256');
    assert.equal(signature, createHmac('sha256', env.AMO_JWT_SECRET).update(`${header}.${claims}`).digest('base64url'));
    const { iss, jti, iat, exp } = decode(claims);
    assert.equal(iss, env.AMO_JWT_ISSUER);
    assert.ok(Number.isInteger(iat) && Number.isInteger(exp) && exp > iat && exp - iat <= 300);
    assert.ok(jti && !nonces.has(jti));
    nonces.add(jti);
  }
});

test('reports validation messages and does not create an invalid version', async t => {
  const zip = await makeZip(t, '2');
  const amo = mockAmo(listing('1'), uploaded, {
    processed: true,
    valid: false,
    validation: { messages: [{ message: 'Unsupported permission' }, { message: 'Fix manifest metadata' }] },
  });
  await assert.rejects(amo.run(zip), /validation failed: Unsupported permission; Fix manifest metadata/);
  assertRequests(amo, [preflight, upload, poll]);
  assert.deepEqual(amo.logs, []);
});

test('requires the validator to report the exact manifest version', async t => {
  const zip = await makeZip(t, '2.0');
  const amo = mockAmo(listing('1'), uploaded, { processed: true, valid: true, version: '2.0.0' });
  await assert.rejects(amo.run(zip), /validated a different version/);
  assertRequests(amo, [preflight, upload, poll]);
});

test('bounds polling when validation stays pending', async t => {
  const zip = await makeZip(t, '2');
  const amo = mockAmo(listing('1'), uploaded, ...Array(100).fill({ processed: false, valid: false }));
  await assert.rejects(amo.run(zip), /validation timed out/);
  assert.ok(amo.requests.slice(2).length > 1);
  assertRequests(amo, [preflight, upload, ...Array(amo.requests.length - 2).fill(poll)]);
});

test('fails closed before uploading when credentials or listing details are invalid', async t => {
  const zip = await makeZip(t, '2');
  for (const name of Object.keys(env)) {
    const amo = mockAmo();
    await assert.rejects(amo.run(zip, { ...env, [name]: '' }), /Set both AMO_JWT_ISSUER and AMO_JWT_SECRET/);
    assertRequests(amo, []);
  }
  const cases = [
    [{ status: 401, body: { detail: env.AMO_JWT_SECRET } }, /HTTP 401/],
    [{ status: 503, body: { detail: 'Unavailable' } }, /HTTP 503/],
    [new Error(env.AMO_JWT_SECRET), /request failed/],
    [{ guid: GECKO_ID, current_version: { version: '1' } }, /developer-only latest_listed_version/],
    [{ ...listing('1'), latest_listed_version: null }, /latest listed version.*numeric components/],
    [listing('1.invalid', '1'), /current public version.*numeric components/],
    [{ ...listing('1'), guid: 'different-addon@example.com' }, /listing 3156378 does not match Gecko ID/],
  ];
  for (const [response, message] of cases) {
    const amo = mockAmo(response);
    await assert.rejects(amo.run(zip), error => {
      assert.match(error.message, message);
      assert.ok(!error.message.includes(env.AMO_JWT_SECRET));
      return true;
    });
    assertRequests(amo, [preflight]);
    assert.deepEqual(amo.logs, []);
  }
});

test('does not report submission when AMO rejects version creation', async t => {
  const zip = await makeZip(t, '2');
  const amo = mockAmo(
    listing('1'),
    uploaded,
    { processed: true, valid: true, version: '2' },
    { status: 400, body: { detail: 'Version could not be created' } },
  );
  await assert.rejects(amo.run(zip), /POST .*versions\/ failed: HTTP 400/);
  assertRequests(amo, [preflight, upload, poll, create]);
  assert.deepEqual(amo.logs, []);
});

test('rejects a ZIP for a different Gecko add-on without contacting AMO', async t => {
  const zip = await makeZip(t, '2', 'different-addon@example.com');
  const amo = mockAmo();
  await assert.rejects(amo.run(zip), /manifest must have Gecko ID/);
  assertRequests(amo, []);
});

test('CLI exits nonzero and explains missing credentials', () => {
  const result = spawnSync(process.execPath, ['scripts/submit-firefox.mjs', 'unused.zip'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, AMO_JWT_ISSUER: '', AMO_JWT_SECRET: '' },
    encoding: 'utf8',
  });
  assert.equal(result.status, 1, result.error?.message);
  assert.match(result.stderr, /Firefox submission failed: Set both AMO_JWT_ISSUER and AMO_JWT_SECRET/);
});
