// The game itself: rules, clock and scores. It runs in the host's browser, saves every
// step there, and picks up where it was after a refresh.
'use strict';
const MAX_PLAYERS = 100, MAX_WAITING = 60, MAX_QUIZZES = 200;
const READY_MS = 4500, INTRO_MS = 4000, GRACE_MS = 1200, BLIP_MS = 6000, STALE_MS = 8500;
const IDLE_MS = 3 * 3600e3, WINDOW_MS = 10 * 60e3;
const LIMIT = { code: 40 };
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const newCode = () => {                         // evenly spread six digits
  for (;;) { const n = crypto.getRandomValues(new Uint32Array(1))[0]; if (n < 4294000000) return String(n % 1e6).padStart(6, '0'); }
};
const text = (v, max) => [...String(v ?? '').normalize('NFC').replace(/[\p{Cc}\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();
const fold = (n) => n.normalize('NFKC').toLowerCase();
const ask_ = (q, opts, ok, t = 20) => ({ q, opts, ok, t });
const SAMPLE = {
  title: 'Warm-up quiz',
  qs: [
    ask_('Which planet is the largest in our solar system?', ['Saturn', 'Jupiter', 'Neptune', 'Earth'], [1]),
    ask_('How many sides does a hexagon have?', ['5', '6', '7', '8'], [1], 10),
    ask_('Which animal is the fastest on land?', ['Lion', 'Horse', 'Cheetah', 'Greyhound'], [2]),
    ask_('What is the capital of Australia?', ['Sydney', 'Melbourne', 'Perth', 'Canberra'], [3]),
    ask_('A bolt of lightning is hotter than the surface of the Sun.', ['True', 'False'], [0]),
    ask_('How many players does a cricket team have on the field when it bowls?', ['9', '10', '11', '12'], [2]),
    ask_('Which ocean is the largest?', ['Pacific', 'Atlantic', 'Indian', 'Arctic'], [0]),
    ask_('Which gas do plants take from the air to make their food?', ['Oxygen', 'Nitrogen', 'Helium', 'Carbon dioxide'], [3]),
    ask_('Which of these is a prime number? (Two are right, pick either.)', ['17', '21', '23', '27'], [0, 2]),
    ask_('How many keys does a standard piano have?', ['66', '76', '88', '96'], [2]),
  ],
};
const sum = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0; return h; };
function cleanQuiz(z) {
  const qs = (Array.isArray(z?.qs) ? z.qs : []).slice(0, 60).map((q) => {
    const opts = (Array.isArray(q?.opts) ? q.opts : []).slice(0, 4).map((o) => text(o, 90));
    while (opts.length < 2) opts.push('');
    const ok = [...new Set((Array.isArray(q?.ok) ? q.ok : []).filter((i) => Number.isInteger(i) && i >= 0 && i < opts.length))].sort();
    return { q: text(q?.q, 220), opts, ok, t: [10, 20, 30, 60, 90].includes(q?.t) ? q.t : 20, ...(q?.x2 ? { x2: 1 } : {}), ...(q?.j ? { j: 1 } : {}), ...(/^[a-z0-9]{2,20}$/.test(q?.img) ? { img: q.img, ...(/^[a-z0-9]{2,20}$/.test(q?.full) ? { full: q.full } : {}) } : {}) };
  });
  return { title: text(z?.title, 80) || 'Untitled quiz', qs };
}
function quizProblem(z) {
  if (!z.qs.length) return 'Add at least one question first.';
  for (let i = 0; i < z.qs.length; i++) {
    const q = z.qs[i];
    if (!q.q) return `Question ${i + 1} has no text.`;
    if (q.opts.some((o) => !o)) return `Question ${i + 1} has an empty answer.`;
    if (!q.ok.length) return `Question ${i + 1} has no right answer marked.`;
  }
  return '';
}

class QuizRoom {
  constructor(hub) {
    this.hub = hub; this.alarmAt = 0; this.queue = Promise.resolve(); this.host = null;
    const eng = this, st = localStorage, K = 'kqh.';
    this.ctx = {
      storage: {
        async get(k) { const v = st.getItem(K + k); return v == null ? undefined : JSON.parse(v); },
        async put(k, v) { const all = typeof k === 'string' ? { [k]: v } : k; for (const x in all) try { st.setItem(K + x, JSON.stringify(all[x])); } catch { eng.full = true; } },
        async delete(k) { st.removeItem(K + k); },
        async list({ prefix }) { const m = new Map(); for (let i = 0; i < st.length; i++) { const k = st.key(i); if (k.startsWith(K + prefix)) m.set(k.slice(K.length), JSON.parse(st.getItem(k))); } return m; },
        async setAlarm(t) { eng.alarmAt = t; clearTimeout(eng.timer); eng.timer = setTimeout(() => eng.due(), Math.max(0, t - Date.now())); },
        async deleteAlarm() { eng.alarmAt = 0; clearTimeout(eng.timer); },
      },
      getWebSockets: () => [...hub.socks.values(), ...(eng.host ? [eng.host] : [])],
      getWebSocketAutoResponseTimestamp: (x) => ({ getTime: () => x.beat || Date.now() }),
    };
    hub.attach(this);
    this.tries = {};
    this.run(async () => {
      const s = this.ctx.storage;
      this.game = (await s.get('game')) || null;
      if (!(await s.get('seeded'))) await s.put({ seeded: 1, 'quiz:sample': { id: 'sample', ...SAMPLE, at: Date.now() } });
      const had = (await s.get('library')) || [], now = Date.now(); let i = 0;
      for (const { was, ...z } of LIBRARY) if (!had.includes(z.id)) {
        for (const w of [was || []].flat()) {   // a newer edition takes the place of the older ones, unless the host changed them
          const old = await s.get('quiz:' + w.id); if (old && old.title === z.title && sum(JSON.stringify(old.qs)) === w.sum) await s.delete('quiz:' + w.id);
        }
        await s.put('quiz:' + z.id, { ...z, at: now + LIBRARY.length - i++ }); had.push(z.id);
      }
      if (i) await s.put('library', had);
      if (this.game) { hub.sync(this.game); for (const p of Object.values(this.game.players)) p.off = Date.now(); await s.setAlarm(Date.now() + 50); }
    });
  }
  // One thing at a time, in order, like the server version.
  run(f) { return (this.queue = this.queue.then(f).catch((e) => console.error(e))); }
  due() { if (this.alarmAt && Date.now() >= this.alarmAt - 5) { this.alarmAt = 0; this.run(() => this.alarm()); } }
  // A phone that went quiet shouldn't hold everyone up until the clock runs out.
  recheck() { if (this.game?.phase === 'question') this.run(() => this.settle()); }
  // The host's own screen is in this same page.
  open(cb) {
    this.host = { readyState: 1, beat: 0, att: { r: 'host' }, send: (s) => queueMicrotask(() => cb(JSON.parse(s))), close() {}, serializeAttachment() {}, deserializeAttachment: () => ({ r: 'host' }) };
    this.run(async () => { await this.sendQuizzes(this.host); this.sendHost([this.host]); });
    return { up: true, dead: false, send: (o) => { this.run(() => this.webSocketMessage(this.host, JSON.stringify(o))); return true; }, stop() {} };
  }
  /* wrong-guess limits survive restarts, and a blocked address costs no more writes */
  blocked(kind, ip) {
    const r = this.tries[kind + ip];
    if (!r || Date.now() - r.at > WINDOW_MS || r.n < LIMIT[kind]) return 0;
    return Math.ceil((r.at + WINDOW_MS - Date.now()) / 1000);
  }
  async miss(kind, ip) {
    const now = Date.now();
    for (const k in this.tries) if (now - this.tries[k].at > WINDOW_MS) delete this.tries[k];
    const r = (this.tries[kind + ip] ||= { n: 0, at: now });
    r.n++; if (r.n === LIMIT[kind]) r.at = now;
  }

  /* ---------- sockets ---------- */
  sockets(role) { return this.ctx.getWebSockets().filter((w) => w.readyState === 1 && w.deserializeAttachment()?.r === role); }
  send(ws, o) { try { ws.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch {} }
  live(ws) {
    const t = Math.max(this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0, ws.deserializeAttachment()?.at || 0);
    return Date.now() - t < STALE_MS;
  }
  online() { if (this.hub.unsure && this.game) return new Set(Object.keys(this.game.players)); return new Set(this.sockets('player').filter((w) => this.live(w)).map((w) => w.deserializeAttachment().pid)); }

  async webSocketMessage(ws, raw) {
    let m; try { if (typeof raw !== 'string' || raw.length > 200000) return; m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const a = ws.deserializeAttachment();
    a.at = Date.now(); ws.serializeAttachment(a);
    if (a.r === 'host') return this.fromHost(ws, m);
    if (raw.length > 2000) return;
    if (m.t === 'join') return this.join(ws, a, m);
    if (m.t === 'resume') return this.resume(ws, a, m);
    if (a.r === 'player') {
      if (m.t === 'ans') return this.answer(ws, a, m);
      if (m.t === 'leave') return this.drop(a.pid, 'left');
    }
  }
  async webSocketClose(ws) { return this.gone(ws); }
  async gone(ws) {
    const a = ws.deserializeAttachment(), g = this.game, p = a?.r === 'player' && g?.players[a.pid];
    if (!p) return;
    if (this.sockets('player').some((w) => w !== ws && w.deserializeAttachment().pid === a.pid)) return;
    p.off = Date.now();
    await this.settle();
    this.hostSoon();
  }

  /* ---------- players ---------- */
  async join(ws, a, m) {
    const g = this.game;
    const wait = this.blocked('code', a.ip);
    if (wait) return this.send(ws, { t: 'no', why: 'slow', secs: wait });
    const code = String(m.code ?? '').replace(/\D/g, '');
    // One reply for a wrong, old, finished or locked code, so guessing teaches nothing.
    if (!g || g.locked || g.phase === 'podium' || code.length !== 6 || !same(code, g.code)) {
      await this.miss('code', a.ip);
      return this.send(ws, { t: 'no', why: 'code' });
    }
    if (a.r === 'player' && g.players[a.pid]) return this.sendPlayer(ws, a.pid);
    const own = /^[0-9a-f]{48}$/.test(m.k) ? m.k : '';
    if (own && Object.values(g.players).some((p) => p.k === own)) return this.resume(ws, a, { token: own });
    if (own && g.removed.includes(own)) return this.send(ws, { t: 'gone', why: 'removed' });
    const name = text(m.name, 16);
    if (!name) return this.send(ws, { t: 'no', why: 'name' });
    const all = Object.values(g.players);
    if (all.some((p) => fold(p.n) === fold(name))) return this.send(ws, { t: 'no', why: 'taken' });
    if (all.filter((p) => p.in).length >= MAX_PLAYERS) return this.send(ws, { t: 'no', why: 'full' });
    if (all.filter((p) => !p.in).length >= MAX_WAITING) return this.send(ws, { t: 'no', why: 'queue' });
    const pid = rnd(6), tok = own || rnd(24);
    g.players[pid] = { n: name, k: tok, in: g.auto ? 1 : 0, s: 0, st: 0, no: g.count++, ans: {}, res: null, off: 0 };
    ws.serializeAttachment({ ...a, r: 'player', pid });
    this.send(ws, { t: 'hi', token: tok });
    await this.save();
    this.sendPlayer(ws, pid);
    this.hostSoon();
  }
  async resume(ws, a, m) {
    const g = this.game, k = String(m.token ?? '');
    const hit = k.length === 48 && g && Object.entries(g.players).find(([, p]) => same(p.k, k));
    if (!hit) return this.send(ws, { t: 'gone', why: g && g.removed.includes(k) ? 'removed' : 'ended' });
    const [pid, p] = hit;
    for (const w of this.sockets('player')) {   // newest screen wins
      if (w !== ws && w.deserializeAttachment().pid === pid) { w.serializeAttachment({ r: 'old' }); w.close(4001, 'opened elsewhere'); }
    }
    ws.serializeAttachment({ ...a, r: 'player', pid });
    p.off = 0;
    this.sendPlayer(ws, pid);
    this.hostSoon();
  }
  async drop(pid, why) {
    const g = this.game, p = g?.players[pid];
    if (!p) return;
    delete g.players[pid];
    if (why === 'removed') { g.removed.push(p.k); g.removed = g.removed.slice(-200); }
    for (const w of this.sockets('player')) if (w.deserializeAttachment().pid === pid) {
      w.serializeAttachment({ ...w.deserializeAttachment(), r: 'new', pid: '' });
      this.send(w, { t: 'gone', why });
    }
    await this.save();
    await this.settle();
    this.hostSoon();
  }
  async answer(ws, a, m) {
    const g = this.game, p = g?.players[a.pid], now = Date.now();
    if (!p?.in) return;
    const q = g.quiz.qs[g.qi];
    if (g.phase === 'question' && m.q === g.qi && !p.ans[g.qi] && now <= g.end + GRACE_MS && Number.isInteger(m.c) && m.c >= 0 && m.c < q.opts.length) {
      p.ans[g.qi] = [m.c, Math.min(Math.max(0, now - g.at), q.t * 1000)];
      await this.save();
      await this.settle();
      this.hostSoon();
    }
    if (g.phase === 'question') this.sendPlayer(ws, a.pid);
  }

  /* ---------- the game ---------- */
  async save() {
    const g = this.game;
    this.hub.sync(g);
    if (!g) { await this.ctx.storage.delete('game'); await this.ctx.storage.deleteAlarm(); return; }
    g.touch = Date.now();
    await this.ctx.storage.put('game', g);
    let wake = g.touch + IDLE_MS;
    if (g.phase === 'ready') wake = g.end;
    if (g.phase === 'question') {
      wake = g.end + GRACE_MS;
      for (const p of Object.values(g.players)) if (p.in && !p.ans[g.qi] && p.off && g.touch - p.off < BLIP_MS) wake = Math.min(wake, p.off + BLIP_MS + 30);
    }
    await this.ctx.storage.setAlarm(wake);
  }
  async alarm() {
    const g = this.game, now = Date.now();
    if (!g) return;
    if (g.phase === 'ready' && now >= g.end - 20) return this.ask();
    if (g.phase === 'question') {
      if (now >= g.end + GRACE_MS - 20) return this.reveal();
      await this.ctx.storage.setAlarm(g.end + GRACE_MS);
      return this.settle();
    }
    if (g.phase !== 'ready' && now - g.touch >= IDLE_MS - 1000) return this.close('ended');
    await this.ctx.storage.setAlarm(Math.max(now + 50, g.phase === 'ready' ? g.end : g.touch + IDLE_MS));
  }
  // End the question early once everyone who is still connected has answered.
  // Someone whose phone dropped seconds ago gets a moment to come back.
  async settle() {
    const g = this.game;
    if (g?.phase !== 'question') return;
    const left = Object.entries(g.players).filter(([, p]) => p.in && !p.ans[g.qi]);
    const any = Object.values(g.players).some((p) => p.in && p.ans[g.qi]);
    if (!any) return;
    const on = this.online(), now = Date.now();
    if (left.some(([id]) => on.has(id))) return;
    const blip = left.filter(([, p]) => p.off && now - p.off < BLIP_MS);
    if (blip.length) return this.ctx.storage.setAlarm(Math.min(g.end + GRACE_MS, Math.min(...blip.map(([, p]) => p.off + BLIP_MS)) + 30));
    return this.reveal();
  }
  async ready(i) {
    const g = this.game;
    Object.assign(g, { phase: 'ready', qi: i, end: Date.now() + READY_MS + (i ? 0 : INTRO_MS) });
    for (const p of Object.values(g.players)) p.res = null;
    await this.save(); this.all();
  }
  async ask() {
    const g = this.game, now = Date.now();
    Object.assign(g, { phase: 'question', at: now, end: now + g.quiz.qs[g.qi].t * 1000 });
    await this.save(); this.all();
  }
  async reveal() {
    const g = this.game, q = g.quiz.qs[g.qi];
    if (g.phase !== 'question') return;
    g.phase = 'reveal';
    const old = this.ranks();
    for (const [id, p] of Object.entries(g.players)) {
      if (!p.in) continue;
      const a = p.ans[g.qi], ok = !!a && q.ok.includes(a[0]);
      p.st = ok ? p.st + 1 : 0;
      const k = q.x2 ? 2 : 1;                     // a double points question doubles all it gives
      const base = ok ? k * Math.round(1000 - 500 * (a[1] / (q.t * 1000))) : 0;
      const bonus = ok ? k * Math.min(p.st - 1, 5) * 50 : 0;
      p.s += base + bonus;
      p.res = { ok, base, bonus, was: old[id] || 0 };
    }
    g.done = g.qi + 1;
    await this.save(); this.all();
  }
  order() { return Object.entries(this.game.players).filter(([, p]) => p.in).sort(([, a], [, b]) => b.s - a.s || a.no - b.no); }
  ranks() { const r = {}; let last = null, k = 0; this.order().forEach(([id, p], i) => { if (p.s !== last) { k = i + 1; last = p.s; } r[id] = k; }); return r; }
  async close(why) {
    this.game = null;
    await this.save();
    for (const w of this.sockets('player')) {
      w.serializeAttachment({ ...w.deserializeAttachment(), r: 'new', pid: '' });
      this.send(w, { t: 'gone', why });
    }
    this.sendHost();
  }

  /* ---------- host ---------- */
  async fromHost(ws, m) {
    const g = this.game, s = this.ctx.storage, fail = (msg) => this.send(ws, { t: 'err', msg });
    switch (m.t) {
      case 'save': {
        const id = /^[a-z0-9]{4,20}$/.test(m.id) ? m.id : '';
        if (!id) return fail('That quiz could not be saved.');
        if (!(await s.get('quiz:' + id)) && (await s.list({ prefix: 'quiz:' })).size >= MAX_QUIZZES) return fail('You have 200 quizzes. Delete one to add another.');
        await s.put('quiz:' + id, { id, ...cleanQuiz(m.quiz), at: Date.now() });
        if (this.full) { this.full = false; return fail('This browser has no room left to save. Delete a quiz you do not need.'); }
        this.send(ws, { t: 'saved', id, n: m.n });
        return this.sendQuizzes(null, ws);
      }
      case 'delete': await s.delete('quiz:' + String(m.id)); return this.sendQuizzes();
      case 'open': {
        if (g) return this.sendHost([ws]);
        const z = await s.get('quiz:' + String(m.id));
        if (!z) return fail('That quiz is gone.');
        const bad = quizProblem(z);
        if (bad) return fail(bad);
        let code; do code = newCode(); while (code === (await s.get('lastCode')));
        await s.put('lastCode', code);
        this.game = { code, quiz: { title: z.title, qs: z.qs }, phase: 'lobby', qi: -1, done: 0, at: 0, end: 0, auto: false, locked: false, count: 0, players: {}, removed: [], codes: [code], key: await makeKeys() };
        await this.save(); return this.sendHost();
      }
    }
    if (!g) return this.sendHost([ws]);
    switch (m.t) {
      case 'admit': {
        const ids = m.all ? Object.keys(g.players) : [String(m.id)];
        let n = Object.values(g.players).filter((p) => p.in).length;
        for (const id of ids) if (g.players[id] && !g.players[id].in) { if (n >= MAX_PLAYERS) { fail(`The game is full at ${MAX_PLAYERS} players.`); break; } g.players[id].in = 1; n++; }
        await this.save();
        for (const w of this.sockets('player')) { const { pid } = w.deserializeAttachment(); if (ids.includes(pid)) this.sendPlayer(w, pid); }
        return this.sendHost();
      }
      case 'remove': return this.drop(String(m.id), 'removed');
      case 'auto': g.auto = !!m.on; await this.save(); return this.sendHost();
      case 'lock': g.locked = !!m.on; await this.save(); return this.sendHost();
      case 'code': { let c; do c = newCode(); while (c === g.code); g.code = c; g.codes.push(c); await s.put('lastCode', c); await this.save(); return this.sendHost(); }
      case 'next': {
        // "at" is the screen the host was looking at, so a double tap can't skip one.
        if (m.at !== g.phase + g.qi) return this.sendHost([ws]);
        const last = g.qi + 1 >= g.quiz.qs.length;
        if (g.phase === 'lobby') return this.order().length ? this.ready(0) : fail('Let at least one player in first.');
        if (g.phase === 'question') return this.reveal();
        if (g.phase === 'reveal') { g.phase = last ? 'podium' : 'board'; await this.save(); return this.all(); }
        if (g.phase === 'board') return this.ready(g.qi + 1);
        return;
      }
      case 'end':
        if (!g.done) return this.close('ended');
        g.phase = 'podium'; await this.save(); return this.all();
      case 'close': return this.close('ended');
    }
  }
  async sendQuizzes(only, except) {
    const list = [...(await this.ctx.storage.list({ prefix: 'quiz:' })).values()].sort((a, b) => b.at - a.at);
    const o = JSON.stringify({ t: 'quizzes', list });
    for (const w of only ? [only] : this.sockets('host')) if (w !== except) this.send(w, o);
  }
  hostSoon() { if (!this.soon) this.soon = setTimeout(() => { this.soon = 0; this.sendHost(); }, 120); }
  sendHost(to = this.sockets('host')) {
    if (!to.length) return;
    const g = this.game;
    if (!g) return to.forEach((w) => this.send(w, { t: 'game', g: null }));
    const q = g.quiz.qs[g.qi], shown = ['reveal', 'board', 'podium'].includes(g.phase), on = this.online(), rank = this.ranks();
    const o = {
      code: g.code, print: g.key.f, title: g.quiz.title, phase: g.phase, qi: g.qi, total: g.quiz.qs.length, done: g.done, auto: g.auto, locked: g.locked, max: MAX_PLAYERS,
      left: Math.max(0, g.end - Date.now()),
      waiting: Object.entries(g.players).filter(([, p]) => !p.in).map(([id, p]) => ({ id, n: p.n, no: p.no, on: on.has(id) })),
      players: this.order().map(([id, p]) => ({ id, n: p.n, no: p.no, s: p.s, r: rank[id], was: p.res?.was || 0, up: p.res ? p.res.base + p.res.bonus : 0, st: p.st, on: on.has(id), a: p.ans[g.qi] ? 1 : 0 })),
    };
    if (q && g.phase !== 'podium') {
      o.q = { q: q.q, t: q.t, n: q.opts.length, img: q.img, full: q.full, x2: q.x2, j: q.j };
      if (g.phase !== 'ready') o.q.opts = q.opts;
      if (shown) { o.q.ok = q.ok; o.q.tally = q.opts.map((_, i) => Object.values(g.players).filter((p) => p.in && p.ans[g.qi]?.[0] === i).length); }
    }
    const s = JSON.stringify({ t: 'game', g: o });
    to.forEach((w) => this.send(w, s));
  }
  sendPlayer(ws, pid, rank) {
    const g = this.game, p = g?.players[pid];
    if (!p) return;
    const o = { t: 's', n: p.n, no: p.no, in: p.in };
    if (p.in) {
      Object.assign(o, { phase: g.phase, qi: g.qi, total: g.quiz.qs.length, s: p.s });
      const q = g.quiz.qs[g.qi], a = p.ans[g.qi];
      if (g.phase === 'ready' || g.phase === 'question') { o.img = q.img; o.x2 = q.x2; }
      if (g.phase === 'question') Object.assign(o, { q: q.q, j: q.j, opts: q.opts, left: Math.max(0, g.end - Date.now()), time: q.t * 1000, c: a ? a[0] : null });
      if (['reveal', 'board', 'podium'].includes(g.phase)) {
        o.r = (rank || this.ranks())[pid]; o.of = this.order().length;
        if (g.phase !== 'podium') Object.assign(o, { opts: q.opts, ok: q.ok, c: a ? a[0] : null, res: p.res, st: p.st });
      }
    }
    this.send(ws, o);
  }
  all() {
    const rank = this.ranks();
    for (const w of this.sockets('player')) this.sendPlayer(w, w.deserializeAttachment().pid, rank);
    this.sendHost();
  }
}
