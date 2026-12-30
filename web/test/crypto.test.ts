import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decryptJson,
  deriveStoreKey,
  encryptJson,
  generateCode,
  normalizeCode,
} from '../src/lib/crypto.ts';

const CODE = '0123456789ABCDEFGHJKMNPQ';
const ORDER = { address: '東京都渋谷区神南1-1-1', lat: 35.6627, amount: null };

describe('store key code', () => {
  it('generates distinct codes that survive normalization', () => {
    const codes = Array.from({ length: 100 }, generateCode);
    assert.equal(new Set(codes).size, 100);
    for (const code of codes) {
      assert.match(code, /^([0-9A-Z]{4}-){5}[0-9A-Z]{4}$/);
      assert.equal(normalizeCode(code), code.replaceAll('-', ''));
    }
  });

  it('accepts what people type and rejects what cannot be a code', () => {
    assert.equal(normalizeCode(' o123-4567 89ab cdef-ghjk-mnpq '), CODE);
    assert.equal(normalizeCode('０１２３４５６７８９ＡＢＣＤＥＦＧＨＪＫＭＮＰＱ'), CODE);
    assert.equal(normalizeCode(CODE.slice(1)), null);
    assert.equal(normalizeCode(`U${CODE.slice(1)}`), null);
  });

  it('derives the same key ID on every device, and a key that cannot be exported', async () => {
    const first = await deriveStoreKey(CODE);
    assert.equal(first.id, (await deriveStoreKey(CODE)).id);
    assert.notEqual(first.id, (await deriveStoreKey(`1${CODE.slice(1)}`)).id);
    assert.equal(first.key.extractable, false);
  });
});

describe('encryption', () => {
  it('decrypts on another device with the same code', async () => {
    const encrypted = await encryptJson(await deriveStoreKey(CODE), 'order', ORDER);
    assert.deepEqual(await decryptJson(await deriveStoreKey(CODE), 'order', encrypted), ORDER);
  });

  it('never reuses an IV', async () => {
    const key = await deriveStoreKey(CODE);
    const all = await Promise.all(
      Array.from({ length: 200 }, () => encryptJson(key, 'order', ORDER))
    );
    const ivs = all.map(text =>
      Buffer.from(text.slice(3), 'base64').subarray(0, 12).toString('hex')
    );
    assert.equal(new Set(ivs).size, 200);
  });

  it('rejects another key, changed data and another record type', async () => {
    const key = await deriveStoreKey(CODE);
    const encrypted = await encryptJson(key, 'order', ORDER);
    const bytes = Buffer.from(encrypted.slice(3), 'base64');
    bytes[20] ^= 1;

    await assert.rejects(
      decryptJson(await deriveStoreKey(`1${CODE.slice(1)}`), 'order', encrypted)
    );
    await assert.rejects(decryptJson(key, 'order', `v1.${bytes.toString('base64')}`));
    await assert.rejects(decryptJson(key, 'history', encrypted));
  });
});
