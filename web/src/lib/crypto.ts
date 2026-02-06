/**
 * Web Crypto API based encryption utilities
 * Envelope encryption: AES-256-GCM TMK + PBKDF2-derived KEK
 */

// ========================================
// Constants
// ========================================

const AES_KEY_LENGTH = 256;
const AES_ALGORITHM = 'AES-GCM';
const IV_BYTES = 12;
const SALT_BYTES = 16;
const DEFAULT_PBKDF2_ITERATIONS = 600000;

// ========================================
// Helpers
// ========================================

export function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function generateIV(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(IV_BYTES));
}

export function generateSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(SALT_BYTES));
}

// ========================================
// Key Derivation (KEK from password)
// ========================================

/**
 * Derive a KEK (Key Encryption Key) from a password using PBKDF2
 */
export async function deriveKEK(
  password: string,
  salt: Uint8Array,
  iterations: number = DEFAULT_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: AES_ALGORITHM, length: AES_KEY_LENGTH },
    false,
    ['wrapKey', 'unwrapKey']
  );
}

// ========================================
// TMK Generation and Wrapping
// ========================================

/**
 * Generate a new TMK (Tenant Master Key)
 * extractable: true is required for wrapKey/unwrapKey operations
 */
export async function generateTMK(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: AES_ALGORITHM, length: AES_KEY_LENGTH },
    true, // must be extractable for wrapping
    ['encrypt', 'decrypt']
  );
}

/**
 * Wrap (encrypt) a TMK with a KEK
 */
export async function wrapTMK(
  tmk: CryptoKey,
  kek: CryptoKey,
  iv: Uint8Array
): Promise<ArrayBuffer> {
  return crypto.subtle.wrapKey('raw', tmk, kek, {
    name: AES_ALGORITHM,
    iv: iv as BufferSource,
  });
}

/**
 * Unwrap (decrypt) a TMK with a KEK
 * The unwrapped key is non-extractable for security
 */
export async function unwrapTMK(
  wrappedTmk: ArrayBuffer,
  kek: CryptoKey,
  iv: Uint8Array
): Promise<CryptoKey> {
  return crypto.subtle.unwrapKey(
    'raw',
    wrappedTmk,
    kek,
    { name: AES_ALGORITHM, iv: iv as BufferSource },
    { name: AES_ALGORITHM, length: AES_KEY_LENGTH },
    false, // non-extractable after unwrap
    ['encrypt', 'decrypt']
  );
}

// ========================================
// Data Encryption/Decryption
// ========================================

/**
 * Encrypt a plaintext string with TMK
 * Returns Base64-encoded ciphertext
 */
export async function encryptField(
  tmk: CryptoKey,
  plaintext: string,
  iv: Uint8Array
): Promise<string> {
  const encoder = new TextEncoder();
  const ciphertext = await crypto.subtle.encrypt(
    { name: AES_ALGORITHM, iv: iv as BufferSource },
    tmk,
    encoder.encode(plaintext)
  );
  return bufferToBase64(ciphertext);
}

/**
 * Decrypt a Base64-encoded ciphertext with TMK
 * Returns plaintext string
 */
export async function decryptField(
  tmk: CryptoKey,
  ciphertextBase64: string,
  iv: Uint8Array
): Promise<string> {
  const ciphertext = base64ToBuffer(ciphertextBase64);
  const plaintext = await crypto.subtle.decrypt(
    { name: AES_ALGORITHM, iv: iv as BufferSource },
    tmk,
    ciphertext
  );
  return new TextDecoder().decode(plaintext);
}

// ========================================
// Recovery Phrase
// ========================================

// BIP39-inspired Japanese wordlist (simplified 2048 words → 256 words for 12-word phrase = 96 bits entropy)
// Each word maps to 8 bits → 12 words = 96 bits of entropy
const WORDLIST = [
  'あおい',
  'あかい',
  'あかり',
  'あきら',
  'あさひ',
  'あした',
  'あそぶ',
  'あたり',
  'あなた',
  'あぶら',
  'あまい',
  'あめり',
  'あらし',
  'あるく',
  'いかり',
  'いきる',
  'いくつ',
  'いけん',
  'いさむ',
  'いしき',
  'いずみ',
  'いたい',
  'いちば',
  'いとこ',
  'いぬき',
  'いのち',
  'いはん',
  'いびき',
  'いもの',
  'いよく',
  'いるか',
  'うえき',
  'うかぶ',
  'うきわ',
  'うくれ',
  'うさぎ',
  'うしろ',
  'うそつ',
  'うちわ',
  'うなぎ',
  'うまれ',
  'うめぼ',
  'うらら',
  'うれし',
  'えがお',
  'えきべ',
  'えのき',
  'えほん',
  'おおき',
  'おかし',
  'おきな',
  'おくる',
  'おさけ',
  'おしろ',
  'おせち',
  'おてら',
  'おとな',
  'おはな',
  'おへそ',
  'おまけ',
  'おもち',
  'おやつ',
  'おりが',
  'かいが',
  'かえる',
  'かがみ',
  'かきね',
  'かくし',
  'かざり',
  'かしこ',
  'かたち',
  'かなめ',
  'かばん',
  'かまど',
  'かみな',
  'かもめ',
  'からし',
  'かわら',
  'きいろ',
  'きおく',
  'きかい',
  'きくら',
  'きさま',
  'きしべ',
  'きずな',
  'きたえ',
  'きつね',
  'きのこ',
  'きはん',
  'きぶん',
  'きほん',
  'きまる',
  'きもの',
  'きよい',
  'きらめ',
  'きわみ',
  'くうき',
  'くさり',
  'くじら',
  'くすり',
  'くだり',
  'くつわ',
  'くにが',
  'くびわ',
  'くまの',
  'くもり',
  'くらし',
  'くるま',
  'くれる',
  'くわし',
  'けいと',
  'けむり',
  'こいし',
  'こうば',
  'こがね',
  'こけし',
  'ここち',
  'こしか',
  'こたつ',
  'こども',
  'こぬか',
  'こはる',
  'こぶし',
  'こまち',
  'こむぎ',
  'こよみ',
  'こわす',
  'さいご',
  'さかな',
  'さくら',
  'さそり',
  'さとう',
  'さなか',
  'さばく',
  'さむい',
  'さよう',
  'さわる',
  'しあわ',
  'しおり',
  'しかく',
  'しくみ',
  'しずか',
  'しぜん',
  'したぎ',
  'しなの',
  'しばふ',
  'しぼる',
  'しまい',
  'しめす',
  'しもん',
  'しゃち',
  'しるし',
  'しろい',
  'すあし',
  'すがた',
  'すこし',
  'すずめ',
  'すてき',
  'すなお',
  'すばる',
  'すまい',
  'すもう',
  'するめ',
  'せいき',
  'せかい',
  'せなか',
  'そこく',
  'そなた',
  'そよぐ',
  'たいき',
  'たかい',
  'たくみ',
  'たすき',
  'たとえ',
  'たぬき',
  'たびじ',
  'たまご',
  'たより',
  'ちいき',
  'ちから',
  'ちしき',
  'ちそう',
  'ちのう',
  'ちまき',
  'つかむ',
  'つきみ',
  'つくし',
  'つけね',
  'つちの',
  'つなみ',
  'つばさ',
  'つみき',
  'つめた',
  'つよい',
  'てあみ',
  'てがみ',
  'てすり',
  'てのひ',
  'てぶく',
  'てまえ',
  'てらす',
  'とかげ',
  'とけい',
  'としよ',
  'となり',
  'とびら',
  'とまと',
  'ともだ',
  'なかま',
  'なぎさ',
  'なくす',
  'なだれ',
  'なつめ',
  'ななめ',
  'なみだ',
  'なわと',
  'にがい',
  'にくい',
  'にしき',
  'にちじ',
  'にほん',
  'にわか',
  'ぬくい',
  'ぬるい',
  'ねがい',
  'ねこま',
  'ねむり',
  'のこぎ',
  'のぞみ',
  'のはら',
  'のろし',
  'はいく',
  'はかせ',
  'はぐれ',
  'はしご',
  'はだか',
  'はなす',
  'はまべ',
  'はやし',
  'はるか',
  'ひかり',
  'ひざし',
  'ひつじ',
  'ひなた',
  'ひびき',
  'ひまわ',
  'ひよこ',
  'ひるま',
  'ふかい',
  'ふくろ',
  'ふしぎ',
  'ふたご',
  'ふなび',
  'ふぶき',
  'ふもと',
  'ふるさ',
];

/**
 * Generate a 12-word recovery phrase (96 bits of entropy)
 */
export function generateRecoveryPhrase(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const words = Array.from(bytes).map(b => WORDLIST[b]);
  return words.join(' ');
}

/**
 * Derive a KEK from a recovery phrase (deterministic)
 */
export async function deriveKEKFromRecoveryPhrase(
  phrase: string,
  salt: Uint8Array,
  iterations: number = DEFAULT_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  // Use the phrase directly as a password for PBKDF2
  return deriveKEK(phrase, salt, iterations);
}
