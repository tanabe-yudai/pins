/**
 * Authentication Guard
 * Protects pages that require authentication
 * Also ensures TMK is unlocked for encrypted data access
 */
import { auth, User } from './auth';
import { keyManager } from './keyManager';

export interface AuthGuardOptions {
  redirectTo?: string;
  requireKeys?: boolean;
}

/**
 * Show loading state during authentication check
 */
function showAuthLoading(): void {
  document.body.classList.add('auth-checking');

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
 * Show password unlock overlay for re-establishing TMK after page refresh
 * Returns when TMK is successfully unlocked
 */
function showUnlockOverlay(): Promise<void> {
  return new Promise<void>(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'auth-loading';
    overlay.style.cssText = `
      position: fixed; top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(0,0,0,0.8); display: flex; align-items: center;
      justify-content: center; z-index: 10000; padding: 1rem;
    `;

    const card = document.createElement('div');
    card.style.cssText = `
      background: white; border-radius: 12px; padding: 2rem;
      max-width: 400px; width: 100%; box-shadow: 0 20px 60px rgba(0,0,0,0.3);
    `;

    const title = document.createElement('h3');
    title.textContent = 'データアクセスの確認';
    title.style.cssText = 'margin: 0 0 0.5rem; color: #333;';
    card.appendChild(title);

    const desc = document.createElement('p');
    desc.textContent = 'セッションを継続するにはパスワードを入力してください。';
    desc.style.cssText = 'color: #666; margin-bottom: 1rem; font-size: 0.9rem;';
    card.appendChild(desc);

    const input = document.createElement('input');
    input.type = 'password';
    input.placeholder = 'パスワード';
    input.autocomplete = 'current-password';
    input.style.cssText = `
      width: 100%; padding: 0.75rem; border: 1px solid #ddd; border-radius: 8px;
      font-size: 1rem; margin-bottom: 0.5rem; box-sizing: border-box;
    `;
    card.appendChild(input);

    const errorDiv = document.createElement('div');
    errorDiv.style.cssText =
      'color: #e74c3c; font-size: 0.85rem; margin-bottom: 0.5rem; min-height: 1.2em;';
    card.appendChild(errorDiv);

    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display: flex; gap: 0.5rem;';

    const unlockBtn = document.createElement('button');
    unlockBtn.textContent = 'アンロック';
    unlockBtn.style.cssText = `
      flex: 1; padding: 0.75rem; border: none; border-radius: 8px;
      background: #3498db; color: white; font-size: 1rem; font-weight: 600;
      cursor: pointer;
    `;

    const logoutBtn = document.createElement('button');
    logoutBtn.textContent = 'ログアウト';
    logoutBtn.style.cssText = `
      padding: 0.75rem 1rem; border: 1px solid #ddd; border-radius: 8px;
      background: white; color: #666; font-size: 1rem; cursor: pointer;
    `;

    btnRow.appendChild(unlockBtn);
    btnRow.appendChild(logoutBtn);
    card.appendChild(btnRow);

    overlay.appendChild(card);
    document.body.appendChild(overlay);

    // Focus password input
    setTimeout(() => input.focus(), 100);

    async function handleUnlock(): Promise<void> {
      const password = input.value;
      if (!password) {
        errorDiv.textContent = 'パスワードを入力してください';
        return;
      }

      unlockBtn.disabled = true;
      unlockBtn.textContent = 'アンロック中...';
      errorDiv.textContent = '';

      try {
        await auth.unlockKeys(password);
        overlay.remove();
        resolve();
      } catch {
        errorDiv.textContent = 'パスワードが正しくありません';
        unlockBtn.disabled = false;
        unlockBtn.textContent = 'アンロック';
        input.value = '';
        input.focus();
      }
    }

    unlockBtn.addEventListener('click', handleUnlock);
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') handleUnlock();
    });

    logoutBtn.addEventListener('click', async () => {
      await auth.logout();
      window.location.href = '/login.html';
    });
  });
}

/**
 * Require authentication for the current page
 * Redirects to login if not authenticated
 * Prompts for password if TMK needs unlocking
 */
export async function requireAuth(options: AuthGuardOptions = {}): Promise<User> {
  const { redirectTo = '/login.html', requireKeys = true } = options;

  showAuthLoading();

  try {
    // Check tenant validity first
    const tenantRes = await fetch('/api/auth/tenant');
    if (!tenantRes.ok) {
      hideAuthLoading();
      window.location.href = '/404.html';
      throw new Error('Tenant not found');
    }

    await auth.initialize();
    const state = auth.getState();

    if (!state.isAuthenticated || !state.user) {
      sessionStorage.setItem('redirectAfterLogin', window.location.href);
      window.location.href = redirectTo;
      throw new Error('Redirect to login');
    }

    hideAuthLoading();

    // If TMK is not unlocked and keys are required, try session restore first
    if (requireKeys && !keyManager.isUnlocked() && !state.needsKeySetup) {
      const restored = await keyManager.restoreFromSession();
      if (!restored) {
        await showUnlockOverlay();
      }
    }

    return state.user;
  } catch (error) {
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
