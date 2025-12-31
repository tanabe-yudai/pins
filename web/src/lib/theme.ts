/**
 * Theme Management
 * Dark mode toggle with system preference support
 */

export type Theme = 'light' | 'dark' | 'system';

const THEME_STORAGE_KEY = 'pin-deli-theme';

/**
 * Get the effective theme (resolved from 'system' if needed)
 */
function getEffectiveTheme(theme: Theme): 'light' | 'dark' {
  if (theme === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return theme;
}

/**
 * Apply theme to document
 */
function applyTheme(theme: Theme): void {
  const effectiveTheme = getEffectiveTheme(theme);
  document.documentElement.setAttribute('data-theme', effectiveTheme);

  // Update meta theme-color for mobile browsers
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) {
    metaThemeColor.setAttribute(
      'content',
      effectiveTheme === 'dark' ? '#111827' : '#ffffff'
    );
  }
}

/**
 * Get current theme from localStorage
 */
function getStoredTheme(): Theme {
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === 'light' || stored === 'dark' || stored === 'system') {
    return stored;
  }
  return 'system';
}

/**
 * Save theme to localStorage
 */
function saveTheme(theme: Theme): void {
  localStorage.setItem(THEME_STORAGE_KEY, theme);
}

/**
 * Initialize theme on page load
 */
export function initTheme(): void {
  const theme = getStoredTheme();
  applyTheme(theme);

  // Listen for system preference changes
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    const currentTheme = getStoredTheme();
    if (currentTheme === 'system') {
      applyTheme('system');
    }
  });
}

/**
 * Toggle between light and dark themes
 */
export function toggleTheme(): void {
  const currentTheme = getStoredTheme();
  const effectiveTheme = getEffectiveTheme(currentTheme);
  const newTheme: Theme = effectiveTheme === 'dark' ? 'light' : 'dark';

  setTheme(newTheme);
}

/**
 * Set specific theme
 */
export function setTheme(theme: Theme): void {
  saveTheme(theme);
  applyTheme(theme);
}

/**
 * Get current theme
 */
export function getCurrentTheme(): Theme {
  return getStoredTheme();
}

/**
 * Get effective theme (resolved from 'system')
 */
export function getCurrentEffectiveTheme(): 'light' | 'dark' {
  return getEffectiveTheme(getStoredTheme());
}
