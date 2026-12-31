/**
 * API Client for Pin-Deli backend
 */
import { API_BASE_URL } from './config';
import { getCsrfToken } from './auth';
import { redirectToLogin } from './authGuard';
import type {
  Member,
  Order,
  OrderWithHistory,
  CreateOrderRequest,
  UpdateStatusRequest,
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
 * Update order status
 * @param id - Order ID
 * @param change - New status, with optional note and received amount
 */
export async function updateOrderStatus(
  id: number | string,
  change: UpdateStatusRequest
): Promise<Order> {
  const order = await request<Order>(`/orders/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(change),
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
export function inviteMember(email: string): Promise<Member> {
  return request<Member>('/members', { method: 'POST', body: JSON.stringify({ email }) });
}

/**
 * Remove a member
 * @param id - Member ID
 */
export function deleteMember(id: number): Promise<{ message: string; id: number }> {
  return request<{ message: string; id: number }>(`/members/${id}`, { method: 'DELETE' });
}
