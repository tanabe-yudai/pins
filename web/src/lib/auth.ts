/**
 * Authentication State Management
 * JWT-based authentication with CSRF double-submit cookie
 */

export interface User {
  sub: string;
  email: string;
  name: string | null;
}

export interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  isLoading: boolean;
}

type AuthListener = (state: AuthState) => void;

/**
 * Read CSRF token from cookie (non-HttpOnly)
 */
function getCsrfTokenFromCookie(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}

class AuthManager {
  private state: AuthState = {
    isAuthenticated: false,
    user: null,
    isLoading: true,
  };

  private listeners: Set<AuthListener> = new Set();
  private initialized = false;

  /**
   * Initialize authentication state from server
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      const response = await fetch('/api/auth/me', {
        credentials: 'include',
      });

      if (response.ok) {
        const data = await response.json();
        this.setState({
          isAuthenticated: true,
          user: data.user,
          isLoading: false,
        });
      } else {
        this.setState({
          isAuthenticated: false,
          user: null,
          isLoading: false,
        });
      }
    } catch (error) {
      console.error('Failed to initialize auth:', error);
      this.setState({
        isAuthenticated: false,
        user: null,
        isLoading: false,
      });
    }

    this.initialized = true;
  }

  /**
   * Get current authentication state
   */
  getState(): AuthState {
    return { ...this.state };
  }

  /**
   * Get CSRF token from cookie
   */
  getCsrfToken(): string | null {
    return getCsrfTokenFromCookie();
  }

  /**
   * Get current user
   */
  getUser(): User | null {
    return this.state.user;
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    return this.state.isAuthenticated;
  }

  /**
   * Logout current user
   */
  async logout(): Promise<void> {
    try {
      const csrfToken = this.getCsrfToken();
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
      });
    } catch (error) {
      console.error('Logout error:', error);
    }

    this.setState({
      isAuthenticated: false,
      user: null,
      isLoading: false,
    });

    this.initialized = false;
  }

  /**
   * Login with username and password
   */
  async login(username: string, password: string): Promise<User> {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      const error = new Error(data.error || 'ログインに失敗しました');
      (error as Error & { code?: string }).code = data.code;
      throw error;
    }

    const data = await response.json();
    this.setState({
      isAuthenticated: true,
      user: data.user,
      isLoading: false,
    });
    this.initialized = true;

    return data.user;
  }

  /**
   * Change password for users with UPDATE_PASSWORD required action
   */
  async changePassword(
    username: string,
    currentPassword: string,
    newPassword: string
  ): Promise<User> {
    const response = await fetch('/api/auth/change-password', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, currentPassword, newPassword }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'パスワードの変更に失敗しました');
    }

    const data = await response.json();
    this.setState({
      isAuthenticated: true,
      user: data.user,
      isLoading: false,
    });
    this.initialized = true;

    return data.user;
  }

  /**
   * Subscribe to auth state changes
   */
  subscribe(listener: AuthListener): () => void {
    this.listeners.add(listener);
    // Immediately call with current state
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  private setState(newState: Partial<AuthState>): void {
    this.state = { ...this.state, ...newState };
    this.listeners.forEach(listener => listener(this.getState()));
  }
}

// Singleton instance
export const auth = new AuthManager();
