/**
 * Login Page Handler
 * The login itself happens at the IdP; the API redirects back here afterwards
 */
import { auth } from '../lib/auth';
import { redirectAfterLogin } from '../lib/authGuard';
import { API_BASE_URL, initSiteTitle } from '../lib/config';
import { renderIcons } from '../lib/icons';
import { initTheme, toggleTheme } from '../lib/theme';
import { getElementById } from '../lib/utils';

function showError(message: string): void {
  const errorMessage = getElementById('errorMessage');
  errorMessage.textContent = message;
  errorMessage.classList.add('show');
}

/** Name the IdP on the login button */
async function initLoginButton(): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/auth/oidc/status`);
  if (!response.ok) return;

  const { providerName } = await response.json();
  getElementById('loginBtn').textContent = `${providerName}でログイン`;
}

async function init(): Promise<void> {
  initTheme();
  renderIcons();
  initSiteTitle('ログイン');
  getElementById('themeToggle').addEventListener('click', toggleTheme);

  // The API reports a failed login in the URL
  const error = new URLSearchParams(window.location.search).get('error');
  if (error) {
    showError(error);
    window.history.replaceState({}, '', window.location.pathname);
  }

  // Also the way back after a successful login
  if (await auth.loadUser()) {
    redirectAfterLogin();
    return;
  }

  await initLoginButton();
}

init().catch(console.error);
