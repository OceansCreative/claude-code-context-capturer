import { describe, expect, it } from 'vitest';
import { classifyOperation, describeFailure, parseOperationId } from '../scripts/edge-publish.mjs';

describe('parseOperationId', () => {
  it('accepts a bare id, a path or a full URL', () => {
    expect(parseOperationId('abc-123')).toBe('abc-123');
    expect(parseOperationId('/v1/products/p/submissions/operations/abc-123')).toBe('abc-123');
    expect(parseOperationId('https://api.example/x/operations/abc-123/?a=1')).toBe('abc-123');
  });

  it('returns null when the header is missing', () => {
    expect(parseOperationId(null)).toBeNull();
    expect(parseOperationId('  ')).toBeNull();
  });
});

describe('classifyOperation', () => {
  it('maps the documented statuses', () => {
    expect(classifyOperation({ status: 'Succeeded' })).toBe('done');
    expect(classifyOperation({ status: 'InProgress' })).toBe('pending');
    expect(classifyOperation({ status: 'Failed' })).toBe('failed');
    expect(classifyOperation({ status: 'Weird' })).toBe('unknown');
  });
});

describe('describeFailure', () => {
  it('joins the error code, message and listed errors', () => {
    expect(
      describeFailure({
        status: 'Failed',
        errorCode: 'ModuleStateUnPublishable',
        message: 'Invalid modules.',
        errors: [{ message: 'Invalid module : Listing' }, 'second'],
      })
    ).toBe('ModuleStateUnPublishable | Invalid modules. | Invalid module : Listing | second');
  });
});

describe('describeFailure fallback', () => {
  it('returns an empty string for an empty body, so the caller can fall back', () => {
    expect(describeFailure({})).toBe('');
  });
});
