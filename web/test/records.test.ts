import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decryptJson, deriveStoreKey, encryptJson } from '../src/lib/crypto.ts';
import {
  acceptsPlaintextWith,
  decryptHistory,
  decryptPin,
  PlaintextRefusedError,
  type OpenOptions,
} from '../src/lib/records.ts';

const key = await deriveStoreKey('0123456789ABCDEFGHJKMNPQ');
const decrypt: OpenOptions['decrypt'] = (type, encrypted) => decryptJson(key, type, encrypted);
const options = (acceptsPlaintext: boolean): OpenOptions => ({ decrypt, acceptsPlaintext });

const RECORD = { id: 1, status: 'pending', created_at: '', updated_at: '' };
const CONTENTS = { customer_name: 'A & B', address: '東京都', lat: 35.6, lng: 139.7, note: null };
const PLAIN_PIN = { ...RECORD, ...CONTENTS, lat: '35.6', lng: '139.7', encrypted_data: null };

const ENTRY = { id: 2, order_id: 1, status: 'delivered', changed_at: '' };
const PLAIN_ENTRY = { ...ENTRY, note: '<b>x</b>', received_amount: 2000, encrypted_data: null };

describe('acceptsPlaintextWith', () => {
  it('is false once a plugin says that only encrypted data is accepted', () => {
    const cases: [{ encryptedOnly?: unknown }[], boolean][] = [
      [[], true],
      [[{}, { encryptedOnly: false }], true],
      [[{}, { encryptedOnly: true }], false],
      [[{ encryptedOnly: 1 }], false],
    ];
    for (const [plugins, expected] of cases) assert.equal(acceptsPlaintextWith(plugins), expected);
  });
});

describe('decryptPin', () => {
  it('decrypts an encrypted pin, with only its record from outside, whether plaintext is accepted or not', async () => {
    const encrypted_data = await encryptJson(key, 'order', { ...CONTENTS, id: 99 });
    const stored = { ...RECORD, note: 'outside', amount: 1, encrypted_data };
    for (const accepts of [true, false]) {
      assert.deepEqual(await decryptPin(stored, options(accepts)), {
        ...CONTENTS,
        ...RECORD,
        encrypted_data,
      });
    }
  });

  it('gives a plaintext pin with numbers for its coordinates, if plaintext is accepted', async () => {
    const pin = await decryptPin(PLAIN_PIN as never, options(true));
    assert.deepEqual(pin, { ...PLAIN_PIN, lat: 35.6, lng: 139.7 });
  });

  it('rejects a plaintext pin, if plaintext is not accepted', async () => {
    await assert.rejects(decryptPin(PLAIN_PIN as never, options(false)), PlaintextRefusedError);
  });
});

describe('decryptHistory', () => {
  it('decrypts an encrypted entry, with only its record from outside, whether plaintext is accepted or not', async () => {
    const encrypted_data = await encryptJson(key, 'history', { note: 'A & B', id: 99 });
    const entry = { ...ENTRY, note: 'outside', received_amount: 5, encrypted_data };
    for (const accepts of [true, false]) {
      assert.deepEqual(await decryptHistory(entry, options(accepts)), { note: 'A & B', ...ENTRY });
    }
  });

  it('gives an entry without encrypted contents as it is, if plaintext is accepted', async () => {
    assert.deepEqual(await decryptHistory(PLAIN_ENTRY, options(true)), PLAIN_ENTRY);
  });

  it('keeps only the status of an entry without encrypted contents, if plaintext is not accepted', async () => {
    assert.deepEqual(await decryptHistory(PLAIN_ENTRY, options(false)), ENTRY);
  });
});
