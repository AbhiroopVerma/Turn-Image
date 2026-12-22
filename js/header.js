/** The glass buttons in the header, shared by every page. */

import { makeLiquid } from './glass.js';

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

export function startHeader() {
  startTheme();
  for (const droplet of document.querySelectorAll('.droplet')) {
    makeLiquid(droplet.querySelector('.glass'), { rim: 16, bend: 26 });
    droplet.addEventListener('pointermove', (event) => {
      const { left, top } = droplet.getBoundingClientRect();
      droplet.style.setProperty('--x', `${event.clientX - left}px`);
      droplet.style.setProperty('--y', `${event.clientY - top}px`);
    });
  }
}

/** The theme itself is chosen by the inline script in each page's head. */
function startTheme() {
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
