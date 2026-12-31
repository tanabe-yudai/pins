/**
 * Authentication Guard
 * Protects pages that require authentication
 */
import { auth, User } from './auth';

const LOGIN_PAGE = '/login.html';
const REDIRECT_KEY = 'redirectAfterLogin';

/**
 * Show loading state during authentication check
 */
function showAuthLoading(): void {
  document.body.classList.add('auth-checking');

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

/**
 * Hide loading state after authentication check
 */
function hideAuthLoading(): void {
  document.body.classList.remove('auth-checking');
  document.querySelector('.auth-loading')?.remove();
}

/**
 * Go to the login page, and come back to the current page after login
 */
export function redirectToLogin(): void {
  sessionStorage.setItem(REDIRECT_KEY, window.location.href);
  window.location.href = LOGIN_PAGE;
}

/**
 * Go to the page that was open before login, or to the top page
 */
export function redirectAfterLogin(): void {
  const url = sessionStorage.getItem(REDIRECT_KEY) || '/';
  sessionStorage.removeItem(REDIRECT_KEY);
  window.location.href = url;
}

/**
 * Require authentication for the current page
 * @returns The authenticated user; rejects after redirecting to login if there is none
 */
export async function requireAuth(): Promise<User> {
  showAuthLoading();

  const user = await auth.loadUser();
  if (!user) {
    // Keep loading state during redirect (prevents flash)
    redirectToLogin();
    throw new Error('Redirect to login');
  }

  hideAuthLoading();
  return user;
}
