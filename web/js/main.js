// Entry point: load settings, connect to the right storage, start the app.

import { store } from './store.js';
import { initI18n } from './i18n.js';
import { startApp } from './app.js';

document.documentElement.dataset.text = store.prefs.textSize || 'regular';
initI18n(store.prefs.lang);
await store.init();
startApp();

// Lets Daymate open offline and be added to the home screen.
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
