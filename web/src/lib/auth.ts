/**
 * Authentication State Management
 * JWT-based authentication with CSRF double-submit cookie
 * Integrates with KeyManager for TMK unlock/clear
 */
import { keyManager } from './keyManager';
import type { WrappedKeyResponse } from '../types';

export interface User {
  sub: string;
  email: string;
  name: string | null;
}

export interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  isLoading: boolean;
  needsKeySetup: boolean;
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
    needsKeySetup: false,
  };

  private listeners: Set<AuthListener> = new Set();
  private initialized = false;
  private wrappedKey: WrappedKeyResponse | null = null;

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
        this.wrappedKey = data.wrappedKey || null;
        this.setState({
          isAuthenticated: true,
          user: data.user,
          isLoading: false,
          needsKeySetup: !data.wrappedKey,
        });
      } else {
        this.setState({
          isAuthenticated: false,
          user: null,
          isLoading: false,
          needsKeySetup: false,
        });
      }
    } catch (error) {
      console.error('Failed to initialize auth:', error);
      this.setState({
        isAuthenticated: false,
        user: null,
        isLoading: false,
        needsKeySetup: false,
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
   * Check if TMK setup is needed (first admin login)
   */
  needsKeySetup(): boolean {
    return this.state.needsKeySetup;
  }

  /**
   * Get the wrapped key data (for password change re-wrapping)
   */
  getWrappedKey(): WrappedKeyResponse | null {
    return this.wrappedKey;
  }

  /**
   * Logout current user
   */
  async logout(): Promise<void> {
    // Clear TMK from memory
    keyManager.clear();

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

    this.wrappedKey = null;
    this.setState({
      isAuthenticated: false,
      user: null,
      isLoading: false,
      needsKeySetup: false,
    });

    this.initialized = false;
  }

  /**
   * Login with username and password
   * Also handles TMK unlock if wrapped key exists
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
    this.wrappedKey = data.wrappedKey || null;

    // Unlock TMK if wrapped key exists
    if (this.wrappedKey) {
      try {
        await keyManager.unlockWithPassword(password, this.wrappedKey);
      } catch (err) {
        console.error('Failed to unlock TMK:', err);
        // Login succeeded but key unlock failed - user may need to recover
      }
    }

    this.setState({
      isAuthenticated: true,
      user: data.user,
      isLoading: false,
      needsKeySetup: !this.wrappedKey,
    });
    this.initialized = true;

    return data.user;
  }

  /**
   * Change password for users with UPDATE_PASSWORD required action
   * Also handles TMK re-wrapping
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
    this.wrappedKey = data.wrappedKey || null;

    // Re-wrap TMK with new password if we have the old wrapped key
    if (this.wrappedKey) {
      try {
        // First try to unlock with old password, then rewrap
        const oldWrappedKey = this.wrappedKey;
        const newWrappedKeyData = await keyManager.rewrapWithOldPassword(
          currentPassword,
          newPassword,
          oldWrappedKey
        );
        // Save re-wrapped key to server
        await keyManager.updateWrappedKeyOnServer(newWrappedKeyData);
        this.wrappedKey = newWrappedKeyData;
      } catch (err) {
        console.error('Failed to re-wrap TMK:', err);
        // Password changed but key re-wrap failed
      }
    }

    this.setState({
      isAuthenticated: true,
      user: data.user,
      isLoading: false,
      needsKeySetup: !this.wrappedKey,
    });
    this.initialized = true;

    return data.user;
  }

  /**
   * Unlock TMK for an already-authenticated session
   * Used when page is refreshed and TMK needs to be re-unlocked
   */
  async unlockKeys(password: string): Promise<void> {
    if (!this.wrappedKey) {
      throw new Error('ラップ済みキーがありません');
    }
    await keyManager.unlockWithPassword(password, this.wrappedKey);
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
