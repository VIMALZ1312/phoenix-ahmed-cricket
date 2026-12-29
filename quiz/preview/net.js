// How phones and the TV talk when there is no server of our own.
// Every message goes over several free public MQTT relays at once, so any one of them
// can fail. Messages are encrypted end to end (ECDH + AES-GCM): a relay, or anyone
// listening on one, sees only scrambled text. Lost messages are sent again until
// acknowledged, and duplicates are dropped.
// Backups: a second, separate kind of free service (open Nostr relays, on the ordinary web port).
// The TV always listens there. A phone turns to them only when the first kind lets it down,
// and then says so in its messages (n: 1), so the TV answers it there too.
'use strict';
const RELAYS = window.KQ_RELAYS || [
  { u: 'wss://broker.emqx.io:8084/mqtt' },
  { u: 'wss://broker.hivemq.com:8884/mqtt' },
  { u: 'wss://public.cloud.shiftr.io', user: 'public', pass: 'public' },
  { u: 'wss://test.mosquitto.org:8081/mqtt' },
  { u: 'wss://mqtt.eclipseprojects.io/mqtt' },
  { u: 'wss://broker.connectmq.com:8084/mqtt' },
];
const BACKUPS = window.KQ_BACKUPS || (window.KQ_RELAYS ? [] : ['relay.snort.social', 'relay.ditto.pub', 'relay.primal.net', 'relay.nostr.com', 'soloco.nl'].map((h) => ({ u: 'wss://' + h, spare: 1 })));
const utf = new TextEncoder(), unutf = new TextDecoder();
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const rnd = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');

/* ---------- a small MQTT 3.1.1 client: publish and subscribe, at most once ---------- */
const mqttStr = (s) => { const b = utf.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function mqttPacket(type, body) {
  const len = []; let n = body.length;
  do { let d = n % 128; n = n >> 7; if (n) d |= 128; len.push(d); } while (n);
  const out = new Uint8Array(1 + len.length + body.length); out[0] = type; out.set(len, 1); out.set(body, 1 + len.length); return out;
}
class Relay {
  constructor(conf, hub) { this.conf = conf; this.hub = hub; this.tries = 0; this.up = false; this.go(); }
  go() {
    clearTimeout(this.timer); if (this.hub.dead) return; this.cut();
    let ws; try { ws = this.ws = new WebSocket(this.conf.u, 'mqtt'); } catch { return this.lost(); }
    ws.binaryType = 'arraybuffer'; this.buf = new Uint8Array(0); this.began = this.heard = Date.now();
    ws.onopen = () => { if (ws !== this.ws) return; const { user, pass } = this.conf;
      ws.send(mqttPacket(0x10, [...mqttStr('MQTT'), 4, 2 | (user ? 0x80 : 0) | (pass ? 0x40 : 0), 0, 40, ...mqttStr('kq' + rnd(9)), ...(user ? mqttStr(user) : []), ...(pass ? mqttStr(pass) : [])])); };
    ws.onmessage = (e) => { if (ws === this.ws) { this.heard = Date.now(); this.feed(new Uint8Array(e.data)); } };
    ws.onclose = () => { if (ws === this.ws) this.lost(); };
    ws.onerror = () => {};
  }
  cut() { const w = this.ws; this.ws = null; if (w) { w.onopen = w.onmessage = w.onclose = null; try { w.close(); } catch {} } if (this.up) { this.up = false; this.hub.changed(); } }
  lost() { this.cut(); clearTimeout(this.timer); if (!this.hub.dead) this.timer = setTimeout(() => this.go(), Math.min(this.hub.up ? 15000 : 2500, 600 * 1.8 ** this.tries++) * (0.7 + Math.random() * 0.6)); }
  feed(b) {
    if (this.buf.length) { const j = new Uint8Array(this.buf.length + b.length); j.set(this.buf); j.set(b, this.buf.length); b = j; }
    let at = 0;
    while (at + 2 <= b.length) {
      let len = 0, mul = 1, k = at + 1, d;
      do { if (k >= b.length) { this.buf = b.slice(at); return; } d = b[k++]; len += (d & 127) * mul; mul *= 128; } while (d & 128 && mul < 3e8);
      if (len > 1e6) return this.lost();
      if (k + len > b.length) break;
      this.packet(b[at], b.subarray(k, k + len)); if (!this.ws) return;
      at = k + len;
    }
    this.buf = b.slice(at);
  }
  packet(h, p) {
    const type = h >> 4;
    if (type === 2) { if (p[1] !== 0) return this.lost(); this.tries = 0; this.up = true; for (const t of this.hub.topics.keys()) this.sub(t); this.hub.changed(); }
    if (type === 3) { const n = p[0] * 256 + p[1]; const at = 2 + n + ((h >> 1) & 3 ? 2 : 0); if (at <= p.length) this.hub.got(unutf.decode(p.subarray(2, 2 + n)), unutf.decode(p.subarray(at))); }
  }
  raw(u8) { if (this.ws?.readyState === 1) this.ws.send(u8); }
  sub(t) { this.raw(mqttPacket(0x82, [0, 1, ...mqttStr(t), 0])); }
  unsub(t) { this.raw(mqttPacket(0xa2, [0, 2, ...mqttStr(t)])); }
  tick(now) {
    if (this.ws && !this.up && now - this.began > 9000) return this.lost();
    if (!this.up) return;
    if (now - this.heard > 26000) return this.lost();
    if (now - this.heard > 11000 && now - (this.asked || 0) > 5000) { this.asked = now; this.raw(mqttPacket(0xc0, [])); }
  }
  // After sleep a socket can look open and be dead: ask, and replace it if nothing comes back.
  probe() { if (!this.up) { if (!this.ws || Date.now() - this.began > 3000) { this.tries = 0; this.go(); } return; } const t = Date.now(), ws = this.ws; this.raw(mqttPacket(0xc0, [])); setTimeout(() => { if (this.ws === ws && this.heard < t) { this.tries = 0; this.go(); } }, 3000); }
}
/* ---------- a backup: a small Nostr client, short-lived notes only, nothing is stored ---------- */
const NOTE = 24737, SIGN = window.KQSign, ME = SIGN && SIGN.key();
class Spare extends Relay {
  go() {
    clearTimeout(this.timer); if (this.hub.dead) return; this.cut();
    let ws; try { ws = this.ws = new WebSocket(this.conf.u); } catch { return this.lost(); }
    this.ids = new Map(); this.no = 0; this.began = this.heard = Date.now();
    ws.onopen = () => { if (ws !== this.ws) return; this.up = true; for (const t of this.hub.topics.keys()) this.sub(t); this.hub.changed(); };
    ws.onmessage = (e) => { if (ws === this.ws) { this.heard = Date.now(); this.note(e.data); } };
    ws.onclose = () => { if (ws === this.ws) this.lost(); };
    ws.onerror = () => {};
  }
  note(s) {
    let m; try { m = JSON.parse(s); } catch { return; } if (!Array.isArray(m)) return;
    if (m[0] === 'EVENT' && m[2]?.kind === NOTE && Array.isArray(m[2].tags)) { const t = m[2].tags.find((x) => x?.[0] === 'x')?.[1]; if (typeof t === 'string' && typeof m[2].content === 'string') this.hub.got(t, m[2].content); }
    if (m[0] === 'EOSE') this.tries = 0;
    if ((m[0] === 'OK' && m[2] === false && !/^duplicate/.test(m[3]) && ++this.no > 3) || (m[0] === 'CLOSED' && m[1] !== 'p')) { this.why = m[3] || m[2]; this.cut(); clearTimeout(this.timer); this.timer = setTimeout(() => this.go(), 60000); }   // it won't carry our notes: leave it alone for a while
  }
  put(a) { if (this.ws?.readyState === 1) this.ws.send(typeof a === 'string' ? a : JSON.stringify(a)); }
  sub(t) { let id = this.ids.get(t); if (!id) this.ids.set(t, id = 'k' + rnd(4)); this.put(['REQ', id, { kinds: [NOTE], '#x': [t], limit: 1 }]); }
  unsub(t) { const id = this.ids.get(t); if (id) { this.ids.delete(t); this.put(['CLOSE', id]); } }
  ping() { this.put(['REQ', 'p', { kinds: [NOTE], '#x': ['-'], limit: 1 }]); }
  tick(now) {
    if (this.ws && !this.up && now - this.began > 9000) return this.lost();
    if (!this.up) return;
    if (now - this.heard > 38000) return this.lost();
    if (now - this.heard > 25000 && now - (this.asked || 0) > 6000) { this.asked = now; this.ping(); }
  }
  probe() { if (!this.up) { if (this.ws && Date.now() - this.began > 3000) { this.tries = 0; this.go(); } return; } const t = Date.now(), ws = this.ws; this.ping(); setTimeout(() => { if (this.ws === ws && this.heard < t) { this.tries = 0; this.go(); } }, 4000); }
}
function noteOf(t, content) { const at = Math.floor(Date.now() / 1000), tags = [['x', t]], id = SIGN.sha(JSON.stringify([0, ME.pub, at, NOTE, tags, content])); return JSON.stringify(['EVENT', { id, pubkey: ME.pub, created_at: at, kind: NOTE, tags, content, sig: SIGN.sign(id, ME.priv) }]); }
class Relays {
  constructor(onchange) {
    this.topics = new Map(); this.onchange = onchange || (() => {}); this.ids = new Set(); this.list = RELAYS.map((c) => (c.spare ? new Spare(c, this) : new Relay(c, this)));
    this.timer = setInterval(() => { const n = Date.now(); for (const r of this.list) r.tick(n); }, 1000);
    this.wake = () => { if (!document.hidden) for (const r of this.list) r.probe(); };
    addEventListener('online', this.wake); addEventListener('pageshow', this.wake); document.addEventListener('visibilitychange', this.wake);
  }
  get up() { return this.list.filter((r) => r.up).length; }
  get main() { return this.list.filter((r) => r.up && !(r instanceof Spare)).length; }
  spares() { if (this.spared || !SIGN) return; this.spared = true; this.list.push(...BACKUPS.map((c) => new Spare(c, this))); }
  changed() { queueMicrotask(() => { if (!this.dead) this.onchange(this.up); }); }
  sub(t, fn) { this.topics.set(t, fn); for (const r of this.list) if (r.up) r.sub(t); }
  unsub(t) { if (this.topics.delete(t)) for (const r of this.list) if (r.up) r.unsub(t); }
  pub(t, o, back) {
    const s = rnd(6) + JSON.stringify(o), p = mqttPacket(0x30, [...mqttStr(t), ...utf.encode(s)]), sp = []; for (const r of this.list) if (r.up) { if (r instanceof Spare) sp.push(r); else r.raw(p); }
    if (back && sp.length) { const e = noteOf(t, s); for (const r of sp) r.put(e); }
  }
  got(t, s) {
    const fn = this.topics.get(t), id = s.slice(0, 12); if (!fn || s.length > 300000 || this.ids.has(id)) return;
    this.ids.add(id); if (this.ids.size > 6000) { let n = 3000; for (const x of this.ids) { this.ids.delete(x); if (!--n) break; } }
    let o; try { o = JSON.parse(s.slice(12)); } catch { return; }
    if (o && typeof o === 'object') fn(o);
  }
  stop() { this.dead = true; clearInterval(this.timer); for (const r of this.list) { clearTimeout(r.timer); r.cut(); } removeEventListener('online', this.wake); removeEventListener('pageshow', this.wake); document.removeEventListener('visibilitychange', this.wake); }
}

/* ---------- keys and sealing ---------- */
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
async function roomOf(code) {                    // slow on purpose, so listing every code takes real work
  const k = await crypto.subtle.importKey('raw', utf.encode(code), 'PBKDF2', false, ['deriveBits']);
  return 'kiteq/1/' + b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: utf.encode('kite-quiz-room-1'), iterations: 150000 }, k, 128));
}
async function makeKeys() {
  const k = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']), p = await crypto.subtle.exportKey('raw', k.publicKey);
  return { d: await crypto.subtle.exportKey('jwk', k.privateKey), p: b64(p), f: await printOf(b64(p)) };
}
const printOf = async (p) => b64(await crypto.subtle.digest('SHA-256', unb64(p))).slice(0, 10);
const privOf = (jwk) => crypto.subtle.importKey('jwk', jwk, CURVE, false, ['deriveBits']);
async function pairKey(priv, pub, cid) {
  const them = await crypto.subtle.importKey('raw', unb64(pub), CURVE, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: them }, priv, 256);
  const h = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf.encode('kite-quiz-1'), info: utf.encode(cid) }, h, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(key, dir, o) { const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf.encode(dir) }, key, utf.encode(JSON.stringify(o)))); const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12); let s = ''; for (let i = 0; i < all.length; i += 8192) s += String.fromCharCode(...all.subarray(i, i + 8192)); return btoa(s); }
async function unseal(key, dir, s) { const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); return JSON.parse(unutf.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: utf.encode(dir) }, key, b.subarray(12)))); }

/* ---------- in order, exactly once, over a lossy channel ---------- */
class Pipe {
  constructor(tx, rx) { this.tx = tx; this.rx = rx; this.out = []; this.n = 0; this.seen = 0; this.ahead = new Map(); this.at = 0; this.wait = 1200; }
  send(d) { if (!this.out.length) this.since = Date.now(); this.out.push([++this.n, d]); this.flush(); }
  flush() { clearTimeout(this.soon); this.soon = 0; this.at = Date.now(); this.tx({ m: this.out.slice(0, 16), a: this.seen }); }
  tick() { if (this.out.length && Date.now() - this.at > this.wait) { this.wait = Math.min(5000, this.wait * 1.4); this.flush(); } }
  got(f) {
    if (!Array.isArray(f.m)) return;
    const had = this.out.length; this.out = this.out.filter(([n]) => n > f.a); if (this.out.length < had) { this.wait = 1200; this.since = Date.now(); }
    for (const [n, d] of f.m) if (n > this.seen && n < this.seen + 500) this.ahead.set(n, d);
    if (f.m.length || f.h) this.soon ||= setTimeout(() => this.flush(), 40);
    while (this.ahead.has(this.seen + 1)) { const d = this.ahead.get(++this.seen); this.ahead.delete(this.seen); this.rx(d); }
  }
  stop() { clearTimeout(this.soon); this.soon = 0; this.out = []; }
}

/* ---------- a phone's side ---------- */
const BEAT = 5000, QUIET = 12500;
class PhoneLink {
  // cb: open(), msg(o), state(ok), shut(code), none() when no game answers to this code
  constructor({ code, print, pin }, cb) {
    Object.assign(this, { code, print, pin, cb, up: false, dead: false, gen: 0, since: Date.now(), quietSince: Date.now(), downAt: Date.now(), awake: Date.now() });
    this.relays = new Relays((n) => { if (this.dead) return; if (!n) this.cb.state(false); else if (this.up) this.beat(); else this.ask(); });
    this.timer = setInterval(() => this.tick(), 500);
    this.wake = () => { if (!document.hidden) this.go(true); }; for (const e of ['online', 'pageshow', 'focus']) addEventListener(e, this.wake); document.addEventListener('visibilitychange', this.wake);
    this.bye = () => { if (this.key) this.frame({ b: 1 }); }; addEventListener('pagehide', this.bye);
    roomOf(code).then((r) => { if (this.dead) return; this.room = r; this.relays.sub(r + '/b', (o) => this.beacon(o)); this.ask(); });
  }
  ask() { if (this.room && !this.up && !this.dead) { this.asked = Date.now(); this.relays.pub(this.room + '/h', { q: 1, ...(this.back ? { n: 1 } : {}) }, this.back); } }
  // The usual relays are letting this phone down: use the backups as well, for the rest of the game.
  help() { if (this.back) return; this.back = true; this.relays.spares(); }
  async beacon(o) {
    if (this.up || this.joining || this.dead || typeof o.p !== 'string' || (this.pin && o.p !== this.pin)) return;
    this.joining = true; const gen = ++this.gen;
    try {
      if (this.print && (await printOf(o.p)) !== this.print) return;
      const me = await crypto.subtle.generateKey(CURVE, false, ['deriveBits']), pub = b64(await crypto.subtle.exportKey('raw', me.publicKey)), cid = rnd(10), key = await pairKey(me.privateKey, o.p, cid);
      if (this.dead || gen !== this.gen) return;
      if (this.cid) this.relays.unsub(this.room + '/c/' + this.cid);
      Object.assign(this, { cid, key, pub, pin: o.p, fresh: true, up: true, heard: Date.now(), beatAt: Date.now() }); let chain = Promise.resolve();
      this.pipe?.stop(); const pipe = this.pipe = new Pipe((f) => this.frame(f), (d) => { if (pipe === this.pipe) this.deliver(d); });
      this.relays.sub(this.room + '/c/' + cid, (m) => { chain = chain.then(async () => { let f; try { f = await unseal(key, 'h', m.d); } catch { return; } if (pipe !== this.pipe || this.dead) return; this.heard = Date.now(); this.quietSince = Date.now(); if (f.r) return this.lost(); this.fresh = false; this.asking = 0; this.cb.state(true); pipe.got(f); }); });
      this.cb.open();
    } catch { /* a malformed beacon is ignored */ } finally { this.joining = false; }
  }
  deliver(d) { if (typeof d === 'string') this.cb.msg(JSON.parse(d)); else if (d?.x) { this.stop(); this.cb.shut(d.x); } }
  frame(f) { const { key, cid, pub, room } = this; if (this.fresh) f.s = 1; this.queue = (this.queue || Promise.resolve()).then(async () => { const d = await seal(key, 'p', f); this.relays.pub(room + '/h', { c: cid, p: pub, d, ...(this.back ? { n: 1 } : {}) }, this.back); }).catch(() => {}); }
  tick() {
    const now = Date.now(); if (this.dead) return;
    if (now - (this.ticked || now) > 2500) this.awake = now; this.ticked = now;   // the phone was asleep, so silence proves nothing yet
    if (now - Math.max(this.awake, this.up ? this.heard : this.downAt) > (this.up ? 7000 : 2500)) this.help();
    if (this.relays.main) this.mainAt = now; else if (this.mainAt && now - Math.max(this.awake, this.mainAt) > 900) this.help();   // every usual relay just went: don't wait for the silence
    if (this.up && this.pipe.out.length && now - Math.max(this.awake, this.pipe.since) > 1800) this.help();   // an answer that nobody has confirmed
    if (this.up) { this.pipe.tick(); if (now - this.heard > QUIET || (this.asking && now - this.asking > 4000)) return this.lost(); if (now - this.beatAt > BEAT) this.beat(); return; }
    if (now - (this.asked || 0) > 1100) this.ask();
    if (!this.relays.up) this.since = Math.max(this.since, now - 3000);   // no relay yet, so silence proves nothing
    if (now - this.since > 8000 && this.room) { this.since = now; this.cb.none(now - this.quietSince); }
  }
  beat() { this.beatAt = Date.now(); this.frame({ m: this.pipe.out.slice(0, 16), a: this.pipe.seen, h: 1 }); }
  lost() { if (!this.up) return; this.up = false; this.downAt = Date.now(); this.asking = 0; this.since = Date.now(); this.pipe.stop(); this.cb.state(false); this.ask(); }
  go() { if (this.dead) return; if (this.up) { if (!this.asking && Date.now() - this.heard > 1500) { this.asking = Date.now(); this.beat(); } } else this.ask(); }
  send(o) { if (!this.up) return false; this.pipe.send(JSON.stringify(o)); return true; }
  stop() { if (this.dead) return; this.dead = true; this.up = false; clearInterval(this.timer); for (const e of ['online', 'pageshow', 'focus']) removeEventListener(e, this.wake); document.removeEventListener('visibilitychange', this.wake); removeEventListener('pagehide', this.bye);
    if (this.pipe) this.pipe.flush(); const r = this.relays; setTimeout(() => r.stop(), 400); }
}

/* ---------- the TV's side: one virtual socket per phone ---------- */
class Hub {
  constructor(onstate) { this.back = Date.now(); this.relays = new Relays((n) => { if (n && !this.was) this.back = Date.now(); this.was = n; onstate(n); }); this.relays.spares(); this.rooms = new Map(); this.socks = new Map(); this.timer = setInterval(() => this.tick(), 500); }
  attach(engine) { this.engine = engine; }
  // Just after the TV itself was offline, silence from the phones says nothing about them.
  get unsure() { return !this.relays.up || Date.now() - this.back < 10000; }
  // Listen on every code this game has had: phones already in keep their first one.
  async sync(g) {
    if (!g) { if (this.priv && !this.closing) { const p = this.priv; this.closing = setTimeout(() => { this.closing = 0; if (this.priv === p) this.clear(); }, 6000); } return; }
    if (this.pubKey !== g.key.p) { clearTimeout(this.closing); this.closing = 0; this.clear(); this.pubKey = g.key.p; this.priv = privOf(g.key.d); }
    for (const code of g.codes) if (!this.rooms.has(code)) { this.rooms.set(code, ''); const pk = this.pubKey, r = await roomOf(code); if (this.pubKey !== pk) return; this.rooms.set(code, r); this.relays.sub(r + '/h', (o) => this.got(r, o)); this.beacon(r); }
  }
  clear() { for (const r of this.rooms.values()) if (r) this.relays.unsub(r + '/h'); for (const w of this.socks.values()) w.pipe.stop(); this.rooms.clear(); this.socks.clear(); this.pubKey = this.priv = null; }
  beacon(r, back = !this.relays.main) { this.said ||= new Map(); const now = Date.now(), k = r + (back ? '+' : ''); if (now - (this.said.get(k) || 0) < 250) return; this.said.set(k, now); this.relays.pub(r + '/b', { p: this.pubKey }, back); }
  got(room, o) {
    if (o.q) return this.beacon(room, !!o.n || !this.relays.main);
    if (typeof o.c !== 'string' || !/^[0-9a-f]{20}$/.test(o.c) || typeof o.p !== 'string' || o.p.length > 100 || typeof o.d !== 'string' || !this.priv) return;
    let w = this.socks.get(o.c);
    if (!w) { if (this.socks.size >= 400) return; w = this.sock(room, o.c, o.p); this.socks.set(o.c, w); }
    if (w.peer !== o.p) return;
    w.chain = w.chain.then(async () => {
      let f; try { f = await unseal(await w.key, 'p', o.d); } catch { if (!w.ok) this.socks.delete(o.c); return; }
      if (this.socks.get(o.c) !== w) return;
      w.back = !!o.n;
      if (!w.ok && !f.s) { this.socks.delete(o.c); w.tx({ r: 1 }); return; }   // a phone from before a TV refresh: ask it to start over
      if (!w.ok) { w.ok = true; w.readyState = 1; }
      w.beat = Date.now();
      if (f.b) return this.end(w);
      w.pipe.got(f);
    }).catch((e) => console.error(e));
  }
  sock(room, cid, peer) {
    const w = { peer, cid, readyState: 0, beat: Date.now(), att: { r: 'new', ip: cid, at: Date.now() }, chain: Promise.resolve(), out: Promise.resolve(), key: this.priv.then((k) => pairKey(k, peer, cid)) };
    w.key.catch(() => {});
    w.tx = (f) => { w.out = w.out.then(async () => this.relays.pub(room + '/c/' + cid, { d: await seal(await w.key, 'h', f) }, w.back || !this.relays.main)).catch(() => {}); };
    w.pipe = new Pipe(w.tx, (d) => { if (typeof d === 'string') this.engine.run(() => this.engine.webSocketMessage(w, d)); });
    w.send = (s) => { if (w.readyState === 1) w.pipe.send(s); };
    w.close = (code) => { if (w.readyState !== 1) return; w.pipe.send({ x: code }); w.readyState = 2; setTimeout(() => { if (this.socks.get(cid) === w) this.socks.delete(cid); w.pipe.stop(); }, 5000); };
    w.serializeAttachment = (a) => { w.att = JSON.parse(JSON.stringify(a)); }; w.deserializeAttachment = () => ({ ...w.att });
    return w;
  }
  end(w) { if (this.socks.get(w.cid) === w) this.socks.delete(w.cid); w.pipe.stop(); if (w.readyState === 1) { w.readyState = 3; this.engine.run(() => this.engine.webSocketClose(w)); } }
  tick() {
    const now = Date.now();
    for (const w of this.socks.values()) { if (w.readyState) w.pipe.tick(); if (now - w.beat > 14500) this.end(w); }
    if (now - (this.told || 0) > 4000) { this.told = now; for (const r of this.rooms.values()) if (r) this.beacon(r); }
    this.engine?.due(); this.engine?.recheck();
  }
}
