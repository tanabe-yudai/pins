/**
 * 404 Page - Tenant Not Found
 * Standalone page with no auth or API dependencies
 */
import { initTheme, toggleTheme } from '../lib/theme';

function init(): void {
  initTheme();

  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }
}

init();
