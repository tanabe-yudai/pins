/**
 * API Client for Pin-Deli backend
 */
import { API_BASE_URL } from './config';
import { auth } from './auth';
import type {
  Order,
  OrderWithHistory,
  CreateOrderRequest,
  UpdateStatusRequest,
  GeocodeResult,
  ApiError,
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
      credentials: 'include', // Send cookies with requests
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
 * Get all orders
 */
export async function getOrders(): Promise<Order[]> {
  const orders = await request<Order[]>('/orders');
  return orders.map(normalizeOrder);
}

/**
 * Get a single order by ID
 * @param id - Order ID
 */
export async function getOrder(id: number | string): Promise<OrderWithHistory> {
  const order = await request<OrderWithHistory>(`/orders/${id}`);
  return normalizeOrder(order);
}

/**
 * Create a new order
 * @param data - Order data
 */
export async function createOrder(data: CreateOrderRequest): Promise<Order> {
  const order = await request<Order>('/orders', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return normalizeOrder(order);
}

/**
 * Update an order
 * @param id - Order ID
 * @param data - Update data
 */
export async function updateOrder(
  id: number | string,
  data: Partial<CreateOrderRequest>
): Promise<Order> {
  const order = await request<Order>(`/orders/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  return normalizeOrder(order);
}

/**
 * Update order status
 * @param id - Order ID
 * @param status - New status
 * @param note - Optional note
 * @param received_amount - Optional received amount for change calculation
 */
export async function updateOrderStatus(
  id: number | string,
  status: string,
  note: string | null = null,
  received_amount: number | null = null
): Promise<Order> {
  const body: UpdateStatusRequest = {
    status: status as UpdateStatusRequest['status'],
    note,
    received_amount,
  };
  const order = await request<Order>(`/orders/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return normalizeOrder(order);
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
// Geocoding API
// ========================================

/**
 * Geocode an address to coordinates
 * @param address - Address to geocode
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
