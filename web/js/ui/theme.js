// Light and dark. "Auto" follows the phone's own setting.
//
// The colors live in css/styles.css as tokens; dark mode redefines them.
// Here we only set data-theme on <html> and keep the browser's address bar
// and the iPhone status bar the same color as the page.

const COLORS = { light: '#F6F3EC', dark: '#171B18' };
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
let preference = 'auto';
let override = null; // the kitchen display can go dark at night for a while

export function resolvedTheme() {
  if (override) return override;
  if (preference === 'light' || preference === 'dark') return preference;
  return media?.matches ? 'dark' : 'light';
}

function paint() {
  const root = document.documentElement;
  const chosen = override || (preference === 'auto' ? null : preference);
  if (chosen) root.dataset.theme = chosen;
  else delete root.dataset.theme;
  const color = COLORS[resolvedTheme()];
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = color;
}

/** pref: 'auto' | 'light' | 'dark' */
export function applyTheme(pref = 'auto') {
  preference = ['light', 'dark'].includes(pref) ? pref : 'auto';
  paint();
}

/** Force a theme for a while (null to go back to the person's choice). */
export function overrideTheme(theme) {
  override = theme === 'light' || theme === 'dark' ? theme : null;
  paint();
}

media?.addEventListener?.('change', () => paint());
