/**
 * API Client for Pin-Deli backend
 * Transparently handles encryption/decryption of PII fields
 */
import { API_BASE_URL } from './config';
import { auth } from './auth';
import { keyManager } from './keyManager';
import type {
  Order,
  OrderWithHistory,
  StatusHistory,
  CreateOrderRequest,
  GeocodeResult,
  ApiError,
  EncryptedOrderWithHistory,
} from '../types';
import type { EncryptedOrderFromServer, EncryptedStatusHistoryFromServer } from './keyManager';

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
 */
async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  // Add CSRF token for state-changing requests
  const method = options.method?.toUpperCase() || 'GET';
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const csrfToken = auth.getCsrfToken();
    if (csrfToken) {
      (headers as Record<string, string>)['X-CSRF-Token'] = csrfToken;
    }
  }

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
      credentials: 'include',
    });

    // Handle 401 Unauthorized - redirect to login
    if (response.status === 401) {
      sessionStorage.setItem('redirectAfterLogin', window.location.href);
      window.location.href = '/login.html';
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
// Decryption helpers
// ========================================

/**
 * Decrypt an encrypted order into a plain Order
 */
async function decryptOrderToPlain(encrypted: EncryptedOrderFromServer): Promise<Order> {
  const decrypted = await keyManager.decryptOrder(encrypted);
  return {
    id: decrypted.id,
    customer_name: decrypted.customer_name ?? null,
    address: decrypted.address,
    lat: decrypted.lat,
    lng: decrypted.lng,
    amount: decrypted.amount ?? null,
    eta: encrypted.eta,
    duration: encrypted.duration,
    status: encrypted.status as Order['status'],
    note: encrypted.note,
    created_at: encrypted.created_at,
    updated_at: encrypted.updated_at,
  };
}

/**
 * Decrypt status history entries
 */
async function decryptHistoryToPlain(
  histories: EncryptedStatusHistoryFromServer[]
): Promise<StatusHistory[]> {
  const decrypted = await keyManager.decryptStatusHistory(histories);
  return decrypted.map(h => ({
    id: h.id,
    order_id: h.order_id,
    status: h.status as StatusHistory['status'],
    note: h.note,
    received_amount: h.received_amount,
    changed_at: h.changed_at,
  }));
}

// ========================================
// Orders API
// ========================================

/**
 * Convert order coordinates from string to number
 */
function normalizeOrder<T extends Order>(order: T): T {
  return {
    ...order,
    lat: typeof order.lat === 'string' ? parseFloat(order.lat) : order.lat,
    lng: typeof order.lng === 'string' ? parseFloat(order.lng) : order.lng,
  };
}

/**
 * Get all orders (decrypted)
 */
export async function getOrders(): Promise<Order[]> {
  if (!keyManager.isUnlocked()) {
    throw new ApiClientError('暗号鍵がアンロックされていません。再ログインしてください。', 403);
  }

  const encrypted = await request<EncryptedOrderFromServer[]>('/orders');
  const decrypted = await Promise.all(encrypted.map(decryptOrderToPlain));
  return decrypted.map(normalizeOrder);
}

/**
 * Get a single order by ID (decrypted, with history)
 */
export async function getOrder(id: number | string): Promise<OrderWithHistory> {
  if (!keyManager.isUnlocked()) {
    throw new ApiClientError('暗号鍵がアンロックされていません。再ログインしてください。', 403);
  }

  const encrypted = await request<
    EncryptedOrderWithHistory & { history: EncryptedStatusHistoryFromServer[] }
  >(`/orders/${id}`);
  const order = await decryptOrderToPlain(encrypted as unknown as EncryptedOrderFromServer);
  const history = await decryptHistoryToPlain(encrypted.history);

  return normalizeOrder({
    ...order,
    history,
  });
}

/**
 * Create a new order (encrypts PII before sending)
 */
export async function createOrder(data: CreateOrderRequest): Promise<Order> {
  if (!keyManager.isUnlocked()) {
    throw new ApiClientError('暗号鍵がアンロックされていません。再ログインしてください。', 403);
  }

  const encryptedPayload = await keyManager.encryptOrderFields({
    customer_name: data.customer_name,
    address: data.address,
    lat: data.lat,
    lng: data.lng,
    amount: data.amount,
    eta: data.eta,
    duration: data.duration,
    note: data.note,
  });

  const encrypted = await request<EncryptedOrderFromServer>('/orders', {
    method: 'POST',
    body: JSON.stringify(encryptedPayload),
  });

  return normalizeOrder(await decryptOrderToPlain(encrypted));
}

/**
 * Update an order (encrypts PII before sending)
 */
export async function updateOrder(
  id: number | string,
  data: Partial<CreateOrderRequest>
): Promise<Order> {
  if (!keyManager.isUnlocked()) {
    throw new ApiClientError('暗号鍵がアンロックされていません。再ログインしてください。', 403);
  }

  const encryptedPayload = await keyManager.encryptOrderFields({
    customer_name: data.customer_name,
    address: data.address || '',
    lat: data.lat || 0,
    lng: data.lng || 0,
    amount: data.amount,
    eta: data.eta,
    duration: data.duration,
    note: data.note,
  });

  const encrypted = await request<EncryptedOrderFromServer>(`/orders/${id}`, {
    method: 'PUT',
    body: JSON.stringify(encryptedPayload),
  });

  return normalizeOrder(await decryptOrderToPlain(encrypted));
}

/**
 * Update order status (encrypts received_amount if provided)
 */
export async function updateOrderStatus(
  id: number | string,
  status: string,
  note: string | null = null,
  received_amount: number | null = null
): Promise<Order> {
  if (!keyManager.isUnlocked()) {
    throw new ApiClientError('暗号鍵がアンロックされていません。再ログインしてください。', 403);
  }

  let body: Record<string, unknown> = { status, note };

  if (received_amount != null) {
    const encrypted = await keyManager.encryptReceivedAmount(received_amount);
    body = { ...body, ...encrypted };
  }

  const result = await request<EncryptedOrderFromServer>(`/orders/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });

  return normalizeOrder(await decryptOrderToPlain(result));
}

/**
 * Delete an order
 */
export function deleteOrder(id: number | string): Promise<{ message: string; id: number }> {
  return request<{ message: string; id: number }>(`/orders/${id}`, {
    method: 'DELETE',
  });
}

// ========================================
// Geocoding API
// ========================================

/**
 * Geocode an address to coordinates
 */
export function geocode(address: string): Promise<GeocodeResult> {
  return request<GeocodeResult>('/geocode', {
    method: 'POST',
    body: JSON.stringify({ address }),
  });
}

// ========================================
// Health API
// ========================================

/**
 * Check API health
 */
export function health(): Promise<{ status: string }> {
  return request<{ status: string }>('/health');
}
