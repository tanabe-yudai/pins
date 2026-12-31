/**
 * Keeps the store key on this device, so that the code is entered only once per browser
 */
import type { StoreKey } from './crypto';

const DB_NAME = 'pin-deli';
const STORE_NAME = 'store-keys';

let current: StoreKey | null = null;

/**
 * Key of the current store
 * @throws Error if the page did not wait for initPage()
 */
export function getStoreKey(): StoreKey {
  if (!current) {
    throw new Error('Store key is not unlocked');
  }
  return current;
}

function toPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function openStore(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
  const db = await toPromise(request);
  return db.transaction(STORE_NAME, mode).objectStore(STORE_NAME);
}

/**
 * Use the key with this ID if the device has it
 */
export async function restoreStoreKey(keyId: string): Promise<boolean> {
  const store = await openStore('readonly');
  current = (await toPromise<StoreKey | undefined>(store.get(keyId))) ?? null;
  return current !== null;
}

/**
 * Use this key from now on, and remember it on this device
 */
export async function saveStoreKey(storeKey: StoreKey): Promise<void> {
  const store = await openStore('readwrite');
  await toPromise(store.put(storeKey));
  current = storeKey;
}
