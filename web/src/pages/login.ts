/**
 * Login Page Handler
 * Handles login, password change, and TMK initial setup flows
 */
import { auth } from '../lib/auth';
import { keyManager } from '../lib/keyManager';
import { redirectAfterLogin, checkAuth } from '../lib/authGuard';
import { initTheme, toggleTheme } from '../lib/theme';
import { initSiteTitle } from '../lib/config';

// Stored credentials from failed login attempt (needed for password change)
let pendingUsername = '';
let pendingPassword = '';

async function init(): Promise<void> {
  initTheme();
  initSiteTitle('ログイン');

  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }

  // Verify tenant exists before showing login form
  const tenantValid = await checkTenant();
  if (!tenantValid) return;

  // If already logged in, redirect
  const user = await checkAuth();
  if (user) {
    redirectAfterLogin('/');
    return;
  }

  // Check for error message from URL
  const urlParams = new URLSearchParams(window.location.search);
  const errorFromUrl = urlParams.get('error');
  if (errorFromUrl) {
    showError(errorFromUrl);
    window.history.replaceState({}, '', window.location.pathname);
  }

  // Setup login form
  const loginForm = document.getElementById('loginForm') as HTMLFormElement;
  loginForm?.addEventListener('submit', handleLogin);

  // Setup password change form
  const changePasswordForm = document.getElementById('changePasswordForm') as HTMLFormElement;
  changePasswordForm?.addEventListener('submit', handleChangePassword);

  const backToLoginBtn = document.getElementById('backToLoginBtn');
  backToLoginBtn?.addEventListener('click', showLoginForm);
}

async function checkTenant(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/tenant');
    if (!res.ok) {
      window.location.href = '/404.html';
      return false;
    }
    return true;
  } catch {
    window.location.href = '/404.html';
    return false;
  }
}

function showError(message: string): void {
  const errorMessage = document.getElementById('errorMessage') as HTMLDivElement;
  errorMessage.textContent = message;
  errorMessage.classList.add('show');
}

function hideError(): void {
  const errorMessage = document.getElementById('errorMessage') as HTMLDivElement;
  errorMessage.classList.remove('show');
}

function showChangePasswordForm(): void {
  const loginForm = document.getElementById('loginForm') as HTMLFormElement;
  const changePasswordForm = document.getElementById('changePasswordForm') as HTMLFormElement;
  const authHeader = document.querySelector('.auth-header h2') as HTMLElement;

  loginForm.style.display = 'none';
  changePasswordForm.style.display = 'block';
  authHeader.textContent = 'パスワード変更';
  hideError();

  (document.getElementById('newPassword') as HTMLInputElement)?.focus();
}

function showLoginForm(): void {
  const loginForm = document.getElementById('loginForm') as HTMLFormElement;
  const changePasswordForm = document.getElementById('changePasswordForm') as HTMLFormElement;
  const authHeader = document.querySelector('.auth-header h2') as HTMLElement;

  changePasswordForm.style.display = 'none';
  loginForm.style.display = 'block';
  authHeader.textContent = 'ログイン';
  hideError();

  pendingUsername = '';
  pendingPassword = '';
}

/**
 * Show recovery phrase modal for first-time TMK setup
 * Uses safe DOM methods (no innerHTML) to prevent XSS
 */
function showRecoveryPhraseModal(recoveryPhrase: string): Promise<void> {
  return new Promise<void>(resolve => {
    // Create modal overlay
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(0,0,0,0.7); display: flex; align-items: center;
      justify-content: center; z-index: 10000; padding: 1rem;
    `;

    const modal = document.createElement('div');
    modal.style.cssText = `
      background: var(--color-bg-primary, white); border-radius: 12px; padding: 2rem;
      max-width: 500px; width: 100%; box-shadow: 0 20px 60px rgba(0,0,0,0.3);
    `;

    // Title
    const title = document.createElement('h2');
    title.textContent = 'リカバリーフレーズ';
    title.style.cssText = 'margin: 0 0 1rem; color: var(--color-error, #e74c3c);';
    modal.appendChild(title);

    // Description
    const desc = document.createElement('p');
    desc.style.cssText = 'color: var(--color-text-secondary, #555); margin-bottom: 1rem;';
    desc.textContent =
      'このリカバリーフレーズは、全員がパスワードを忘れた場合にデータを復元する唯一の手段です。安全な場所に保管してください。';
    modal.appendChild(desc);

    // Warning
    const warning = document.createElement('p');
    warning.style.cssText =
      'color: var(--color-error, #e74c3c); font-weight: bold; margin-bottom: 1rem;';
    warning.textContent = 'このフレーズは今回限り表示されます。二度と表示できません。';
    modal.appendChild(warning);

    // Recovery phrase display
    const phraseBox = document.createElement('div');
    phraseBox.style.cssText = `
      background: var(--color-bg-tertiary, #f3f4f6);
      border: 2px solid var(--color-border-secondary, #d1d5db);
      border-radius: 8px;
      padding: 1.25rem;
      font-size: 1.25rem;
      line-height: 2;
      letter-spacing: 0.05em;
      word-break: keep-all;
      word-wrap: break-word;
      margin-bottom: 1.5rem;
      user-select: all;
      color: var(--color-text-primary, #111827);
    `;
    phraseBox.textContent = recoveryPhrase;
    modal.appendChild(phraseBox);

    // Checkbox label
    const label = document.createElement('label');
    label.style.cssText =
      'display: flex; align-items: center; gap: 0.5rem; margin-bottom: 1rem; cursor: pointer;';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';

    const labelText = document.createElement('span');
    labelText.textContent = 'リカバリーフレーズを安全に保管しました';
    labelText.style.color = 'var(--color-text-primary, #333)';

    label.appendChild(checkbox);
    label.appendChild(labelText);
    modal.appendChild(label);

    // Continue button
    const doneBtn = document.createElement('button');
    doneBtn.textContent = '続行';
    doneBtn.disabled = true;
    doneBtn.style.cssText = `
      width: 100%; padding: 0.75rem; border: none; border-radius: 8px;
      background: var(--color-text-tertiary, #ccc); color: var(--color-text-inverse, white);
      font-size: 1rem; font-weight: 600; cursor: not-allowed;
    `;

    checkbox.addEventListener('change', () => {
      doneBtn.disabled = !checkbox.checked;
      doneBtn.style.background = checkbox.checked
        ? 'var(--color-success, #2ecc71)'
        : 'var(--color-text-tertiary, #ccc)';
      doneBtn.style.cursor = checkbox.checked ? 'pointer' : 'not-allowed';
    });

    doneBtn.addEventListener('click', () => {
      if (checkbox.checked) {
        document.body.removeChild(overlay);
        resolve();
      }
    });

    modal.appendChild(doneBtn);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
  });
}

async function handleLogin(e: Event): Promise<void> {
  e.preventDefault();
  hideError();

  const username = (document.getElementById('username') as HTMLInputElement).value;
  const password = (document.getElementById('password') as HTMLInputElement).value;
  const loginBtn = document.getElementById('loginBtn') as HTMLButtonElement;

  loginBtn.disabled = true;
  loginBtn.textContent = 'ログイン中...';

  try {
    await auth.login(username, password);

    // Check if TMK setup is needed (first admin login)
    if (auth.needsKeySetup()) {
      loginBtn.textContent = '暗号鍵をセットアップ中...';

      const setupResult = await keyManager.setupTenantKey(password);

      // Save wrapped keys to server
      await keyManager.saveWrappedKeyToServer(setupResult.wrappedKeyData);
      await keyManager.saveRecoveryKeyToServer(setupResult.recoveryWrappedKeyData);

      // Show recovery phrase (must be saved by user)
      await showRecoveryPhraseModal(setupResult.recoveryPhrase);
    }

    redirectAfterLogin('/');
  } catch (error) {
    const err = error as Error & { code?: string };

    if (err.code === 'PASSWORD_CHANGE_REQUIRED') {
      pendingUsername = username;
      pendingPassword = password;
      showChangePasswordForm();
    } else {
      showError(err.message);
    }

    loginBtn.disabled = false;
    loginBtn.textContent = 'ログイン';
  }
}

async function handleChangePassword(e: Event): Promise<void> {
  e.preventDefault();
  hideError();

  const newPassword = (document.getElementById('newPassword') as HTMLInputElement).value;
  const confirmPassword = (document.getElementById('confirmPassword') as HTMLInputElement).value;
  const changePasswordBtn = document.getElementById('changePasswordBtn') as HTMLButtonElement;

  if (newPassword !== confirmPassword) {
    showError('パスワードが一致しません');
    return;
  }

  if (newPassword.length < 8) {
    showError('パスワードは8文字以上で入力してください');
    return;
  }

  if (newPassword === pendingPassword) {
    showError('現在のパスワードと異なるパスワードを入力してください');
    return;
  }

  changePasswordBtn.disabled = true;
  changePasswordBtn.textContent = 'パスワード変更中...';

  try {
    await auth.changePassword(pendingUsername, pendingPassword, newPassword);

    // Check if TMK setup is needed after password change
    if (auth.needsKeySetup()) {
      changePasswordBtn.textContent = '暗号鍵をセットアップ中...';

      const setupResult = await keyManager.setupTenantKey(newPassword);
      await keyManager.saveWrappedKeyToServer(setupResult.wrappedKeyData);
      await keyManager.saveRecoveryKeyToServer(setupResult.recoveryWrappedKeyData);
      await showRecoveryPhraseModal(setupResult.recoveryPhrase);
    }

    redirectAfterLogin('/');
  } catch (error) {
    showError((error as Error).message);
    changePasswordBtn.disabled = false;
    changePasswordBtn.textContent = 'パスワードを変更してログイン';
  }
}

init().catch(console.error);
