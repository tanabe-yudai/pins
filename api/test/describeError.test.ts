import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { errors } from 'openid-client';
import { describeError } from '../src/utils/describeError';

describe('describeError', () => {
  it('keeps the kind of error but not the values that the library puts in it', () => {
    const oauthError = new errors.OPError({
      error: 'invalid_grant',
      error_description: 'Invalid authorization code: SECRET',
    });
    assert.equal(describeError(oauthError), 'OPError: invalid_grant');

    const mismatch = new errors.RPError({
      printf: ['nonce mismatch, expected %s, got: %s', 'SECRET', 'SECRET2'],
      jwt: 'SECRET.JWT',
    });
    assert.equal(describeError(mismatch), 'RPError: nonce mismatch');

    const refused = Object.assign(new Error('connect failed'), { code: 'ECONNREFUSED' });
    assert.equal(describeError(refused), 'Error: connect failed [ECONNREFUSED]');
    assert.equal(describeError({ password: 'SECRET' }), 'object');
  });
});
