// Shared by the player page and the host page.
'use strict';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const EVENT = 'Ohio Grand Christmas Meet Quiz time';   // the title shown when any quiz opens
// Pictures live in maps/: names that start with m are drawn maps, the rest are flags.
const picSrc = (p) => `maps/${esc(p)}.${p[0] === 'm' ? 'svg' : 'png'}`, picCls = (p) => (p[0] === 'm' ? 'pic' : 'pic flag');
// A question, with its last word as letter tiles when it is a jumble. A _ is a missing letter; with the answer given, it is filled in.
const qText = (q, j, ans) => {
  const m = j && /^(.*) ([A-Z_]{3,20})$/.exec(q); if (!m) return esc(q);
  const left = [...(ans || '').toUpperCase().replace(/[^A-Z]/g, '')]; for (const c of m[2]) { const i = left.indexOf(c); if (i >= 0) left.splice(i, 1); }
  const tile = (c) => c !== '_' ? `<i>${c}</i>` : ans && left.length ? `<i class="found">${left.shift()}</i>` : '<i class="gap">_</i>';
  return `${esc(m[1])} <span class="jumble" style="--n:${m[2].length}">${[...m[2]].map(tile).join('')}</span>`;
};
const LETTER = ['A', 'B', 'C', 'D'], SHAPE = ['bird', 'fish', 'star', 'sun'];
const PATHS = [
  'M2 9c5-3 8-2 10 2 2-4 5-5 10-2-4 1-6 3-7 7l-3 5-3-5C8 12 6 10 2 9z',
  'M1 6l5 4c3-4 10-5 17 2-7 7-14 6-17 2l-5 4 2-6zM17 10.500a1.300 1.300 0 1 0 .01 0z',
  'M12 1l3.200 7.200 7.800.8-5.900 5.200 1.700 7.700L12 18l-6.800 3.900 1.700-7.700L1 9l7.800-.8z',
  'M12 7a5 5 0 1 0 .01 0zM11 0h2v5h-2zM11 19h2v5h-2zM0 11h5v2H0zM19 11h5v2h-5zM3 4.400L4.400 3l3.600 3.600L6.600 8zM16 17.400l1.400-1.400L21 19.600 19.600 21zM3 19.600L6.600 16 8 17.400 4.400 21zM16 6.600L19.600 3 21 4.400 17.400 8z',
];
const mark = (i) => `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" fill-rule="evenodd" d="${PATHS[i]}"/></svg>`;
// Every player flies a kite; the colours follow the order people arrived in.
const KITE = [['#e4572e', '#ffd166'], ['#2349a8', '#8fe0d0'], ['#7b2d6b', '#ff9eb5'], ['#0b6e69', '#f7c948'], ['#d61f69', '#ffe1a8'], ['#1d3557', '#f28c28'], ['#5a8f29', '#fff2b8'], ['#9b2226', '#94d2bd'], ['#3a0ca3', '#ffb703']];
function kite(no, size = 56) {
  const [a, b] = KITE[no % KITE.length], v = Math.floor(no / KITE.length) % 3;
  const inner = [`<path d="M30 2L56 34 30 34z" fill="${b}"/><path d="M4 34L30 34 30 78z" fill="${b}"/>`, `<path d="M4 34L56 34 30 78z" fill="${b}"/>`, `<path d="M30 14L46 34 30 60 14 34z" fill="${b}"/>`][v];
  return `<svg class="kite" width="${size}" height="${(size * 1.7).toFixed(1)}" viewBox="0 0 60 102" aria-hidden="true"><path d="M30 78c-9 6 8 9 0 14s4 7-2 10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M30 2L56 34 30 78 4 34z" fill="${a}"/>${inner}<path d="M30 2L56 34 30 78z" fill="#10263b" opacity=".12"/><path d="M30 86l-9-4v9zM30 86l9-4v9z" fill="${a}"/></svg>`;
}
const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');

// Keep the screen awake during a game where the browser allows it.
let lock = null, wantAwake = false;
async function awake(on) {
  wantAwake = on;
  try { if (on && !lock && navigator.wakeLock && !document.hidden) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } else if (!on && lock) { lock.release(); lock = null; } } catch {}
}
document.addEventListener('visibilitychange', () => { if (wantAwake) awake(true); });
const AS = (/[?&]as=(\w+)/.exec(location.search) || [])[1] || '';   // ?as=2 is a separate player in the same browser, for trying things out
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k + AS)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k + AS) : localStorage.setItem(k + AS, JSON.stringify(v)); } catch {} } };
