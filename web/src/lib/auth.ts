/**
 * Authentication State Management
 * JWT-based authentication with CSRF double-submit cookie
 */

export interface User {
  sub: string;
  email: string;
  name: string | null;
}

/** Login error; code tells why when the page has to react to it */
export class AuthError extends Error {
  constructor(
    message: string,
    public code?: string
  ) {
    super(message);
    this.name = 'AuthError';
  }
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

  /**
   * Login with username and password
   */
  login(username: string, password: string): Promise<void> {
    return this.authenticate('/api/auth/login', { username, password }, 'ログインに失敗しました');
  }

  /**
   * Change password for users with UPDATE_PASSWORD required action, and login
   */
  changePassword(username: string, currentPassword: string, newPassword: string): Promise<void> {
    return this.authenticate(
      '/api/auth/change-password',
      { username, currentPassword, newPassword },
      'パスワードの変更に失敗しました'
    );
  }

  private async authenticate(url: string, body: object, defaultError: string): Promise<void> {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new AuthError(data.error || defaultError, data.code);
    }

    this.user = (await response.json()).user;
    this.initialized = true;
  }
}

// Singleton instance
export const auth = new AuthManager();
