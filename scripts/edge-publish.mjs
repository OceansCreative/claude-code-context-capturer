#!/usr/bin/env node
/**
 * Upload a zip to Microsoft Edge Add-ons and publish it, via the Edge Add-ons
 * REST API v1.1 (API key authentication).
 *
 * The API only updates an extension that already exists: the first
 * submission is made by hand in Partner Center (see docs/EDGE_SUBMISSION.md).
 *
 * Used by .github/workflows/release.yml (after a GitHub Release is created)
 * and .github/workflows/edge-publish.yml (manual re-run for an existing tag).
 *
 * Environment:
 *   EDGE_PRODUCT_ID   Product ID from Partner Center ("Extension identity").
 *                     If unset, the script exits 0 with a notice, so releases
 *                     keep working before the Edge listing exists.
 *   EDGE_CLIENT_ID    Client ID from Partner Center → Publish API.
 *   EDGE_API_KEY      API key from the same page. Keys expire; renew there.
 *   EDGE_NOTES        Optional notes for certification.
 *   GITHUB_STEP_SUMMARY  Optional; a short report is appended to it.
 *
 * Usage: node scripts/edge-publish.mjs <path/to/extension.zip>
 *
 * Endpoints (v1.1), root https://api.addons.microsoftedge.microsoft.com,
 * headers "Authorization: ApiKey <key>" and "X-ClientID: <client id>":
 *   POST /v1/products/{id}/submissions/draft/package          (zip body) → 202, Location: {operationID}
 *   GET  /v1/products/{id}/submissions/draft/package/operations/{op}
 *   POST /v1/products/{id}/submissions                        ({"notes": …}) → 202, Location: {operationID}
 *   GET  /v1/products/{id}/submissions/operations/{op}
 * Operation status responses: {"status": "InProgress" | "Succeeded" | "Failed",
 * "message", "errorCode", "errors"}.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const API = 'https://api.addons.microsoftedge.microsoft.com';

/**
 * The operation ID from a 202 response's Location header. The docs show the
 * bare ID; accept a full URL or path too and take its last segment.
 */
export function parseOperationId(location) {
  const value = (location ?? '').trim();
  if (!value) return null;
  const last = value.split('?')[0].replace(/\/+$/, '').split('/').pop();
  return last || null;
}

/** Classify an operation status response into done / pending / failed. */
export function classifyOperation(body) {
  const status = String(body?.status ?? '').toLowerCase();
  if (status === 'succeeded') return 'done';
  if (status === 'inprogress' || status === '') return 'pending';
  if (status === 'failed') return 'failed';
  return 'unknown';
}

/** A readable one-line description of a failed operation. */
export function describeFailure(body) {
  const parts = [body?.errorCode, body?.message].filter(Boolean);
  const errors = Array.isArray(body?.errors)
    ? body.errors.map((e) => (typeof e === 'string' ? e : e?.message ?? JSON.stringify(e)))
    : [];
  return [...parts, ...errors].join(' | ');
}

function headers(clientId, apiKey, extra = {}) {
  return { Authorization: `ApiKey ${apiKey}`, 'X-ClientID': clientId, ...extra };
}

async function request(method, url, hdrs, body) {
  const res = await fetch(url, { method, headers: hdrs, body });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const detail = describeFailure(json) || (json.raw ? String(json.raw).slice(0, 500) : '') || res.statusText;
    throw new Error(`${method} ${url} → HTTP ${res.status}: ${detail}`);
  }
  return { res, json };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Poll an operation until it finishes (about 15 minutes at most). */
async function waitFor(url, hdrs, label) {
  for (let i = 0; i < 90; i++) {
    const { json } = await request('GET', url, hdrs);
    const verdict = classifyOperation(json);
    console.log(`${label}: ${json.status ?? '(no status)'}`);
    if (verdict === 'done') return json;
    if (verdict === 'failed') throw new Error(`${label} failed: ${describeFailure(json)}`);
    if (verdict === 'unknown') throw new Error(`${label}: unrecognised status ${JSON.stringify(json)}`);
    await sleep(10_000);
  }
  throw new Error(
    `${label} was still in progress after 15 minutes. It may still finish; check the submission in Partner Center before re-running.`
  );
}

function summary(lines) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${lines.join('\n')}\n`);
}

async function main() {
  const productId = process.env.EDGE_PRODUCT_ID;
  if (!productId) {
    const msg =
      'EDGE_PRODUCT_ID is not set, so the Edge Add-ons submission was skipped. See docs/EDGE_SUBMISSION.md.';
    console.log(`::notice::${msg}`);
    summary(['## Microsoft Edge Add-ons', '', msg]);
    return;
  }
  const clientId = process.env.EDGE_CLIENT_ID;
  const apiKey = process.env.EDGE_API_KEY;
  if (!clientId || !apiKey) throw new Error('EDGE_CLIENT_ID and EDGE_API_KEY must be set.');
  const zipPath = process.argv[2];
  if (!zipPath) throw new Error('Usage: edge-publish.mjs <zip>');
  const product = `${API}/v1/products/${encodeURIComponent(productId)}`;

  console.log(`Uploading ${zipPath} to Edge product ${productId}…`);
  const upload = await request(
    'POST',
    `${product}/submissions/draft/package`,
    headers(clientId, apiKey, { 'Content-Type': 'application/zip' }),
    readFileSync(zipPath)
  );
  const uploadOp = parseOperationId(upload.res.headers.get('location'));
  if (!uploadOp) throw new Error('Upload accepted but no operation ID was returned.');
  const uploaded = await waitFor(
    `${product}/submissions/draft/package/operations/${uploadOp}`,
    headers(clientId, apiKey),
    'Upload'
  );

  console.log('Publishing the submission…');
  const notes =
    process.env.EDGE_NOTES ||
    'Update with the same package as the Chrome Web Store release. Source: https://github.com/OceansCreative/claude-code-context-capturer';
  const publish = await request(
    'POST',
    `${product}/submissions`,
    headers(clientId, apiKey, { 'Content-Type': 'application/json' }),
    JSON.stringify({ notes })
  );
  const publishOp = parseOperationId(publish.res.headers.get('location'));
  if (!publishOp) throw new Error('Publish accepted but no operation ID was returned.');
  const published = await waitFor(
    `${product}/submissions/operations/${publishOp}`,
    headers(clientId, apiKey),
    'Publish'
  );

  summary([
    '## Microsoft Edge Add-ons',
    '',
    `Uploaded \`${zipPath}\` and submitted it for certification.`,
    '',
    '```json',
    JSON.stringify({ upload: uploaded, publish: published }, null, 2),
    '```',
  ]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    console.error(`::error::${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
