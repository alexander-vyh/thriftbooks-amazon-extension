import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { basename, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const API_ROOT = 'https://addons.mozilla.org/api/v5/';
const ADDON_ID = 3156378;
const GECKO_ID = '@thriftbooks-amazon-extension.alexander-vyh';
const ADDON_PATH = `addons/addon/${ADDON_ID}/`;
const UPLOAD_PATH = 'addons/upload/';
const MAX_VALIDATION_POLLS = 60;

function versionParts(version, source) {
  if (typeof version !== 'string' || !/^\d+(?:\.\d+){0,3}$/.test(version)) {
    throw new Error(`${source} must be a version with one to four numeric components.`);
  }
  return version.split('.').map(BigInt);
}

function compareVersions(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const left = a[i] ?? 0n;
    const right = b[i] ?? 0n;
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

function makeJwt(issuer, secret) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const iat = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const claims = encode({ iss: issuer, jti: randomUUID(), iat, exp: iat + 60 });
  const signature = createHmac('sha256', secret).update(`${header}.${claims}`).digest('base64url');
  return `${header}.${claims}.${signature}`;
}

function readManifest(archive) {
  try {
    return JSON.parse(execFileSync('unzip', ['-p', archive, 'manifest.json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }));
  } catch {
    throw new Error('Could not read manifest.json from the Firefox ZIP. Check the archive and ensure unzip is installed.');
  }
}

function validationError(validation) {
  const messages = [];
  if (Array.isArray(validation?.messages)) {
    for (const entry of validation.messages) {
      if (typeof entry?.message === 'string') {
        messages.push(entry.message.replace(/[\r\n]+/g, ' '));
      }
    }
  }
  return new Error(`AMO upload validation failed: ${messages.join('; ') || 'no validation messages returned'}.`);
}

export async function submitFirefox(zip, {
  env = process.env,
  fetch: fetchImpl = globalThis.fetch,
  log = console.log,
  wait = delay,
} = {}) {
  const { AMO_JWT_ISSUER: issuer, AMO_JWT_SECRET: secret } = env;
  if (!issuer?.trim() || !secret?.trim()) {
    throw new Error('Set both AMO_JWT_ISSUER and AMO_JWT_SECRET.');
  }

  const archive = resolve(zip);
  const manifest = readManifest(archive);
  if (manifest?.browser_specific_settings?.gecko?.id !== GECKO_ID) {
    throw new Error(`Firefox ZIP manifest must have Gecko ID ${GECKO_ID}.`);
  }
  const version = manifest.version;
  const local = versionParts(version, 'Firefox ZIP manifest version');

  async function request(path, { method = 'GET', body, contentType } = {}) {
    const headers = {
      Accept: 'application/json',
      Authorization: `JWT ${makeJwt(issuer, secret)}`,
    };
    if (contentType) headers['Content-Type'] = contentType;
    const signal = AbortSignal.timeout(20_000);
    const label = `AMO ${method} /api/v5/${path}`;
    let response;
    try {
      response = await fetchImpl(`${API_ROOT}${path}`, { method, body, headers, signal, redirect: 'error' });
    } catch {
      throw new Error(`${label} ${signal.aborted ? 'timed out' : 'request failed'}.`);
    }
    if (!response.ok) throw new Error(`${label} failed: HTTP ${response.status}.`);
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error(`${label} ${signal.aborted ? 'timed out' : 'returned invalid JSON'}.`);
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error(`${label} did not return a JSON object.`);
    }
    return data;
  }

  const addon = await request(ADDON_PATH);
  if (addon.guid !== GECKO_ID) {
    throw new Error(`AMO listing ${ADDON_ID} does not match Gecko ID ${GECKO_ID}.`);
  }
  if (!Object.hasOwn(addon, 'latest_listed_version')) {
    throw new Error('AMO did not return the developer-only latest_listed_version field; check the credentials belong to an add-on author.');
  }
  const latestVersion = addon.latest_listed_version?.version;
  const currentVersion = addon.current_version?.version;
  const latest = versionParts(latestVersion, 'AMO latest listed version');
  const current = versionParts(currentVersion, 'AMO current public version');
  const vsCurrent = compareVersions(local, current);
  const vsLatest = compareVersions(local, latest);
  if (vsCurrent === 0) {
    log(`Skipping Firefox ${version}: already public on AMO.`);
    return;
  }
  if (vsLatest === 0) {
    log(`Skipping Firefox ${version}: already submitted to AMO (may be under review).`);
    return;
  }
  if (vsLatest < 0 || vsCurrent < 0) {
    const newer = compareVersions(latest, current) > 0 ? latestVersion : currentVersion;
    log(`Skipping Firefox ${version}: older than AMO version ${newer}.`);
    return;
  }

  const form = new FormData();
  form.set('upload', await openAsBlob(archive, { type: 'application/zip' }), basename(archive));
  form.set('channel', 'listed');
  const { uuid } = await request(UPLOAD_PATH, { method: 'POST', body: form });
  // AMO serializes the upload UUID as 32 undashed hexadecimal digits.
  if (typeof uuid !== 'string' || !/^[\da-f]{32}$/i.test(uuid)) {
    throw new Error('AMO did not return a valid upload UUID.');
  }

  for (let attempt = 0; attempt < MAX_VALIDATION_POLLS; attempt++) {
    if (attempt > 0) await wait(2_000);
    const status = await request(`${UPLOAD_PATH}${uuid}/?full_check=true&addon=${ADDON_ID}`);
    if (status.processed === false) continue;
    if (status.processed !== true || typeof status.valid !== 'boolean') {
      throw new Error('AMO returned an invalid upload validation status.');
    }
    if (!status.valid) throw validationError(status.validation);
    if (status.version !== version) {
      throw new Error(`AMO validated a different version than Firefox ZIP version ${version}.`);
    }
    await request(`${ADDON_PATH}versions/`, {
      method: 'POST',
      body: JSON.stringify({ upload: uuid, compatibility: ['firefox'] }),
      contentType: 'application/json',
    });
    log(`Submitted Firefox ${version} to AMO; Mozilla review may be pending.`);
    return;
  }
  throw new Error('AMO upload validation timed out before completing.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/submit-firefox.mjs <zip>');
    await submitFirefox(process.argv[2]);
  } catch (error) {
    console.error(`Firefox submission failed: ${error.message}`);
    process.exitCode = 1;
  }
}
