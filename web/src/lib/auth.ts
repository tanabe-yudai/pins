/**
 * Authentication State Management
 * Session cookie authentication with CSRF double-submit cookie
 */

import type { TenantMembership } from '../types';

export interface User {
  sub: string;
  email: string;
  name: string | null;
  /** Runs the service: may create and suspend stores */
  is_operator: boolean;
  tenants: TenantMembership[];
}

/**
 * Get the CSRF token from its cookie (non-HttpOnly)
 */
export function getCsrfToken(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}

class AuthManager {
  private user: User | null = null;
  private initialized = false;

  /**
   * Get the current user, asking the server the first time
   * @returns null if not authenticated
   */
  async loadUser(): Promise<User | null> {
    if (this.initialized) return this.user;

    try {
      const response = await fetch('/api/auth/me', { credentials: 'include' });
      this.user = response.ok ? (await response.json()).user : null;
    } catch (error) {
      console.error('Failed to initialize auth:', error);
      this.user = null;
    }

    this.initialized = true;
    return this.user;
  }

  /**
   * Logout current user
   */
  async logout(): Promise<void> {
    try {
      const csrfToken = getCsrfToken();
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
      });
    } catch (error) {
      console.error('Logout error:', error);
    }

    this.user = null;
    this.initialized = false;
  }
}

// Singleton instance
export const auth = new AuthManager();
