/**
 * Login Page Handler
 * Handles both login and password change flows
 */
import { auth } from '../lib/auth';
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
    redirectAfterLogin('/');
  } catch (error) {
    showError((error as Error).message);
    changePasswordBtn.disabled = false;
    changePasswordBtn.textContent = 'パスワードを変更してログイン';
  }
}

init().catch(console.error);
