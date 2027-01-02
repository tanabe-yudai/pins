/**
 * Pins and history entries as the API stores them, decrypted with the store key
 */
import type { HistoryEntry, HistoryRecord, Pin, PinRecord, PlaceContents, Stored } from '../types';

/** How to open the data of the store */
export interface OpenOptions {
  /** decryptJson() with the store key */
  decrypt: <T>(type: 'order' | 'history', encrypted: string) => Promise<T>;
  /**
   * Whether data from before encryption, which is plaintext, is shown. If not, a pin fails as
   * one that cannot be decrypted does, and a history entry keeps only its status
   */
  acceptsPlaintext: boolean;
}

/** Whether plaintext is accepted: not if a plugin says that only encrypted data is */
export const acceptsPlaintextWith = (plugins: readonly { encryptedOnly?: unknown }[]): boolean =>
  !plugins.some(plugin => Boolean(plugin.encryptedOnly));

/** Plaintext where the plugins accept only encrypted data */
export class PlaintextRefusedError extends Error {
  constructor() {
    super('The data is not encrypted');
    this.name = 'PlaintextRefusedError';
  }
}

/**
 * Decrypt a pin. One from before encryption is plaintext, with its coordinates as strings.
 */
export async function decryptPin<T extends Stored<PinRecord>>(
  stored: T,
  { decrypt, acceptsPlaintext }: OpenOptions
): Promise<T & Pin> {
  if (stored.encrypted_data === null) {
    if (!acceptsPlaintext) throw new PlaintextRefusedError();
    const pin = stored as T & Pin;
    return { ...pin, lat: Number(pin.lat), lng: Number(pin.lng) };
  }
  const contents = await decrypt<PlaceContents>('order', stored.encrypted_data);
  // Only the record is taken from outside the encrypted contents
  const { id, status, created_at, updated_at, encrypted_data } = stored;
  return { ...contents, id, status, created_at, updated_at, encrypted_data } as T & Pin;
}

/**
 * Decrypt a history entry. One without encrypted contents is a change of status without any,
 * or plaintext from before encryption.
 */
export async function decryptHistory(
  entry: Stored<HistoryRecord>,
  { decrypt, acceptsPlaintext }: OpenOptions
): Promise<HistoryEntry> {
  if (entry.encrypted_data === null) {
    if (acceptsPlaintext) return entry;
    const { id, order_id, status, changed_at } = entry;
    return { id, order_id, status, changed_at };
  }
  const contents = await decrypt<object>('history', entry.encrypted_data);
  const { id, order_id, status, changed_at } = entry;
  return { ...contents, id, order_id, status, changed_at };
}
