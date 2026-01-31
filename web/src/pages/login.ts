/**
 * Login Page Handler
 */
import { auth } from '../lib/auth';
import { redirectAfterLogin, checkAuth } from '../lib/authGuard';
import { initTheme, toggleTheme } from '../lib/theme';
import { initSiteTitle, APP_LABELS } from '../lib/config';

async function init(): Promise<void> {
  initTheme();
  initSiteTitle();

  // Setup theme toggle
  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }

  // Set login description with site title
  const loginDescription = document.getElementById('loginDescription');
  if (loginDescription) {
    loginDescription.textContent = `${APP_LABELS.siteTitle}にログインしてください`;
  }

  // If already logged in, redirect
  const user = await checkAuth();
  if (user) {
    redirectAfterLogin('/');
    return;
  }

  // Check for error message from URL (e.g., from OIDC callback rejection)
  const urlParams = new URLSearchParams(window.location.search);
  const errorFromUrl = urlParams.get('error');
  if (errorFromUrl) {
    const errorMessage = document.getElementById('errorMessage') as HTMLDivElement;
    errorMessage.textContent = errorFromUrl;
    errorMessage.classList.add('show');
    // Clean up URL
    window.history.replaceState({}, '', window.location.pathname);
  }

  // Setup OIDC login button
  const oidcLoginBtn = document.getElementById('oidcLoginBtn');
  oidcLoginBtn?.addEventListener('click', () => {
    auth.startOidcLogin();
  });
}

init().catch(console.error);
