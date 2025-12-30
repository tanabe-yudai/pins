/**
 * API Client for Pin-Deli backend
 */
import { API_BASE_URL, API_KEY } from './config';
import type {
  Order,
  OrderWithHistory,
  CreateOrderRequest,
  UpdateStatusRequest,
  GeocodeResult,
  ApiError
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
    ...options.headers
  };

  if (API_KEY) {
    (headers as Record<string, string>)['X-API-Key'] = API_KEY;
  }

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers
    });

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
 * Get all orders
 */
export function getOrders(): Promise<Order[]> {
  return request<Order[]>('/orders');
}

/**
 * Get a single order by ID
 * @param id - Order ID
 */
export function getOrder(id: number | string): Promise<OrderWithHistory> {
  return request<OrderWithHistory>(`/orders/${id}`);
}

/**
 * Create a new order
 * @param data - Order data
 */
export function createOrder(data: CreateOrderRequest): Promise<Order> {
  return request<Order>('/orders', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

/**
 * Update an order
 * @param id - Order ID
 * @param data - Update data
 */
export function updateOrder(id: number | string, data: Partial<CreateOrderRequest>): Promise<Order> {
  return request<Order>(`/orders/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  });
}

/**
 * Update order status
 * @param id - Order ID
 * @param status - New status
 * @param note - Optional note
 */
export function updateOrderStatus(
  id: number | string,
  status: string,
  note: string | null = null
): Promise<Order> {
  const body: UpdateStatusRequest = { status: status as UpdateStatusRequest['status'], note };
  return request<Order>(`/orders/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(body)
  });
}

/**
 * Delete an order
 * @param id - Order ID
 */
export function deleteOrder(id: number | string): Promise<{ message: string; id: number }> {
  return request<{ message: string; id: number }>(`/orders/${id}`, {
    method: 'DELETE'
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
    body: JSON.stringify({ address })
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
