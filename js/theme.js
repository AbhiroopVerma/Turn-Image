/** The light and dark switch in the header, shared by every page. */

const BASE = { light: '#dde4e3', dark: '#213030' }; // --base in style.css

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = BASE[theme];
  const button = document.querySelector('#theme');
  const label = `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`;
  button.querySelector('use').setAttribute('href', theme === 'dark' ? '#i-sun' : '#i-moon');
  button.setAttribute('aria-label', label);
  button.title = label;
}

/** The theme itself is chosen by the inline script in each page's head. */
export function startTheme() {
  setTheme(document.documentElement.dataset.theme);
  document.querySelector('#theme').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(theme);
    try {
      localStorage.setItem('theme', theme);
    } catch {
      // Private windows can refuse storage; the choice then lasts for this visit.
    }
  });
}
