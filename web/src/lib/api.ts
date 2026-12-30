/**
 * API Client for Pin-Deli backend
 */
import { API_BASE_URL } from './config';
import { getCsrfToken } from './auth';
import { redirectToLogin } from './authGuard';
import { decryptJson, encryptJson } from './crypto';
import { getStoreKey } from './storeKey';
import { getTenant } from './tenant';
import type {
  Member,
  Order,
  OrderContents,
  OrderWithHistory,
  StatusHistory,
  HistoryContents,
  Stored,
  StoredOrderWithHistory,
  EncryptionState,
  CreateOrderRequest,
  UpdateStatusRequest,
  ApiError,
  Role,
  Tenant,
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
async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  const tenant = getTenant();
  if (tenant) {
    (headers as Record<string, string>)['X-Tenant-Id'] = String(tenant.id);
  }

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

const encryptOrderContents = (contents: OrderContents): Promise<string> =>
  encryptJson(getStoreKey(), 'order', contents);

const encryptHistoryContents = (contents: HistoryContents): Promise<string> =>
  encryptJson(getStoreKey(), 'history', contents);

/**
 * Decrypt an order. An order from before encryption is plaintext,
 * with its coordinates as strings.
 */
async function decryptOrder<T extends Stored<Order>>(order: T): Promise<T> {
  if (order.encrypted_data === null) {
    return { ...order, lat: Number(order.lat), lng: Number(order.lng) };
  }
  const contents = await decryptJson<OrderContents>(getStoreKey(), 'order', order.encrypted_data);
  return { ...order, ...contents };
}

async function decryptHistory(entry: Stored<StatusHistory>): Promise<StatusHistory> {
  if (entry.encrypted_data === null) return entry;
  const contents = await decryptJson<HistoryContents>(
    getStoreKey(),
    'history',
    entry.encrypted_data
  );
  return { ...entry, ...contents };
}

/**
 * Get the ID of the store key and the orders that are not encrypted yet
 */
export function getEncryptionState(): Promise<EncryptionState> {
  return request<EncryptionState>('/encryption');
}

/**
 * Register the ID of a new store key. Fails with status 409 if the store already has a key.
 */
export async function registerKeyId(keyId: string): Promise<void> {
  await request('/encryption', { method: 'PUT', body: JSON.stringify({ key_id: keyId }) });
}

/**
 * Encrypt an order that was created before encryption, including its history
 */
export async function encryptStoredOrder(id: number): Promise<void> {
  const order = await request<StoredOrderWithHistory>(`/orders/${id}`);
  const { customer_name, address, lat, lng, amount, eta, duration, note } =
    await decryptOrder(order);

  const encrypted_data =
    order.encrypted_data ??
    (await encryptOrderContents({
      customer_name,
      address,
      lat,
      lng,
      amount,
      eta,
      duration,
      note,
    }));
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
// Orders API
// ========================================

/**
 * Get all orders
 */
export async function getOrders(): Promise<Order[]> {
  const orders = await request<Stored<Order>[]>('/orders');
  return Promise.all(orders.map(decryptOrder));
}

/**
 * Get a single order by ID
 * @param id - Order ID
 */
export async function getOrder(id: number | string): Promise<OrderWithHistory> {
  const order = await request<StoredOrderWithHistory>(`/orders/${id}`);
  return {
    ...(await decryptOrder(order)),
    history: await Promise.all(order.history.map(decryptHistory)),
  };
}

/**
 * Create a new order
 * @param data - Order data
 */
export async function createOrder(data: CreateOrderRequest): Promise<Order> {
  const encrypted_data = await encryptOrderContents({
    customer_name: data.customer_name ?? null,
    address: data.address,
    lat: data.lat,
    lng: data.lng,
    amount: data.amount ?? null,
    eta: data.eta ?? null,
    duration: data.duration ?? null,
    note: data.note ?? null,
  });
  const order = await request<Stored<Order>>('/orders', {
    method: 'POST',
    body: JSON.stringify({ encrypted_data }),
  });
  return decryptOrder(order);
}

/**
 * Update order status
 * @param id - Order ID
 * @param change - New status, with optional note and received amount
 */
export async function updateOrderStatus(
  id: number | string,
  { status, note = null, received_amount = null }: UpdateStatusRequest
): Promise<Order> {
  const hasContents = note !== null || received_amount !== null;
  const order = await request<Stored<Order>>(`/orders/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({
      status,
      encrypted_data: hasContents ? await encryptHistoryContents({ note, received_amount }) : null,
    }),
  });
  return decryptOrder(order);
}

/**
 * Delete an order
 * @param id - Order ID
 */
export function deleteOrder(id: number | string): Promise<{ message: string; id: number }> {
  return request<{ message: string; id: number }>(`/orders/${id}`, {
    method: 'DELETE',
  });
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

// ========================================
// Tenants API (operators only)
// ========================================

export function getTenants(): Promise<Tenant[]> {
  return request<Tenant[]>('/tenants');
}

/**
 * Create a store and invite its first administrator
 */
export async function createTenant(name: string, email: string): Promise<void> {
  await request('/tenants', { method: 'POST', body: JSON.stringify({ name, email }) });
}

export async function addTenantAdmin(id: number, email: string): Promise<void> {
  await request(`/tenants/${id}/admins`, { method: 'POST', body: JSON.stringify({ email }) });
}

export async function setTenantStatus(id: number, status: Tenant['status']): Promise<void> {
  await request(`/tenants/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
}
