import { describe, expect, it } from 'vitest';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { buildJwtAssertion, classifyUploadState, findUploadState, SCOPE } from '../scripts/cws-publish.mjs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const sa = {
  client_email: 'cws@proj.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};
const decode = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

describe('buildJwtAssertion', () => {
  it('builds a verifiable RS256 JWT with the Chrome Web Store scope', () => {
    const jwt = buildJwtAssertion(sa, 1_000);
    const [h, c, sig] = jwt.split('.');
    expect(decode(h)).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(decode(c)).toEqual({
      iss: sa.client_email,
      scope: SCOPE,
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1_000,
      exp: 4_600,
    });
    const v = createVerify('RSA-SHA256');
    v.update(`${h}.${c}`);
    expect(v.verify(publicKey, Buffer.from(sig, 'base64url'))).toBe(true);
  });
  it('uses the key file token_uri when present', () => {
    const jwt = buildJwtAssertion({ ...sa, token_uri: 'https://example.test/token' }, 1);
    expect(decode(jwt.split('.')[1]).aud).toBe('https://example.test/token');
  });
  it('rejects incomplete keys', () => {
    expect(() => buildJwtAssertion({ client_email: 'x' })).toThrow(/private_key/);
  });
});

describe('upload state helpers', () => {
  it('finds uploadState at top level or nested', () => {
    expect(findUploadState({ uploadState: 'succeeded' })).toBe('SUCCEEDED');
    expect(findUploadState({ item: { lastAsyncUploadState: 'IN_PROGRESS' } })).toBe('IN_PROGRESS');
    expect(findUploadState({ nothing: 1 })).toBeNull();
  });
  it('classifies states', () => {
    expect(classifyUploadState('SUCCEEDED')).toBe('done');
    expect(classifyUploadState('SUCCESS')).toBe('done');
    expect(classifyUploadState('IN_PROGRESS')).toBe('pending');
    expect(classifyUploadState('FAILED')).toBe('failed');
    expect(classifyUploadState(null)).toBe('unknown');
  });
});
