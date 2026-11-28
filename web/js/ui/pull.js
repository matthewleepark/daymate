// Pull down to refresh, for the main screens on a phone.
//
// An app opened from the iPhone Home Screen has no browser refresh button, so
// this is the only way to say "show me the latest" by hand. (The plan also
// refreshes itself every minute; see sync.js.)

const TRIGGER = 72; // px of pull that counts
const MAX = 110;

export function initPull({ canPull, onRefresh }) {
  let startY = 0;
  let pulling = false;
  let distance = 0;
  let busy = false;
  let indicator = null;

  const ensureIndicator = () => {
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.className = 'pull-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      indicator.innerHTML = '<span class="pull-spinner"></span>';
      document.body.appendChild(indicator);
    }
    return indicator;
  };

  const set = (d) => {
    const el = ensureIndicator();
    el.style.setProperty('--pull', `${d}px`);
    el.classList.toggle('is-ready', d >= TRIGGER);
    el.classList.toggle('is-visible', d > 4);
  };

  document.addEventListener('touchstart', (e) => {
    if (busy || e.touches.length !== 1 || window.scrollY > 0 || !canPull()) return;
    if (e.target.closest('#sheet, .todo-row[data-swipe], input, textarea, select, .quick-menu')) return;
    startY = e.touches[0].clientY;
    pulling = true;
    distance = 0;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!pulling) return;
    const dy = e.touches[0].clientY - startY;
    if (dy <= 0 || window.scrollY > 0) {
      distance = 0;
      set(0);
      return;
    }
    // Resistance: the further you pull, the harder it gets.
    distance = Math.min(MAX, dy * 0.5);
    set(distance);
  }, { passive: true });

  const end = async () => {
    if (!pulling) return;
    pulling = false;
    if (distance < TRIGGER) {
      set(0);
      return;
    }
    busy = true;
    const el = ensureIndicator();
    el.classList.add('is-busy');
    set(TRIGGER);
    try {
      await Promise.all([onRefresh(), new Promise((r) => setTimeout(r, 450))]);
    } finally {
      el.classList.remove('is-busy');
      set(0);
      busy = false;
    }
  };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', end, { passive: true });
}
