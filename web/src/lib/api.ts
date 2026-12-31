/**
 * API Client for Pin-Deli backend
 */
import { API_BASE_URL } from './config';
import { getCsrfToken } from './auth';
import { redirectToLogin } from './authGuard';
import { decryptJson, encryptJson } from './crypto';
import { getStoreKey } from './storeKey';
import { pluginRequestHeaders } from './plugin';
import type {
  ApiError,
  HistoryEntry,
  HistoryRecord,
  Member,
  Pin,
  PinRecord,
  PinWithHistory,
  PlaceContents,
  Role,
  Stored,
  StoreState,
} from '../types';

/**
 * Custom error class for API errors
 */
export class ApiClientError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

/**
 * Make an API request
 * @param endpoint - API endpoint
 * @param options - Fetch options
 * @returns Response data
 */
export async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...pluginRequestHeaders(),
    ...options.headers,
  };

  // Add CSRF token for state-changing requests
  const method = options.method?.toUpperCase() || 'GET';
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      (headers as Record<string, string>)['X-CSRF-Token'] = csrfToken;
    }
  }

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
      credentials: 'include', // Send cookies with requests
    });

    // Handle 401 Unauthorized - redirect to login
    if (response.status === 401) {
      redirectToLogin();
      throw new ApiClientError('認証が必要です', 401);
    }

    if (!response.ok) {
      const errorData = (await response.json().catch(() => ({}))) as ApiError;
      throw new ApiClientError(errorData.error || `HTTP ${response.status}`, response.status);
    }

    return response.json() as Promise<T>;
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw error;
    }
    console.error(`API Error [${endpoint}]:`, error);
    throw error;
  }
}

// ========================================
// Encryption
// ========================================

// Old names, which are part of the encrypted data
const encryptPinContents = (contents: PlaceContents): Promise<string> =>
  encryptJson(getStoreKey(), 'order', contents);

const encryptHistoryContents = (contents: object): Promise<string> =>
  encryptJson(getStoreKey(), 'history', contents);

/**
 * Decrypt a pin. One from before encryption is plaintext, with its coordinates as strings.
 */
async function decryptPin<T extends Stored<PinRecord>>(stored: T): Promise<T & Pin> {
  if (stored.encrypted_data === null) {
    const pin = stored as T & Pin;
    return { ...pin, lat: Number(pin.lat), lng: Number(pin.lng) };
  }
  const contents = await decryptJson<PlaceContents>(getStoreKey(), 'order', stored.encrypted_data);
  return { ...stored, ...contents };
}

async function decryptHistory(entry: Stored<HistoryRecord>): Promise<HistoryEntry> {
  if (entry.encrypted_data === null) return entry;
  const contents = await decryptJson<object>(getStoreKey(), 'history', entry.encrypted_data);
  return { ...entry, ...contents };
}

type StoredWithHistory = Stored<PinRecord> & { history: Stored<HistoryRecord>[] };

async function decryptPinWithHistory(pin: StoredWithHistory): Promise<PinWithHistory> {
  return {
    ...(await decryptPin(pin)),
    history: await Promise.all(pin.history.map(decryptHistory)),
  };
}

/**
 * Get the user's role in the store, the ID of the store key and the orders to encrypt
 */
export function getStore(): Promise<StoreState> {
  return request<StoreState>('/store');
}

/**
 * Register the ID of a new store key. Fails with status 409 if the store already has a key.
 */
export async function registerKeyId(keyId: string): Promise<void> {
  await request('/store/key', { method: 'PUT', body: JSON.stringify({ key_id: keyId }) });
}

/** Contents of the orders from before encryption, which were all deliveries */
interface OldOrder extends PlaceContents {
  amount: number | null;
  eta: string | null;
  duration: number | null;
}

interface OldHistoryEntry {
  note: string | null;
  received_amount: number | null;
}

/**
 * Change what the pins of the store are for (administrators only)
 */
export async function setUseCase(id: string): Promise<void> {
  await request('/store/use-case', { method: 'PUT', body: JSON.stringify({ use_case: id }) });
}

/**
 * Encrypt an order that was created before encryption, including its history
 */
export async function encryptStoredOrder(id: number): Promise<void> {
  const order = await request<
    Stored<PinRecord & OldOrder> & { history: Stored<HistoryRecord & OldHistoryEntry>[] }
  >(`/orders/${id}`);
  const { customer_name, address, lat, lng, amount, eta, duration, note } = await decryptPin(order);
  const contents: OldOrder = { customer_name, address, lat, lng, amount, eta, duration, note };

  const encrypted_data = order.encrypted_data ?? (await encryptPinContents(contents));
  const history = await Promise.all(
    order.history
      .filter(entry => entry.encrypted_data === null)
      .map(async ({ id: entryId, note: entryNote, received_amount }) => ({
        id: entryId,
        encrypted_data: await encryptHistoryContents({ note: entryNote, received_amount }),
      }))
  );

  await request(`/orders/${id}/encryption`, {
    method: 'PUT',
    body: JSON.stringify({ encrypted_data, history }),
  });
}

// ========================================
// Pins API
// ========================================

/**
 * Get all pins. The caller names the contents that its use case adds
 */
export async function getPins<C = object>(): Promise<Pin<C>[]> {
  const pins = await request<Stored<PinRecord>[]>('/orders');
  return Promise.all(
    pins.map(pin => decryptPin<Stored<PinRecord & C>>(pin as Stored<PinRecord & C>))
  );
}

/**
 * Get all pins with their history
 */
export async function getPinsWithHistory(): Promise<PinWithHistory[]> {
  const pins = await request<StoredWithHistory[]>('/orders?history=true');
  return Promise.all(pins.map(decryptPinWithHistory));
}

/**
 * Get a single pin with its history
 */
export async function getPin(id: string): Promise<PinWithHistory> {
  return decryptPinWithHistory(await request<StoredWithHistory>(`/orders/${id}`));
}

/**
 * Create a pin
 */
export async function createPin(contents: PlaceContents): Promise<void> {
  const encrypted_data = await encryptPinContents(contents);
  await request('/orders', { method: 'POST', body: JSON.stringify({ encrypted_data }) });
}

/**
 * Change the status of a pin, which adds an entry to its history
 * @param contents - Contents of the history entry, or null if there are none
 */
export async function updateStatus(
  id: string,
  status: string,
  contents: object | null
): Promise<void> {
  await request(`/orders/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({
      status,
      encrypted_data: contents && (await encryptHistoryContents(contents)),
    }),
  });
}

/**
 * Correct an entry in the history of a pin
 */
export async function updateHistoryEntry(
  pinId: string,
  entryId: number,
  contents: object
): Promise<void> {
  await request(`/orders/${pinId}/history/${entryId}`, {
    method: 'PUT',
    body: JSON.stringify({ encrypted_data: await encryptHistoryContents(contents) }),
  });
}

/**
 * Delete an entry from the history of a pin
 */
export async function deleteHistoryEntry(pinId: string, entryId: number): Promise<void> {
  await request(`/orders/${pinId}/history/${entryId}`, { method: 'DELETE' });
}

/**
 * Delete a pin with its history
 */
export async function deletePin(id: string): Promise<void> {
  await request(`/orders/${id}`, { method: 'DELETE' });
}

// ========================================
// Members API (administrators only)
// ========================================

/**
 * Get the administrators' emails and the invited members
 */
export function getMembers(): Promise<{ admins: string[]; members: Member[] }> {
  return request('/members');
}

/**
 * Invite an email address
 */
export function inviteMember(email: string, role: Role): Promise<Member> {
  return request<Member>('/members', { method: 'POST', body: JSON.stringify({ email, role }) });
}

/**
 * Remove a member
 * @param id - Member ID
 */
export function deleteMember(id: number): Promise<{ message: string; id: number }> {
  return request<{ message: string; id: number }>(`/members/${id}`, { method: 'DELETE' });
}
