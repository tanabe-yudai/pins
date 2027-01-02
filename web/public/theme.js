// Dark theme before the page is drawn, so that it does not flash white. Outside the page,
// because the Content Security Policy allows no inline scripts (see src/lib/theme.ts)
(function () {
  var t = localStorage.getItem('pins-theme');
  var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (t === 'dark' || (t === 'system' && prefersDark) || (!t && prefersDark)) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
})();
