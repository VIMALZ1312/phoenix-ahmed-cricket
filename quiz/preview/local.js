// For the preview page only: stands in for the public relays inside one browser, so the real pages can
// be played and measured when no relay can be reached from here. Never copied to the live folder.
'use strict';
window.KQ_RELAYS = [{ u: 'wss://inside.this.browser' }];
window.WebSocket = class {
  constructor() { this.readyState = 0; this.topics = new Set(); this.ch = new BroadcastChannel('kq-local'); this.ch.onmessage = (e) => this.pass(e.data); setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 20); }
  topic(b) { let k = 1; while (b[k++] & 128); return [k, (n) => { const l = b[n] * 256 + b[n + 1]; return new TextDecoder().decode(b.subarray(n + 2, n + 2 + l)); }]; }
  out(...b) { setTimeout(() => this.onmessage?.({ data: new Uint8Array(b).buffer }), 5); }
  pass(b) { const [k, str] = this.topic(b); if (this.topics.has(str(k))) this.onmessage?.({ data: b.slice().buffer }); }
  send(b) {
    const t = b[0] >> 4, [k, str] = this.topic(b);
    if (t === 1) this.out(0x20, 2, 0, 0); if (t === 12) this.out(0xd0, 0);
    if (t === 8) { this.topics.add(str(k + 2)); this.out(0x90, 3, b[k], b[k + 1], 0); } if (t === 10) this.topics.delete(str(k + 2));
    if (t === 3) { this.ch.postMessage(b); const c = b.slice(); setTimeout(() => this.pass(c), 5); }
  }
  close() { this.readyState = 3; this.ch.close(); setTimeout(() => this.onclose?.(), 0); }
};
