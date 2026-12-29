// A temporary self-test for the live site: the real host page and real player pages,
// talking over the real public relays, all inside one real browser.
'use strict';
(async () => {
  const N = +(/n=(\d+)/.exec(location.search) || [])[1] || 20, out = document.getElementById('out'), lines = [];
  document.getElementById('tv').src = 'host.html?t=' + Date.now();
  const say = (t) => { lines.push(t); out.textContent = lines.join('\n'); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => performance.now();
  const until = async (f, what, ms = 30000) => { const t = now(); for (;;) { let v; try { v = f(); } catch {} if (v) return v; if (now() - t > ms) throw new Error('timed out: ' + what); await sleep(20); } };
  const mid = (a) => { a = [...a].sort((x, y) => x - y); return a.length ? `middle ${Math.round(a[a.length >> 1])} ms, slowest ${Math.round(a.at(-1))} ms` : 'none'; };
  const stop = async (at) => { if ((/stop=(\w+)/.exec(location.search) || [])[1] === at) { const w = document.getElementById('tv').contentWindow, g = []; let l = 0; const f = (t) => { if (l) g.push(t - l); l = t; if (g.length < 150) w.requestAnimationFrame(f); }; w.requestAnimationFrame(f); await until(() => g.length >= 150, 'frames'); g.sort((a, b) => a - b); say(`frames: middle ${Math.round(g[75])} ms, slow ${Math.round(g[140])} ms`); say('STOPPED at ' + at); await new Promise(() => {}); } };
  addEventListener('error', (e) => say('PAGE ERROR ' + e.message));
  window.KQT = [];
  try {
    // each relay on its own
    const conf = RELAYS.splice(0);
    await Promise.all(conf.map(async (c) => {
      RELAYS.push(c); const t = now(), r = new Relays(); RELAYS.length = 0; const name = new URL(c.u).hostname;
      try { await until(() => r.up, 'connect', 12000); } catch { say(`RELAY ${name}: could not connect`); return r.stop(); }
      const up = now() - t, topic = 'kiteq/check/' + rnd(8), back = []; r.sub(topic, (o) => back.push(now() - o.t)); await sleep(1200);
      for (let i = 0; i < 20; i++) { r.pub(topic, { t: now() }); await sleep(60); } await sleep(2500);
      say(`RELAY ${name}: connected in ${Math.round(up)} ms, ${back.length} of 20 messages came back, ${mid(back)}`); r.stop();
    }));
    const tv = document.getElementById('tv'), T = (s) => tv.contentDocument.querySelector(s), TT = (s) => [...tv.contentDocument.querySelectorAll(s)];
    tv.contentWindow.confirm = () => true;
    await until(() => T('.list [data-do=open]') || T('#dock button'), 'host page'); if (T('#dock button')) { if (T('[data-do=end]')) T('[data-do=end]').click(); await sleep(400); if (T('[data-do=close]')) T('[data-do=close]').click(); await until(() => T('.list [data-do=open]'), 'old test game closed'); } if (!T('.code')) { const want = decodeURIComponent((/quiz=([^&]+)/.exec(location.search) || [, ''])[1]); const b = (TT('.quiz').find((x) => x.textContent.includes(want)) || T('.quiz')).querySelector('[data-do=open]'), k = 'kqh.quiz:' + b.dataset.id, was = localStorage.getItem(k), from = +(/from=(\d+)/.exec(location.search) || [])[1] || 0; if (from) { const z = JSON.parse(was); z.qs = z.qs.slice(from); localStorage.setItem(k, JSON.stringify(z)); } b.click(); await until(() => T('.code'), 'lobby'); localStorage.setItem(k, was); }
    const code = (await until(() => T('.code'), 'lobby')).textContent.replace(/\D/g, ''), print = await until(() => JSON.parse(localStorage.getItem('kqh.game')).key.f, 'key'); await sleep(2500);
    const ps = []; for (let i = 0; i < N; i++) { const f = document.createElement('iframe'); f.title = 'Phone ' + (i + 1); f.src = `index.html?as=${i + 1}&t=${Date.now()}#${code}${i % 2 ? '.' + print : ''}`; document.getElementById('phones').append(f); ps.push(f); }
    const D = (f, s) => f.contentDocument.querySelector(s), txt = (f) => D(f, '#app').textContent;
    await Promise.all(ps.map((f) => until(() => D(f, '#f'), 'player page')));
    const t0 = now(), ask = [];
    await Promise.all(ps.map(async (f, i) => { D(f, '#name').value = 'Player ' + (i + 1); D(f, '#go').click(); await until(() => /Waiting for your host/.test(txt(f)), 'knock ' + (i + 1)); ask.push(now() - t0); }));
    say(`${N} phones asked to join: ${mid(ask)}`);
    await until(() => TT('.knock .names>span').length === N, 'all knocks on the TV'); const t1 = now(), inn = []; T('[data-do=all]').click();
    await Promise.all(ps.map(async (f) => { await until(() => /You're in/.test(txt(f)), 'let in'); inn.push(now() - t1); })); say(`all let in: ${mid(inn)}`); await stop('lobby');
    const Q = async (n, before) => {
      const show = [], res = []; T('#next').click(); if (n === 1) { await until(() => T('#intro'), 'title card'); await sleep(900); await stop('intro'); await until(() => !T('#intro') && T('.ask h1') && !T('#count'), 'ready screen'); await sleep(600); await stop('ready'); } await until(() => T('#count'), 'TV question'); const a = now();
      await Promise.all(ps.map(async (f) => { await until(() => D(f, '#opts'), 'phone question'); show.push(now() - a); }));
      const imgs = [T('.split img'), ...ps.map((p) => D(p, 'img.pic'))]; if (imgs[0]) { await until(() => imgs.every((x) => x.complete && x.naturalWidth), 'maps drawn', 8000); say(`question ${n}: the map is showing on the TV and ${imgs.length - 1} phones after ${Math.round(now() - a)} ms`); }
      if (n === 1 && /fit/.test(location.search)) {   // put every question of every quiz into the real layouts and measure
        const tvf = document.getElementById('tv'), ph = ps[0], long = (t, k) => ([...t].length > k ? ' long' : ''), pic = !!T('.split'), seen = [], over = (e) => e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2;
        const list = LIBRARY.flatMap((z) => z.qs.map((q, i) => ({ ...q, at: z.title + ' ' + (i + 1) }))).filter((q) => !!q.img === pic); let scroll = 0;
        for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 720], [1024, 768]]) { tvf.style.width = w + 'px'; tvf.style.height = h + 'px'; for (const q of list) for (const reveal of [0, 1]) {
          const h1 = T('.ask h1'), a = TT('.grid .ans'); h1.innerHTML = qText(q.q, q.j); h1.className = long(q.q, 90).trim(); a.forEach((e, j) => { e.className = 'ans a' + j + long(q.opts[j], 34); e.querySelector('span').textContent = q.opts[j]; e.querySelector('.tally')?.remove(); if (reveal) e.insertAdjacentHTML('beforeend', '<b class="tally">12</b>'); });
          const tl = T('.ask .jumble i:last-child'); const bad = (tl && tl.getBoundingClientRect().right > h1.getBoundingClientRect().right + 1) || a.some(over) || a.some((e) => { const r = e.getBoundingClientRect(), t = e.querySelector('span').getBoundingClientRect(); return t.top < r.top || t.bottom > r.bottom + 1 || t.right > r.right; }) || a.at(-1).getBoundingClientRect().bottom > T('#dock').getBoundingClientRect().top || T('.ask').getBoundingClientRect().bottom > a[0].getBoundingClientRect().top || over(T('#app')); if (bad) seen.push(`TV ${w}x${h} ${q.at}`); } TT('.tally').forEach((e) => e.remove()); }
        for (const [w, h] of [[430, 780], [390, 660], [390, 560], [375, 550], [360, 600], [320, 480]]) { ph.style.width = w + 'px'; ph.style.height = h + 'px'; for (const q of list) {
          D(ph, '.q').innerHTML = qText(q.q, q.j); const a = [...ph.contentDocument.querySelectorAll('#opts .ans')]; a.forEach((e, j) => { e.querySelector('span').textContent = q.opts[j]; }); const doc = ph.contentDocument.documentElement;
          const tl = D(ph, '.jumble i:last-child'); if ((tl && tl.getBoundingClientRect().right > w - 8) || a.some(over) || doc.scrollWidth > w) seen.push(`phone ${w}x${h} ${q.at}`); if (doc.scrollHeight > h) { scroll++; seen.push(`phone ${w}x${h} needs a scroll: ${q.at}`); } } }
        say(`fit: ${list.length} questions in 4 TV sizes and 6 phone sizes; ${seen.length} problems; ${scroll} need a small scroll on some phone; ${seen.slice(0, 40).join(' | ')}`); say('STOPPED fit'); await new Promise(() => {});
      }
      if (n === 1) await stop('question');
      if (/hold/.test(location.search) && n === 1) { say('HOLDING'); await sleep(9000); }
      if (before) await before();
      await Promise.all(ps.map(async (f, i) => { await sleep((i * 97) % 700); (await until(() => D(f, `#opts [data-i="${(i + n) % 4}"]:not(:disabled)`), 'button')).click(); }));
      const b = now(); await until(() => T('.yes'), 'reveal'); await Promise.all(ps.map(async (f) => { await until(() => /Correct|Not this time|Time's up/.test(txt(f)), 'result'); res.push(now() - b); }));
      say(`question ${n}: reached phones ${mid(show)}; ${T('#got').textContent}; results ${mid(res)}`); await stop('reveal'); T('#next').click(); await until(() => T('.score'), 'scores'); await stop('board'); await sleep(500);
    };
    await Q(1); await Q(2);
    await Q(3, async () => { ps[0].contentWindow.location.reload(); ps[1].contentWindow.location.reload(); tv.contentWindow.location.reload(); await sleep(800); await until(() => T('#count'), 'TV back'); tv.contentWindow.confirm = () => true; await Promise.all([ps[0], ps[1]].map((f) => until(() => D(f, '#opts'), 'phone back'))); say('TV and two phones refreshed mid-question: all came back'); });
    await Q(4);
    T('[data-do=end]').click(); await Promise.all(ps.map((f) => until(() => /You won|You finished/.test(txt(f)), 'final place'))); say('ended early: every phone shows its place'); await sleep(2500); await stop('podium');
    if (!/stay/.test(location.search)) { T('#next').click(); await Promise.all(ps.map((f) => until(() => /end of the game/.test(txt(f)), 'closed'))); }
    say('ALL PASSED');
  } catch (e) { say('FAILED ' + e.message + '\n' + KQT.filter((x) => / (TV|\?as=[12]) /.test(x + ' ')).slice(-90).join('\n')); }
})();
