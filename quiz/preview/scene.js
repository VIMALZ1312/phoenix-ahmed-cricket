// The moving background: a winter night with falling snow, sprinkles, a string of lights and a small village.
// It only draws behind the page. It never touches the game or the quizzes.
'use strict';
window.scene = (() => {
  const none = { burst() {} }, box = document.createElement('div'); box.id = 'scene'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<canvas></canvas><i class="aur a"></i><i class="aur b"></i><canvas></canvas>'; document.body.prepend(box);
  const [backEl, snowEl] = box.querySelectorAll('canvas'); let bg, cx;
  try { bg = backEl.getContext('2d'); cx = snowEl.getContext('2d'); } catch {}
  if (!bg || !cx) return none;
  const still = matchMedia('(prefers-reduced-motion:reduce)'), TAU = Math.PI * 2, R = Math.random;
  const COL = ['#ffcf5c', '#ff5d52', '#46d08a', '#ffffff', '#ff9ec2'], BULB = ['#ffcf5c', '#ff5d52', '#46d08a', '#7cc0ff'];
  let W = 0, H = 0, D = 1, u = 10, small = false, flakes = [], bits = [], stars = [], bulbs = [], tree = [], last = 0, slow = 0, seen = 0, ease = 1, wind = 0;

  /* ---------- little pictures drawn once and reused ---------- */
  const sprite = (s, f) => { const c = document.createElement('canvas'); c.width = c.height = s; f(c.getContext('2d'), s / 2); return c; };
  const glow = (rgb, mid = 0.35) => sprite(64, (c, r) => { const g = c.createRadialGradient(r, r, 0, r, r, r); g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(mid, `rgba(${rgb},.55)`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
  const dot = glow('255,255,255', 0.5), soft = sprite(96, (c, r) => { const g = c.createRadialGradient(r, r, 0, r, r, r); g.addColorStop(0, 'rgba(226,240,255,.5)'); g.addColorStop(0.7, 'rgba(226,240,255,.32)'); g.addColorStop(1, 'rgba(226,240,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 96, 96); });
  const crystal = sprite(96, (c, r) => {
    c.translate(r, r); c.strokeStyle = '#eef7ff'; c.lineCap = 'round';
    for (let i = 0; i < 6; i++) { c.lineWidth = 4; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -40); c.stroke(); c.lineWidth = 3; for (const [y, l] of [[-16, 8], [-27, 11]]) { c.beginPath(); c.moveTo(-l, y - l * 0.8); c.lineTo(0, y); c.lineTo(l, y - l * 0.8); c.stroke(); } c.rotate(TAU / 6); }
  });
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(','), halo = Object.fromEntries(BULB.map((c) => [c, glow(rgb(c), 0.22)]));

  /* ---------- the still part: sky, moon, hills, trees, village ---------- */
  let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  function pine(x, y, h, dark, snow) {
    const w = h * 0.44; bg.fillStyle = dark; bg.fillRect(x - h * 0.03, y - h * 0.1, h * 0.06, h * 0.12);
    for (let i = 0; i < 4; i++) {
      const top = y - h + i * h * 0.2, bot = top + h * 0.36, hw = (w / 2) * (0.42 + i * 0.2);
      bg.fillStyle = dark; bg.beginPath(); bg.moveTo(x, top); bg.quadraticCurveTo(x + hw * 0.35, bot - h * 0.12, x + hw, bot); bg.quadraticCurveTo(x, bot + h * 0.035, x - hw, bot); bg.quadraticCurveTo(x - hw * 0.35, bot - h * 0.12, x, top); bg.fill();
      bg.fillStyle = snow; bg.beginPath(); bg.moveTo(x, top); bg.quadraticCurveTo(x - hw * 0.35, bot - h * 0.12, x - hw, bot); bg.quadraticCurveTo(x - hw * 0.42, bot - h * 0.045, x - hw * 0.12, bot - h * 0.09); bg.quadraticCurveTo(x - hw * 0.02, top + h * 0.12, x, top); bg.fill();
    }
  }
  function ridge(base, amp, k, ph) { return (x) => base + Math.sin(x * k + ph) * amp + Math.sin(x * k * 2.3 + ph * 1.7) * amp * 0.35; }
  function hill(f, a, b) {
    const g = bg.createLinearGradient(0, H * 0.7, 0, H); g.addColorStop(0, a); g.addColorStop(1, b);
    bg.beginPath(); bg.moveTo(0, H + 2); for (let x = 0; x <= W + 8; x += 8) bg.lineTo(x, f(x)); bg.lineTo(W + 8, H + 2); bg.fillStyle = g; bg.fill();
    bg.beginPath(); for (let x = 0; x <= W + 8; x += 8) bg.lineTo(x, f(x)); bg.strokeStyle = 'rgba(190,220,255,.28)'; bg.lineWidth = Math.max(1.5, u * 0.16); bg.stroke();
  }
  function house(x, y, s, flip) {
    bg.save(); bg.translate(x, y); bg.scale(flip ? -s : s, s);
    const w = bg.createRadialGradient(0, -8, 2, 0, -8, 46); w.addColorStop(0, 'rgba(255,190,96,.42)'); w.addColorStop(1, 'rgba(255,190,96,0)'); bg.fillStyle = w; bg.fillRect(-50, -56, 100, 90);
    bg.fillStyle = '#0d1f3f'; bg.fillRect(-15, -17, 30, 21); bg.fillRect(6, -35, 5, 12);
    bg.fillStyle = '#b9d2ee'; bg.beginPath(); bg.moveTo(-19, -16); bg.quadraticCurveTo(-8, -25, 0, -33); bg.quadraticCurveTo(8, -25, 19, -16); bg.quadraticCurveTo(10, -14, 0, -17); bg.quadraticCurveTo(-10, -14, -19, -16); bg.fill(); bg.fillRect(5, -37, 7, 3);
    bg.fillStyle = '#ffc868'; bg.fillRect(-10, -11, 7, 7); bg.fillRect(4, -11, 7, 7); bg.fillStyle = '#0d1f3f'; bg.fillRect(-7, -11, 1, 7); bg.fillRect(7, -11, 1, 7);
    bg.restore();
  }
  function paint() {
    seed = 11; stars = []; bulbs = []; tree = [];
    let g = bg.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#060f2b'); g.addColorStop(0.42, '#0f2a57'); g.addColorStop(0.74, '#235284'); g.addColorStop(1, '#2d6192'); bg.fillStyle = g; bg.fillRect(0, 0, W, H);
    for (let i = 0; i < (small ? 70 : 190); i++) { const x = rnd() * W, y = rnd() * H * 0.66, r = 0.5 + rnd() * 1.1; bg.globalAlpha = 0.25 + rnd() * 0.5; bg.fillStyle = '#fff'; bg.beginPath(); bg.arc(x, y, r, 0, TAU); bg.fill(); if (i % 4 === 0) stars.push({ x, y, r: r * 7, p: rnd() * TAU, s: 0.6 + rnd() * 1.6 }); }
    bg.globalAlpha = 1;
    if (!small) { // the moon stays out of the way of the words
      const x = W * 0.945, y = H * 0.33, r = u * 2.1; g = bg.createRadialGradient(x, y, r * 0.6, x, y, r * 5); g.addColorStop(0, 'rgba(214,232,255,.28)'); g.addColorStop(1, 'rgba(214,232,255,0)'); bg.fillStyle = g; bg.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
      g = bg.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r); g.addColorStop(0, '#fffdf2'); g.addColorStop(1, '#d9e6f7'); bg.fillStyle = g; bg.beginPath(); bg.arc(x, y, r, 0, TAU); bg.fill();
    }
    const k = TAU / Math.max(W, 700), s = small ? 0.62 : Math.min(W / 1500, H / 850), far = ridge(H * 0.765, H * 0.028, k * 1.3, 0.6), mid = ridge(H * 0.835, H * 0.026, k * 1.1, 2.5), near = ridge(H * 0.925, H * 0.02, k * 0.8, 4.4);
    hill(far, '#1c4272', '#1a3c69'); for (let x = 6 * s; x < W; x += (13 + rnd() * 34) * s) pine(x, far(x) + 4 * s, (26 + rnd() * 30) * s, '#12305a', '#335f92');
    hill(mid, '#234d80', '#1e4474');
    for (const [q, z] of small ? [[0.24, 1.3], [0.7, 1.15]] : [[0.17, 1.35], [0.235, 1.1], [0.31, 1.3], [0.655, 1.15], [0.72, 1.4], [0.79, 1.1]]) house(W * q, mid(W * q) + 5 * s, z * s * 1.15, q > 0.5);
    for (let x = 0; x < W; x += (40 + rnd() * 90) * s) { const q = x / W; if (small ? (Math.abs(q - 0.24) > 0.09 && Math.abs(q - 0.7) > 0.09) : ((q < 0.135 || q > 0.345) && (q < 0.62 || q > 0.825))) pine(x, mid(x) + 8 * s, (56 + rnd() * 46) * s, '#0f2a50', '#47749f'); }
    hill(near, '#2c5b8e', '#24507f');
    for (const q of small ? [0.93] : [0.015, 0.05, 0.965, 0.992]) pine(W * q, near(W * q) + 14 * s, (120 + rnd() * 60) * s, '#0b2144', '#5b88b2');
    const tx = W * (small ? 0.1 : 0.095), ty = near(tx) + 12 * s, th = (small ? 150 : 190) * s; pine(tx, ty, th, '#0c3338', '#5f93a8');   // the village tree, with lights on it
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3 + i; j++) { const hw = th * 0.22 * (0.42 + i * 0.2) * 0.8; tree.push({ x: tx - hw + (2 * hw * (j + 0.5)) / (3 + i), y: ty - th + i * th * 0.2 + th * 0.28 - Math.abs(j - (2 + i) / 2) * -th * 0.012, c: BULB[(i + j) % 4], p: rnd() * TAU, r: 9 * s }); }
    tree.push({ x: tx, y: ty - th, c: BULB[0], p: 0, r: 26 * s });
    // the string of lights along the top edge
    const n = Math.max(2, Math.round(W / (small ? 190 : 330))), step = W / n, sag = small ? 11 : u * 1.05, at = (x) => { const t = (x % step) / step; return 2 + sag * 4 * t * (1 - t); };
    bg.strokeStyle = '#4d6a94'; bg.lineWidth = Math.max(1.3, u * 0.1); bg.beginPath(); for (let x = 0; x <= W; x += 4) bg.lineTo(x, at(x)); bg.stroke();
    const gap = step / Math.round(step / (small ? 27 : u * 2.5)), r = small ? 3.4 : u * 0.32; let i = 0;
    for (let x = gap / 2; x < W; x += gap) { const y = at(x) + r * 1.5, c = BULB[i % 4]; bg.fillStyle = '#04102a'; bg.fillRect(x - r * 0.45, y - r * 1.7, r * 0.9, r * 0.9); bg.fillStyle = c; bg.beginPath(); bg.ellipse(x, y, r * 0.8, r * 1.15, 0, 0, TAU); bg.fill(); bulbs.push({ x, y, c, p: i++ * 1.7, r: r * 4.4 }); }
  }

  /* ---------- the moving part ---------- */
  // z is how near a flake is: near ones are larger, faster and softer
  const flake = (any) => { const v = R(), z = v < 0.55 ? 0.25 + R() * 0.25 : v < 0.9 ? 0.55 + R() * 0.3 : 1 + R() * 0.7; return { x: R() * W * 1.2 - W * 0.1, y: any ? R() * H : -30 - R() * 40, z, k: z >= 1 ? (R() < 0.45 ? 2 : 1) : 0, r: (z >= 1 ? 5 + z * 5 : 1.6 + z * 4.2) * (small ? 0.72 : Math.max(0.8, u / 14)), v: (26 + z * 62) * (small ? 0.75 : H / 900), p: R() * TAU, s: 0.4 + R() * 0.9, a: R() * TAU, w: (R() - 0.5) * 0.9 }; };
  const bit = (any) => ({ x: R() * W, y: any ? R() * H : -12, vx: 0, vy: 0, g: 0, c: COL[(R() * COL.length) | 0], v: 38 + R() * 42, p: R() * TAU, s: 0.8 + R(), a: R() * TAU, w: (R() - 0.5) * 3, l: (small ? 7 : 9) * (0.7 + R() * 0.6) * Math.max(1, u / 13), life: Infinity });
  function fill() { const n = Math.round((small ? 115 : Math.min(340, (W * H) / 5800)) * ease); flakes = Array.from({ length: n }, () => flake(true)).sort((a, b) => a.z - b.z); bits = Array.from({ length: Math.round((small ? 9 : 24) * ease) }, () => bit(true)); }
  function draw(t, dt) {
    cx.clearRect(0, 0, W, H);
    for (const s of stars) { cx.globalAlpha = 0.15 + 0.75 * Math.max(0, Math.sin(t * s.s + s.p)) ** 3; cx.drawImage(dot, s.x - s.r / 2, s.y - s.r / 2, s.r, s.r); }
    for (const b of tree) { cx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 1.5 + b.p) ** 2; cx.drawImage(halo[b.c], b.x - b.r, b.y - b.r, b.r * 2, b.r * 2); cx.fillStyle = b.c; cx.beginPath(); cx.arc(b.x, b.y, b.r * 0.24, 0, TAU); cx.fill(); }
    for (const b of bulbs) { cx.globalAlpha = 0.25 + 0.7 * (0.5 + 0.5 * Math.sin(t * 1.35 + b.p)); cx.drawImage(halo[b.c], b.x - b.r, b.y - b.r, b.r * 2, b.r * 2); }
    wind = Math.sin(t * 0.21) * 17 + Math.sin(t * 0.083 + 2) * 15;
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i]; f.y += f.v * dt; f.x += (wind * (0.4 + f.z) + Math.sin(t * f.s + f.p) * 15 * f.z) * dt; f.a += f.w * dt;
      if (f.y > H + 30) Object.assign(f, { y: -20 - R() * 30, x: R() * W * 1.2 - W * 0.1 }); if (f.x < -W * 0.12) f.x += W * 1.24; else if (f.x > W * 1.12) f.x -= W * 1.24;
      if (f.k === 2) { cx.globalAlpha = 0.62; cx.save(); cx.translate(f.x, f.y); cx.rotate(f.a); cx.drawImage(crystal, -f.r, -f.r, f.r * 2, f.r * 2); cx.restore(); }
      else { cx.globalAlpha = f.k ? 0.7 : 0.45 + f.z * 0.6; cx.drawImage(f.k ? soft : dot, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2); }
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]; b.life -= dt; b.vy += b.g * dt; b.vx *= 1 - 1.1 * dt; if (b.g && b.vy > b.v * 1.8) b.vy = b.v * 1.8;
      b.x += (b.vx + wind * 0.5 + Math.sin(t * b.s + b.p) * 18) * dt; b.y += (b.g ? b.vy : b.v) * dt; b.a += b.w * dt;
      if (b.y > H + 20 || b.life < 0) { if (b.g) { bits.splice(i, 1); continue; } Object.assign(b, bit(false)); }
      const turn = Math.abs(Math.cos(t * 2.4 * b.s + b.p)); cx.globalAlpha = b.g ? Math.min(1, b.life) : 0.85; cx.save(); cx.translate(b.x, b.y); cx.rotate(b.a); cx.scale(1, 0.35 + 0.65 * turn);
      cx.fillStyle = b.c; const l = b.l, h = l * 0.36; cx.beginPath(); cx.arc(-l / 2, 0, h / 2, TAU / 4, TAU * 0.75); cx.arc(l / 2, 0, h / 2, -TAU / 4, TAU / 4); cx.fill(); cx.restore();
    }
    cx.globalAlpha = 1;
  }
  function size() {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h || (w === W && h === H)) return;
    W = w; H = h; small = W < 700; u = Math.min(W / 100, (1.78 * H) / 100); D = Math.min(devicePixelRatio || 1, small ? 2 : 1.5, Math.sqrt(2.6e6 / (W * H)));
    for (const [el, c] of [[backEl, bg], [snowEl, cx]]) { el.width = Math.round(W * D); el.height = Math.round(H * D); c.setTransform(el.width / W, 0, 0, el.height / H, 0, 0); }
    paint(); fill(); if (still.matches) draw(3, 0);
  }
  function loop(now) {
    requestAnimationFrame(loop); if (still.matches || document.hidden || !W) { last = now; return; }
    const gap = now - last; if (small && gap < 30) return;   // phones draw half as often, to spare the battery
    last = now; if (gap > 250) return;
    // on a slow computer, draw less rather than make the quiz wait
    seen++; if (gap > (small ? 60 : 34)) slow++; if (seen === 90) { if (slow > 45 && ease > 0.3) { ease *= 0.6; flakes.length = Math.round(flakes.length * 0.6); } seen = slow = 0; }
    draw(now / 1000, Math.min(gap, 60) / 1000);
  }
  // sprinkles fly up from both sides: for a right answer and for the winners
  function burst(n = 90) {
    if (still.matches || !W) return; n = Math.min(Math.round(n * ease * (small ? 0.6 : 1)), 260 - bits.length);
    for (let i = 0; i < n; i++) { const left = i % 2, p = 0.6 + R() * 0.75; bits.push({ ...bit(false), x: left ? -5 : W + 5, y: H * (0.62 + R() * 0.2), vx: (left ? 1 : -1) * W * 0.62 * p * (0.35 + R() * 0.8), vy: -H * 0.82 * p, g: H * 0.95, w: (R() - 0.5) * 9, life: 5 + R() * 2 }); }
  }
  let timer; addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(size, 180); }); still.addEventListener?.('change', () => { cx.clearRect(0, 0, W, H); if (still.matches) draw(3, 0); });
  size(); requestAnimationFrame(loop);
  return { burst };
})();
