/**
 * Encryption with the store key.
 *
 * The store key code is a random 120-bit secret shared by the members of a store.
 * It is generated, not chosen, because the server knows the key ID and the ciphertext:
 * a password that people can remember could be guessed from them offline.
 *
 * AES-GCM breaks when an IV is reused with the same key, so every call to encryptJson
 * draws its own IV, and a record is encrypted as a whole instead of field by field.
 */

const CODE_BYTES = 15;
const IV_BYTES = 12;
const VERSION = 'v1';

/** Crockford Base32: no I, L, O, U */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** What a ciphertext contains. Decrypting it as something else fails */
type RecordType = 'order' | 'history' | 'route';

export interface StoreKey {
  /** Identifies the key; safe to show to the server */
  id: string;
  /** Not extractable, so scripts can use but not copy it */
  key: CryptoKey;
}

function toBase64(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), char => char.charCodeAt(0));
}

/**
 * Generate a new store key code: 24 characters in groups of 4
 */
export function generateCode(): string {
  // 256 is a multiple of 32, so the remainder is uniform
  const bytes = crypto.getRandomValues(new Uint8Array((CODE_BYTES * 8) / 5));
  const chars = Array.from(bytes, byte => ALPHABET[byte % ALPHABET.length]).join('');
  return chars.replace(/.{4}(?=.)/g, '$&-');
}

/**
 * Bring a typed code into canonical form: 24 characters without separators
 * @returns null if it cannot be a store key code
 */
export function normalizeCode(input: string): string | null {
  const code = input
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  const isValid =
    code.length === (CODE_BYTES * 8) / 5 && [...code].every(c => ALPHABET.includes(c));
  return isValid ? code : null;
}

/**
 * Derive the encryption key and its ID from a canonical code.
 * HKDF is enough here, because the code already has full entropy.
 */
export async function deriveStoreKey(code: string): Promise<StoreKey> {
  const encoder = new TextEncoder();
  const secret = await crypto.subtle.importKey('raw', encoder.encode(code), 'HKDF', false, [
    'deriveKey',
    'deriveBits',
  ]);
  const hkdf = (info: string): HkdfParams => ({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: new Uint8Array(),
    info: encoder.encode(`pins/${VERSION}/${info}`),
  });

  const key = await crypto.subtle.deriveKey(
    hkdf('encryption'),
    secret,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const id = await crypto.subtle.deriveBits(hkdf('key-id'), secret, 128);
  return { id: toBase64(new Uint8Array(id)), key };
}

function gcm(iv: Uint8Array<ArrayBuffer>, type: RecordType): AesGcmParams {
  const additionalData = new TextEncoder().encode(`pins/${VERSION}/${type}`);
  return { name: 'AES-GCM', iv, additionalData };
}

/**
 * Encrypt a value as "v1." + Base64(IV + ciphertext)
 */
export async function encryptJson(
  { key }: StoreKey,
  type: RecordType,
  value: unknown
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt(gcm(iv, type), key, plaintext);
  return `${VERSION}.${toBase64(new Uint8Array([...iv, ...new Uint8Array(ciphertext)]))}`;
}

/**
 * Decrypt a value from encryptJson. Rejects if the key is wrong or the data was changed.
 */
export async function decryptJson<T>(
  { key }: StoreKey,
  type: RecordType,
  encrypted: string
): Promise<T> {
  const [version, data] = encrypted.split('.');
  if (version !== VERSION) {
    throw new Error(`Unknown encryption version: ${version}`);
  }
  const bytes = fromBase64(data);
  const plaintext = await crypto.subtle.decrypt(
    gcm(bytes.slice(0, IV_BYTES), type),
    key,
    bytes.slice(IV_BYTES)
  );
  return JSON.parse(new TextDecoder().decode(plaintext)) as T;
}
