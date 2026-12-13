import { describe, expect, it } from 'vitest';
import {
  requestHeaders,
  validators,
} from '../../../../../src/runtime/environment/clients/manifest/validators';

const resolve = validators({ schema0: { type: 'string', minLength: 1 } });
const auth = { name: 'Authorization', required: true, schema: 'schema0' };
const optional = { name: 'X-Trace', required: false, schema: 'schema0' };

describe('manifest header validation', () => {
  it('validates and normalizes required and optional headers without exposing values', async () => {
    const validate = requestHeaders([auth, optional], resolve)['~standard'].validate;
    expect(await validate({ authorization: 'Bearer synthetic' })).toEqual({
      value: { Authorization: 'Bearer synthetic' },
    });
    for (const input of [
      undefined,
      {},
      { Authorization: '' },
      { Authorization: 'secret\r\nInjected: yes' },
      { Authorization: 'x', authorization: 'y' },
      { Authorization: 'x', Other: 'x' },
    ]) {
      const result = await validate(input);
      expect(result.issues).toBeDefined();
      expect(JSON.stringify(result)).not.toContain('secret');
    }
    expect(await validate({ Authorization: 'x', 'X-Trace': undefined })).toEqual({
      value: { Authorization: 'x' },
    });
  });

  it('allows omitted optional headers and rejects duplicate or unsafe names', async () => {
    const validate = requestHeaders([optional], resolve)['~standard'].validate;
    expect(await validate(undefined)).toEqual({ value: undefined });
    expect(() => requestHeaders([auth, { ...auth, name: 'authorization' }], resolve)).toThrow();
    expect(() => requestHeaders([{ ...auth, name: 'Bad\r\nName' }], resolve)).toThrow();
  });
});
