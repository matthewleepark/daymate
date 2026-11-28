// Swipe a reminder: toward the end of the line to finish it, toward the start
// to move it to tomorrow. (Right and left in English; mirrored in right-to-left
// languages.)
//
// Rules that keep it from getting in the way:
//   - Only rows marked data-swipe react, and only to touch or pen.
//   - Nothing happens until the finger has clearly moved sideways (12px, and
//     more sideways than up or down), so scrolling the list stays normal.
//   - A short swipe snaps back. Past the threshold the row slides away and the
//     action runs, with the usual Undo.
//   - Every swipe has a button that does the same thing (the circle, and
//     "Move to tomorrow" in the item sheet), for people who don't swipe.

const START = 12; // px before we decide it is a swipe
const MIN_ACTION = 90; // px, or 35% of the row, whichever is smaller

let onDoneCb = null;
let onSnoozeCb = null;
let lastSwipeEnd = 0;

function buzz() {
  try {
    navigator.vibrate?.(12);
  } catch {
    // Not supported (iPhone): the movement is the feedback.
  }
}

export function initSwipe({ onDone, onSnooze }) {
  onDoneCb = onDone;
  onSnoozeCb = onSnooze;
  document.addEventListener('pointerdown', onDown, { passive: true });
  // Swallow the click a finished drag produces, so the item sheet doesn't open.
  document.addEventListener('click', (c) => {
    if (Date.now() - lastSwipeEnd < 400) {
      c.stopPropagation();
      c.preventDefault();
    }
  }, true);
}

function onDown(e) {
  if (e.pointerType === 'mouse' || e.button !== 0) return;
  const row = e.target.closest('.todo-row[data-swipe]');
  if (!row || row.classList.contains('swiping-out')) return;
  const rtl = document.documentElement.dir === 'rtl';
  const startX = e.clientX;
  const startY = e.clientY;
  const width = row.offsetWidth;
  const threshold = Math.min(MIN_ACTION, width * 0.35);
  const canSnooze = row.hasAttribute('data-snooze');
  let mode = 'wait'; // 'wait' | 'swipe' | 'scroll'
  let dx = 0;
  let armed = null;

  const move = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    const mx = ev.clientX - startX;
    const my = ev.clientY - startY;
    if (mode === 'wait') {
      if (Math.abs(my) > START && Math.abs(my) > Math.abs(mx)) {
        mode = 'scroll';
        return cleanup();
      }
      if (Math.abs(mx) < START || Math.abs(mx) < Math.abs(my) * 1.2) return;
      mode = 'swipe';
      row.classList.add('is-swiping');
      try {
        row.setPointerCapture(ev.pointerId);
      } catch {
        // fine without capture
      }
    }
    // "Forward" (toward the end of the line) finishes; "back" snoozes.
    let forward = rtl ? -mx : mx;
    if (forward < 0 && !canSnooze) forward = Math.max(forward, -24); // a little give, then resist
    dx = rtl ? -forward : forward;
    const side = forward > 0 ? 'done' : 'snooze';
    row.dataset.side = side;
    row.style.setProperty('--dx', `${dx}px`);
    const nowArmed = Math.abs(forward) >= threshold && (side === 'done' || canSnooze) ? side : null;
    if (nowArmed !== armed) {
      armed = nowArmed;
      row.classList.toggle('is-armed', Boolean(armed));
      if (armed) buzz();
    }
  };

  const up = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    cleanup();
    if (mode !== 'swipe') return;
    lastSwipeEnd = Date.now();
    row.classList.remove('is-swiping');
    if (armed) {
      const side = armed;
      row.classList.add('swiping-out');
      row.style.setProperty('--dx', `${(dx > 0 ? 1 : -1) * (width + 40)}px`);
      const { id, date } = row.dataset;
      setTimeout(() => {
        if (side === 'done') onDoneCb?.(id, date || null, row);
        else onSnoozeCb?.(id, date || null, row);
      }, 220);
    } else {
      row.style.setProperty('--dx', '0px');
      setTimeout(() => {
        row.classList.remove('is-armed');
        delete row.dataset.side;
      }, 200);
    }
  };

  function cleanup() {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
  }

  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}
