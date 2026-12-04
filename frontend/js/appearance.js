(() => {
  const storageKey = 'smartSchoolTheme';
  const validThemes = new Set(['light', 'dark']);
  let theme = 'light';
  try {
    const saved = localStorage.getItem(storageKey);
    if (validThemes.has(saved)) theme = saved;
  } catch (_) {}

  function applyTheme(nextTheme) {
    theme = validThemes.has(nextTheme) ? nextTheme : 'light';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(storageKey, theme); } catch (_) {}
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      const label = button.querySelector('#theme-label');
      const icon = button.querySelector('.theme-icon');
      const darkMode = theme === 'dark';
      if (label) label.textContent = darkMode ? 'Clair' : 'Sombre';
      if (icon) icon.textContent = darkMode ? '☀' : '☾';
      button.setAttribute('aria-label', darkMode ? 'Activer le mode clair' : 'Activer le mode sombre');
    });
    const description = document.querySelector('#theme-description');
    if (description) description.textContent = theme === 'dark' ? 'Mode sombre activé' : 'Mode clair activé';
  }

  applyTheme(theme);
  document.addEventListener('click', event => {
    if (event.target.closest('[data-theme-toggle]')) applyTheme(theme === 'dark' ? 'light' : 'dark');
  });
  document.addEventListener('smart-school-set-theme', event => applyTheme(event.detail));
})();
