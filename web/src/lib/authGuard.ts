/**
 * Authentication Guard
 * Protects pages that require authentication
 */
import { auth, User } from './auth';

export interface AuthGuardOptions {
  redirectTo?: string;
}

/**
 * Show loading state during authentication check
 */
function showAuthLoading(): void {
  document.body.classList.add('auth-checking');

  // Add loading overlay if not exists
  if (!document.querySelector('.auth-loading')) {
    const overlay = document.createElement('div');
    overlay.className = 'auth-loading';

    const spinner = document.createElement('div');
    spinner.className = 'spinner';
    overlay.appendChild(spinner);

    const text = document.createElement('div');
    text.className = 'auth-loading-text';
    text.textContent = '認証確認中...';
    overlay.appendChild(text);

    document.body.appendChild(overlay);
  }
}

/**
 * Hide loading state after authentication check
 */
function hideAuthLoading(): void {
  document.body.classList.remove('auth-checking');
  const overlay = document.querySelector('.auth-loading');
  if (overlay) {
    overlay.remove();
  }
}

/**
 * Require authentication for the current page
 * Redirects to login if not authenticated
 * @returns The authenticated user or throws
 */
export async function requireAuth(options: AuthGuardOptions = {}): Promise<User> {
  const { redirectTo = '/login.html' } = options;

  // Show loading immediately
  showAuthLoading();

  try {
    await auth.initialize();
    const state = auth.getState();

    if (!state.isAuthenticated || !state.user) {
      // Save current URL for redirect after login
      sessionStorage.setItem('redirectAfterLogin', window.location.href);
      window.location.href = redirectTo;
      // Keep loading state during redirect
      throw new Error('Redirect to login');
    }

    // Auth successful, hide loading
    hideAuthLoading();
    return state.user;
  } catch (error) {
    // Don't hide loading on redirect (prevents flash)
    if ((error as Error).message !== 'Redirect to login') {
      hideAuthLoading();
    }
    throw error;
  }
}

/**
 * Check if user is authenticated without redirecting
 */
export async function checkAuth(): Promise<User | null> {
  await auth.initialize();
  const state = auth.getState();
  return state.isAuthenticated ? state.user : null;
}

/**
 * Get the redirect URL saved before login
 */
export function getRedirectAfterLogin(): string {
  return sessionStorage.getItem('redirectAfterLogin') || '/';
}

/**
 * Clear the redirect URL after using it
 */
export function clearRedirectAfterLogin(): void {
  sessionStorage.removeItem('redirectAfterLogin');
}

/**
 * Redirect to saved URL or default after login
 */
export function redirectAfterLogin(defaultUrl: string = '/'): void {
  const redirectUrl = getRedirectAfterLogin();
  clearRedirectAfterLogin();
  window.location.href = redirectUrl || defaultUrl;
}
