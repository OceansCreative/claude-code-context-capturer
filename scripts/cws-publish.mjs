#!/usr/bin/env node
/**
 * Upload a zip to the Chrome Web Store and submit it for review, via the
 * Chrome Web Store API v2 authenticated as a Google service account.
 *
 * Used by .github/workflows/release.yml (after a GitHub Release is created)
 * and .github/workflows/cws-publish.yml (manual re-run for an existing tag).
 *
 * Environment:
 *   CWS_SERVICE_ACCOUNT_JSON  Service-account key JSON (the whole file). If
 *                             unset, the script exits 0 with a notice — so
 *                             releases keep working before setup is done.
 *   CWS_PUBLISHER_ID          Publisher ID from the developer dashboard.
 *   CWS_EXTENSION_ID          Item ID (defaults to this extension's).
 *   CWS_PUBLISH_TYPE          DEFAULT_PUBLISH (publish as soon as review
 *                             passes, the default) or STAGED_PUBLISH (wait for
 *                             a manual "Publish" click after review).
 *   CWS_DRY_RUN               "true" → get a token and check the item status
 *                             only; no upload, no submission.
 *   GITHUB_STEP_SUMMARY       Optional; a short report is appended to it.
 *
 * Usage: node scripts/cws-publish.mjs <path/to/extension.zip>
 *
 * Endpoints (v2): token via the OAuth JWT-bearer grant with scope
 * https://www.googleapis.com/auth/chromewebstore;
 *   POST https://chromewebstore.googleapis.com/upload/v2/publishers/{pub}/items/{ext}:upload
 *   GET  https://chromewebstore.googleapis.com/v2/publishers/{pub}/items/{ext}:fetchStatus
 *   POST https://chromewebstore.googleapis.com/v2/publishers/{pub}/items/{ext}:publish
 */
import { createSign } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const DEFAULT_EXTENSION_ID = 'bnhoinbchkcamklfcpnjplljjodiikfo';
export const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
const API = 'https://chromewebstore.googleapis.com';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';

const b64url = (buf) =>
  Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** Build the signed RS256 JWT assertion for the OAuth JWT-bearer grant. */
export function buildJwtAssertion(sa, nowSec = Math.floor(Date.now() / 1000)) {
  if (!sa?.client_email || !sa?.private_key) {
    throw new Error('Service-account JSON must contain client_email and private_key.');
  }
  const header = { alg: 'RS256', typ: 'JWT' };
  const claims = {
    iss: sa.client_email,
    scope: SCOPE,
    aud: sa.token_uri || DEFAULT_TOKEN_URI,
    iat: nowSec,
    exp: nowSec + 3600,
  };
  const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  return `${unsigned}.${b64url(signer.sign(sa.private_key))}`;
}

/**
 * Find an upload-state value anywhere in an API response (the field is
 * `uploadState` on the upload response; status responses nest it). Returns
 * the first string found, upper-cased, or null.
 */
export function findUploadState(obj) {
  if (!obj || typeof obj !== 'object') return null;
  for (const [k, v] of Object.entries(obj)) {
    if (/uploadstate$/i.test(k) && typeof v === 'string') return v.toUpperCase();
  }
  for (const v of Object.values(obj)) {
    const nested = findUploadState(v);
    if (nested) return nested;
  }
  return null;
}

/** Classify an upload state into done / pending / failed. */
export function classifyUploadState(state) {
  if (!state) return 'unknown';
  if (/SUCCE/.test(state)) return 'done';
  if (/PROGRESS|PENDING/.test(state)) return 'pending';
  if (/FAIL|ERROR/.test(state)) return 'failed';
  return 'unknown';
}

async function call(method, url, token, body, contentType) {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(contentType ? { 'Content-Type': contentType } : {}),
    },
    body,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const msg = json?.error?.message || text || res.statusText;
    throw new Error(`${method} ${url} → HTTP ${res.status}: ${msg}`);
  }
  return json;
}

async function getToken(sa) {
  const res = await fetch(sa.token_uri || DEFAULT_TOKEN_URI, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: buildJwtAssertion(sa),
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw new Error(
      `Token request failed (HTTP ${res.status}): ${json.error_description || json.error || 'no access_token'}`
    );
  }
  return json.access_token;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function summary(lines) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${lines.join('\n')}\n`);
}

async function main() {
  const raw = process.env.CWS_SERVICE_ACCOUNT_JSON;
  if (!raw) {
    const msg =
      'CWS_SERVICE_ACCOUNT_JSON is not set — skipping Chrome Web Store submission. See docs/WEB_STORE_UPDATE.md ("Automatic submission").';
    console.log(`::notice::${msg}`);
    summary(['## Chrome Web Store', '', `⏭️ ${msg}`]);
    return;
  }
  const publisherId = process.env.CWS_PUBLISHER_ID;
  if (!publisherId) throw new Error('CWS_PUBLISHER_ID is not set.');
  const extId = process.env.CWS_EXTENSION_ID || DEFAULT_EXTENSION_ID;
  const publishType = process.env.CWS_PUBLISH_TYPE || 'DEFAULT_PUBLISH';
  if (!['DEFAULT_PUBLISH', 'STAGED_PUBLISH'].includes(publishType)) {
    throw new Error(`CWS_PUBLISH_TYPE must be DEFAULT_PUBLISH or STAGED_PUBLISH, got ${publishType}`);
  }
  const dryRun = process.env.CWS_DRY_RUN === 'true';
  const zipPath = process.argv[2];
  if (!dryRun && !zipPath) throw new Error('Usage: cws-publish.mjs <zip>');

  const sa = JSON.parse(raw);
  const token = await getToken(sa);
  console.log(`::add-mask::${token}`);
  const item = `${publisherId}/items/${extId}`;

  if (dryRun) {
    const status = await call('GET', `${API}/v2/publishers/${item}:fetchStatus`, token);
    console.log('Status:', JSON.stringify(status, null, 2));
    summary(['## Chrome Web Store (dry run)', '', '```json', JSON.stringify(status, null, 2), '```']);
    return;
  }

  console.log(`Uploading ${zipPath} to ${extId}…`);
  const upload = await call(
    'POST',
    `${API}/upload/v2/publishers/${item}:upload`,
    token,
    readFileSync(zipPath),
    'application/zip'
  );
  console.log('Upload response:', JSON.stringify(upload, null, 2));

  let state = findUploadState(upload);
  let verdict = classifyUploadState(state);
  // Large packages can be processed asynchronously — poll the status for up to ~3 min.
  for (let i = 0; verdict === 'pending' && i < 18; i++) {
    await sleep(10_000);
    const status = await call('GET', `${API}/v2/publishers/${item}:fetchStatus`, token);
    state = findUploadState(status) ?? state;
    verdict = classifyUploadState(state);
    console.log(`Upload state: ${state}`);
  }
  if (verdict === 'failed' || verdict === 'pending') {
    throw new Error(`Upload did not succeed (state: ${state}). Response: ${JSON.stringify(upload)}`);
  }
  if (verdict === 'unknown') {
    console.log(`::warning::Unrecognised upload state "${state}" — continuing to submit.`);
  }

  console.log(`Submitting for review (${publishType})…`);
  const publish = await call('POST', `${API}/v2/publishers/${item}:publish`, token, JSON.stringify({ publishType }), 'application/json');
  console.log('Publish response:', JSON.stringify(publish, null, 2));

  summary([
    '## Chrome Web Store',
    '',
    `✅ Uploaded \`${zipPath}\` and submitted [${extId}](https://chromewebstore.google.com/detail/${extId}) for review (\`${publishType}\`).`,
    '',
    'Store listing text, screenshots and promo tiles are not changed by this step — edit them in the developer dashboard if needed.',
    '',
    '<details><summary>API responses</summary>',
    '',
    '```json',
    JSON.stringify({ upload, publish }, null, 2),
    '```',
    '</details>',
  ]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    console.error(`::error::${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
