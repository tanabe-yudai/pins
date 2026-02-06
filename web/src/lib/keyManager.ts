/**
 * Key Manager - TMK lifecycle management
 * Handles encryption/decryption of order fields using envelope encryption
 */
import {
  deriveKEK,
  deriveKEKFromRecoveryPhrase,
  generateTMK,
  wrapTMK,
  unwrapTMK,
  encryptField,
  decryptField,
  generateIV,
  generateSalt,
  generateRecoveryPhrase,
  bufferToBase64,
  base64ToBuffer,
} from './crypto';
import { API_BASE_URL } from './config';
import { auth } from './auth';

// ========================================
// Types
// ========================================

export interface WrappedKeyData {
  wrapped_tmk: string; // Base64
  tmk_iv: string; // Base64
  kek_salt: string; // Base64
  kek_iterations: number;
  key_version: number;
}

export interface PlainOrder {
  customer_name?: string | null;
  address: string;
  lat: number;
  lng: number;
  amount?: number | null;
  eta?: string | null;
  duration?: number | null;
  note?: string | null;
  status?: string;
}

export interface EncryptedOrderPayload {
  customer_name_encrypted?: string | null;
  address_encrypted: string;
  lat_encrypted: string;
  lng_encrypted: string;
  amount_encrypted?: string | null;
  encryption_iv: string;
  encryption_key_version: number;
  eta?: string | null;
  duration?: number | null;
  note?: string | null;
}

export interface EncryptedOrderFromServer {
  id: number;
  customer_name_encrypted: string | null;
  address_encrypted: string;
  lat_encrypted: string;
  lng_encrypted: string;
  amount_encrypted: string | null;
  encryption_iv: string;
  encryption_key_version: number;
  eta: string | null;
  duration: number | null;
  status: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface EncryptedStatusHistoryFromServer {
  id: number;
  order_id: number;
  status: string;
  note: string | null;
  received_amount_encrypted: string | null;
  encryption_iv: string | null;
  changed_at: string;
}

export interface SetupResult {
  recoveryPhrase: string;
  wrappedKeyData: WrappedKeyData;
  recoveryWrappedKeyData: WrappedKeyData;
}

interface DecryptedOrder extends PlainOrder {
  id: number;
  status: string;
  created_at: string;
  updated_at: string;
}

interface DecryptedStatusHistory {
  id: number;
  order_id: number;
  status: string;
  note: string | null;
  received_amount: number | null;
  changed_at: string;
}

// ========================================
// KeyManager Singleton
// ========================================

class KeyManager {
  private static readonly SESSION_TMK_KEY = 'pindeli_tmk_cache';

  private tmk: CryptoKey | null = null;
  private keyVersion: number = 0;

  /**
   * Check if TMK is available (user has unlocked keys)
   */
  isUnlocked(): boolean {
    return this.tmk !== null;
  }

  /**
   * Get current key version
   */
  getKeyVersion(): number {
    return this.keyVersion;
  }

  /**
   * Unlock TMK using login password and wrapped key data from server
   */
  async unlockWithPassword(password: string, wrappedKeyData: WrappedKeyData): Promise<void> {
    const salt = new Uint8Array(base64ToBuffer(wrappedKeyData.kek_salt));
    const iv = new Uint8Array(base64ToBuffer(wrappedKeyData.tmk_iv));
    const wrappedTmk = base64ToBuffer(wrappedKeyData.wrapped_tmk);

    const kek = await deriveKEK(password, salt, wrappedKeyData.kek_iterations);
    this.tmk = await unwrapTMK(wrappedTmk, kek, iv);
    this.keyVersion = wrappedKeyData.key_version;

    // Cache to sessionStorage for MPA page navigation persistence
    this.cacheToSessionWithKEK(kek, wrappedTmk, iv).catch(() => {});
  }

  /**
   * Initial TMK setup for a new tenant
   * Returns recovery phrase that must be shown to the user once
   */
  async setupTenantKey(password: string): Promise<SetupResult> {
    // Generate new TMK
    const tmkRaw = await generateTMK();

    // Wrap TMK with password-derived KEK
    const salt = generateSalt();
    const iv = generateIV();
    const kek = await deriveKEK(password, salt);
    const wrappedTmkBuffer = await wrapTMK(tmkRaw, kek, iv);

    const wrappedKeyData: WrappedKeyData = {
      wrapped_tmk: bufferToBase64(wrappedTmkBuffer),
      tmk_iv: bufferToBase64(iv),
      kek_salt: bufferToBase64(salt),
      kek_iterations: 600000,
      key_version: 1,
    };

    // Generate recovery phrase and wrap TMK with it
    const recoveryPhrase = generateRecoveryPhrase();
    const recoverySalt = generateSalt();
    const recoveryIv = generateIV();
    const recoveryKek = await deriveKEKFromRecoveryPhrase(recoveryPhrase, recoverySalt);
    const recoveryWrappedTmk = await wrapTMK(tmkRaw, recoveryKek, recoveryIv);

    const recoveryWrappedKeyData: WrappedKeyData = {
      wrapped_tmk: bufferToBase64(recoveryWrappedTmk),
      tmk_iv: bufferToBase64(recoveryIv),
      kek_salt: bufferToBase64(recoverySalt),
      kek_iterations: 600000,
      key_version: 1,
    };

    // After wrapping, unwrap as non-extractable for use
    this.tmk = await unwrapTMK(wrappedTmkBuffer, kek, iv);
    this.keyVersion = 1;

    // Cache to sessionStorage (tmkRaw is still extractable at this point)
    this.cacheExtractableToSession(tmkRaw).catch(() => {});

    return { recoveryPhrase, wrappedKeyData, recoveryWrappedKeyData };
  }

  /**
   * Re-wrap TMK: unwrap with old password (extractable), re-wrap with new password
   */
  async rewrapWithOldPassword(
    oldPassword: string,
    newPassword: string,
    oldWrappedKeyData: WrappedKeyData
  ): Promise<WrappedKeyData> {
    // Unwrap as extractable for re-wrapping
    const oldSalt = new Uint8Array(base64ToBuffer(oldWrappedKeyData.kek_salt));
    const oldIv = new Uint8Array(base64ToBuffer(oldWrappedKeyData.tmk_iv));
    const oldWrappedTmk = base64ToBuffer(oldWrappedKeyData.wrapped_tmk);
    const oldKek = await deriveKEK(oldPassword, oldSalt, oldWrappedKeyData.kek_iterations);

    const extractableTmk = await window.crypto.subtle.unwrapKey(
      'raw',
      oldWrappedTmk,
      oldKek,
      { name: 'AES-GCM', iv: oldIv },
      { name: 'AES-GCM', length: 256 },
      true, // extractable for re-wrapping
      ['encrypt', 'decrypt']
    );

    // Wrap with new password
    const newSalt = generateSalt();
    const newIv = generateIV();
    const newKek = await deriveKEK(newPassword, newSalt);
    const newWrappedTmk = await wrapTMK(extractableTmk, newKek, newIv);

    // Update in-memory TMK (non-extractable version)
    this.tmk = await unwrapTMK(newWrappedTmk, newKek, newIv);

    // Cache to sessionStorage
    this.cacheExtractableToSession(extractableTmk).catch(() => {});

    return {
      wrapped_tmk: bufferToBase64(newWrappedTmk),
      tmk_iv: bufferToBase64(newIv),
      kek_salt: bufferToBase64(newSalt),
      kek_iterations: 600000,
      key_version: oldWrappedKeyData.key_version,
    };
  }

  /**
   * Wrap TMK for an invited member (admin has TMK unlocked)
   * Admin unwraps own TMK as extractable, wraps with member's password-derived KEK
   */
  async wrapTMKForMember(
    memberPassword: string,
    adminPassword: string,
    adminWrappedKeyData: WrappedKeyData
  ): Promise<WrappedKeyData> {
    // Unwrap admin's TMK as extractable
    const adminSalt = new Uint8Array(base64ToBuffer(adminWrappedKeyData.kek_salt));
    const adminIv = new Uint8Array(base64ToBuffer(adminWrappedKeyData.tmk_iv));
    const adminWrappedTmk = base64ToBuffer(adminWrappedKeyData.wrapped_tmk);
    const adminKek = await deriveKEK(adminPassword, adminSalt, adminWrappedKeyData.kek_iterations);

    const extractableTmk = await window.crypto.subtle.unwrapKey(
      'raw',
      adminWrappedTmk,
      adminKek,
      { name: 'AES-GCM', iv: adminIv },
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );

    // Wrap with member's password
    const memberSalt = generateSalt();
    const memberIv = generateIV();
    const memberKek = await deriveKEK(memberPassword, memberSalt);
    const memberWrappedTmk = await wrapTMK(extractableTmk, memberKek, memberIv);

    return {
      wrapped_tmk: bufferToBase64(memberWrappedTmk),
      tmk_iv: bufferToBase64(memberIv),
      kek_salt: bufferToBase64(memberSalt),
      kek_iterations: 600000,
      key_version: adminWrappedKeyData.key_version,
    };
  }

  /**
   * Recover TMK using recovery phrase and set new password
   */
  async recoverWithPhrase(
    recoveryPhrase: string,
    newPassword: string,
    recoveryWrappedKeyData: WrappedKeyData
  ): Promise<WrappedKeyData> {
    // Unwrap with recovery phrase (extractable for re-wrapping)
    const recoverySalt = new Uint8Array(base64ToBuffer(recoveryWrappedKeyData.kek_salt));
    const recoveryIv = new Uint8Array(base64ToBuffer(recoveryWrappedKeyData.tmk_iv));
    const recoveryWrappedTmk = base64ToBuffer(recoveryWrappedKeyData.wrapped_tmk);
    const recoveryKek = await deriveKEKFromRecoveryPhrase(
      recoveryPhrase,
      recoverySalt,
      recoveryWrappedKeyData.kek_iterations
    );

    const extractableTmk = await window.crypto.subtle.unwrapKey(
      'raw',
      recoveryWrappedTmk,
      recoveryKek,
      { name: 'AES-GCM', iv: recoveryIv },
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );

    // Wrap with new password
    const newSalt = generateSalt();
    const newIv = generateIV();
    const newKek = await deriveKEK(newPassword, newSalt);
    const newWrappedTmk = await wrapTMK(extractableTmk, newKek, newIv);

    // Store non-extractable version for use
    this.tmk = await unwrapTMK(newWrappedTmk, newKek, newIv);
    this.keyVersion = recoveryWrappedKeyData.key_version;

    // Cache to sessionStorage
    this.cacheExtractableToSession(extractableTmk).catch(() => {});

    return {
      wrapped_tmk: bufferToBase64(newWrappedTmk),
      tmk_iv: bufferToBase64(newIv),
      kek_salt: bufferToBase64(newSalt),
      kek_iterations: 600000,
      key_version: recoveryWrappedKeyData.key_version,
    };
  }

  // ========================================
  // Order Field Encryption/Decryption
  // ========================================

  /**
   * Encrypt PII fields of an order for storage
   */
  async encryptOrderFields(order: PlainOrder): Promise<EncryptedOrderPayload> {
    if (!this.tmk) {
      throw new Error('TMK is not unlocked. Please login first.');
    }

    const iv = generateIV();
    const ivBase64 = bufferToBase64(iv);

    const [addressEncrypted, latEncrypted, lngEncrypted, customerNameEncrypted, amountEncrypted] =
      await Promise.all([
        encryptField(this.tmk, order.address, iv),
        encryptField(this.tmk, String(order.lat), iv),
        encryptField(this.tmk, String(order.lng), iv),
        order.customer_name
          ? encryptField(this.tmk, order.customer_name, iv)
          : Promise.resolve(null),
        order.amount != null
          ? encryptField(this.tmk, String(order.amount), iv)
          : Promise.resolve(null),
      ]);

    return {
      customer_name_encrypted: customerNameEncrypted,
      address_encrypted: addressEncrypted,
      lat_encrypted: latEncrypted,
      lng_encrypted: lngEncrypted,
      amount_encrypted: amountEncrypted,
      encryption_iv: ivBase64,
      encryption_key_version: this.keyVersion,
      eta: order.eta,
      duration: order.duration,
      note: order.note,
    };
  }

  /**
   * Decrypt an encrypted order from server
   */
  async decryptOrder(encrypted: EncryptedOrderFromServer): Promise<DecryptedOrder> {
    if (!this.tmk) {
      throw new Error('TMK is not unlocked. Please login first.');
    }

    // Handle legacy unencrypted data (migration marker)
    if (encrypted.encryption_iv === 'PLAINTEXT') {
      return {
        id: encrypted.id,
        customer_name: encrypted.customer_name_encrypted,
        address: encrypted.address_encrypted,
        lat: parseFloat(encrypted.lat_encrypted),
        lng: parseFloat(encrypted.lng_encrypted),
        amount: encrypted.amount_encrypted ? parseInt(encrypted.amount_encrypted, 10) : null,
        eta: encrypted.eta,
        duration: encrypted.duration,
        status: encrypted.status,
        note: encrypted.note,
        created_at: encrypted.created_at,
        updated_at: encrypted.updated_at,
      };
    }

    const iv = new Uint8Array(base64ToBuffer(encrypted.encryption_iv));

    const [address, lat, lng, customerName, amount] = await Promise.all([
      decryptField(this.tmk, encrypted.address_encrypted, iv),
      decryptField(this.tmk, encrypted.lat_encrypted, iv),
      decryptField(this.tmk, encrypted.lng_encrypted, iv),
      encrypted.customer_name_encrypted
        ? decryptField(this.tmk, encrypted.customer_name_encrypted, iv)
        : Promise.resolve(null),
      encrypted.amount_encrypted
        ? decryptField(this.tmk, encrypted.amount_encrypted, iv)
        : Promise.resolve(null),
    ]);

    return {
      id: encrypted.id,
      customer_name: customerName,
      address,
      lat: parseFloat(lat),
      lng: parseFloat(lng),
      amount: amount ? parseInt(amount, 10) : null,
      eta: encrypted.eta,
      duration: encrypted.duration,
      status: encrypted.status,
      note: encrypted.note,
      created_at: encrypted.created_at,
      updated_at: encrypted.updated_at,
    };
  }

  /**
   * Decrypt multiple orders in parallel
   */
  async decryptOrders(encrypted: EncryptedOrderFromServer[]): Promise<DecryptedOrder[]> {
    return Promise.all(encrypted.map(order => this.decryptOrder(order)));
  }

  /**
   * Decrypt status history received_amount
   */
  async decryptStatusHistory(
    histories: EncryptedStatusHistoryFromServer[]
  ): Promise<DecryptedStatusHistory[]> {
    if (!this.tmk) {
      throw new Error('TMK is not unlocked');
    }

    return Promise.all(
      histories.map(async h => {
        let receivedAmount: number | null = null;
        if (h.received_amount_encrypted && h.encryption_iv) {
          if (h.encryption_iv === 'PLAINTEXT') {
            receivedAmount = parseInt(h.received_amount_encrypted, 10);
          } else {
            const iv = new Uint8Array(base64ToBuffer(h.encryption_iv));
            const decrypted = await decryptField(this.tmk!, h.received_amount_encrypted, iv);
            receivedAmount = parseInt(decrypted, 10);
          }
        }
        return {
          id: h.id,
          order_id: h.order_id,
          status: h.status,
          note: h.note,
          received_amount: receivedAmount,
          changed_at: h.changed_at,
        };
      })
    );
  }

  /**
   * Encrypt received_amount for status update
   */
  async encryptReceivedAmount(
    amount: number
  ): Promise<{ received_amount_encrypted: string; encryption_iv: string }> {
    if (!this.tmk) {
      throw new Error('TMK is not unlocked');
    }

    const iv = generateIV();
    const encrypted = await encryptField(this.tmk, String(amount), iv);
    return {
      received_amount_encrypted: encrypted,
      encryption_iv: bufferToBase64(iv),
    };
  }

  // ========================================
  // Server Communication
  // ========================================

  /**
   * Save wrapped TMK to server (initial setup)
   */
  async saveWrappedKeyToServer(wrappedKeyData: WrappedKeyData): Promise<void> {
    const csrfToken = auth.getCsrfToken();
    const response = await fetch(`${API_BASE_URL}/keys/wrapped-tmk`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
      },
      body: JSON.stringify(wrappedKeyData),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || '鍵の保存に失敗しました');
    }
  }

  /**
   * Update wrapped TMK on server (password change)
   */
  async updateWrappedKeyOnServer(wrappedKeyData: WrappedKeyData): Promise<void> {
    const csrfToken = auth.getCsrfToken();
    const response = await fetch(`${API_BASE_URL}/keys/wrapped-tmk`, {
      method: 'PUT',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
      },
      body: JSON.stringify(wrappedKeyData),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || '鍵の更新に失敗しました');
    }
  }

  /**
   * Save recovery wrapped TMK to server
   */
  async saveRecoveryKeyToServer(wrappedKeyData: WrappedKeyData): Promise<void> {
    const csrfToken = auth.getCsrfToken();
    const response = await fetch(`${API_BASE_URL}/keys/wrapped-tmk/recovery`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
      },
      body: JSON.stringify(wrappedKeyData),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'リカバリーキーの保存に失敗しました');
    }
  }

  /**
   * Save member's wrapped TMK to server
   */
  async saveMemberKeyToServer(memberSub: string, wrappedKeyData: WrappedKeyData): Promise<void> {
    const csrfToken = auth.getCsrfToken();
    const response = await fetch(`${API_BASE_URL}/keys/wrapped-tmk/member`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
      },
      body: JSON.stringify({ user_sub: memberSub, ...wrappedKeyData }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'メンバーキーの保存に失敗しました');
    }
  }

  // ========================================
  // Session Persistence (MPA page navigation)
  // ========================================

  /**
   * Cache TMK to sessionStorage using already-derived KEK
   * Avoids expensive PBKDF2 re-derivation
   */
  private async cacheToSessionWithKEK(
    kek: CryptoKey,
    wrappedTmk: ArrayBuffer,
    iv: Uint8Array
  ): Promise<void> {
    const extractableTmk = await window.crypto.subtle.unwrapKey(
      'raw',
      wrappedTmk,
      kek,
      { name: 'AES-GCM', iv: iv as BufferSource },
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    await this.cacheExtractableToSession(extractableTmk);
  }

  /**
   * Store raw TMK bytes in sessionStorage from an extractable CryptoKey
   */
  private async cacheExtractableToSession(extractableKey: CryptoKey): Promise<void> {
    const rawBytes = await window.crypto.subtle.exportKey('raw', extractableKey);
    const raw = bufferToBase64(rawBytes);
    sessionStorage.setItem(
      KeyManager.SESSION_TMK_KEY,
      JSON.stringify({ raw, keyVersion: this.keyVersion })
    );
  }

  /**
   * Restore TMK from sessionStorage cache
   * Returns true if successfully restored
   */
  async restoreFromSession(): Promise<boolean> {
    try {
      const cached = sessionStorage.getItem(KeyManager.SESSION_TMK_KEY);
      if (!cached) return false;

      const { raw, keyVersion } = JSON.parse(cached);
      if (!raw || !keyVersion) return false;

      const rawBytes = base64ToBuffer(raw);
      this.tmk = await window.crypto.subtle.importKey(
        'raw',
        rawBytes,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
      this.keyVersion = keyVersion;
      return true;
    } catch {
      this.clearSession();
      return false;
    }
  }

  /**
   * Clear TMK cache from sessionStorage
   */
  private clearSession(): void {
    sessionStorage.removeItem(KeyManager.SESSION_TMK_KEY);
  }

  /**
   * Clear TMK from memory and sessionStorage (logout)
   */
  clear(): void {
    this.tmk = null;
    this.keyVersion = 0;
    this.clearSession();
  }
}

// Singleton instance
export const keyManager = new KeyManager();
