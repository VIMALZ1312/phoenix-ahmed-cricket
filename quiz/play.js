'use strict';
{
  const app = $('app');
  let me = store.get('kq.me');                    // {token, code}: lets a refresh walk straight back in
  if (me && !(Date.now() - me.at < 4 * 3600e3)) { me = null; store.set('kq.me', null); }   // a ticket from an old party
  let st = null, link = null, err = '', busy = false, joining = null, endAt = 0, picked = null, wait = 0, drawn = '';
  const hash = () => /^#(\d{6})(?:\.([\w-]{10}))?$/.exec(location.hash) || [], hashCode = () => hash()[1] || '';
  let name = store.get('kq.name') || '';

  function connect() {
    const code = me?.code || joining?.code || hashCode();
    if (link && !link.dead) { if (link.code === code) return; link.stop(); }
    const mine = link = new PhoneLink({ code, print: !me?.pin && hashCode() === code ? hash()[2] : '', pin: me?.pin }, {
      open() { if (joining) { me = { ...me, pin: mine.pin }; store.set('kq.me', me); mine.send({ t: 'join', ...joining }); } else if (me) mine.send({ t: 'resume', token: me.token }); },
      msg: (m) => { if (mine === link) got(m); }, state: (ok) => { if (mine === link) net(ok); },
      shut() { if (mine === link) { st = { t: 'gone', why: 'elsewhere' }; draw(); } },
      // Nobody answers to this code. For a new code that means it's wrong; for a game
      // we were in, the TV may only be offline, so keep trying for a while.
      none(ms) { if (mine !== link) return; if (!me && !joining) mine.stop(); else if (joining) { mine.stop(); me = null; store.set('kq.me', null); got({ t: 'no', why: 'code' }); } else if (me && ms > 180000) { mine.stop(); got({ t: 'gone', why: 'ended' }); } else net(false); },
    });
  }
  let netTimer = 0;
  function net(ok) { if (ok || (!me && !joining)) { clearTimeout(netTimer); netTimer = 0; $('net').hidden = true; } else netTimer ||= setTimeout(() => { $('net').hidden = false; }, 700); }

  function got(m) {
    if (m.t === 'hi') { joining = null; return; }
    if (m.t === 'no') {
      busy = false; joining = null; wait = 0; me = null; store.set('kq.me', null);
      err = { code: 'No open game has that code. Check the TV, or ask your host.', taken: 'Someone already has that name. Try adding an initial.', name: 'Type your name first.', full: 'This game is full. Ask your host.', queue: 'Lots of people are asking at once. Try again in a moment.', slow: 'Too many wrong codes.' }[m.why] || 'That did not work. Try again.';
      if (m.why === 'slow') wait = Date.now() + m.secs * 1000;
      st = null; draw(); return;
    }
    if (m.t === 'gone') {
      const was = st, had = me; busy = false; link.stop(); me = null; store.set('kq.me', null); picked = null; awake(false);
      // Coming back later with an old ticket: just show the join screen.
      joining = null;
      st = was && was.t === 's' || m.why === 'removed' ? { t: 'gone', why: m.why, last: was } : null;
      if (!st && had) err = '';
      draw(); return;
    }
    if (m.t === 's') {
      busy = false; joining = null; err = '';
      if (!st || st.qi !== m.qi || m.phase !== 'question') picked = null;
      st = m;
      if (m.phase === 'question') {
        endAt = performance.now() + m.left;
        if (m.c !== null) picked = m.c;
        else if (picked !== null) link.send({ t: 'ans', q: m.qi, c: picked });  // tapped while offline: send it now
      }
      awake(true); draw();
    }
  }
  function choose(i) {
    if (!st || st.phase !== 'question' || picked !== null) return;
    picked = i; navigator.vibrate?.(30);
    if (!link.send({ t: 'ans', q: st.qi, c: i })) link.go(true);
    draw();
  }

  /* ---------- screens ---------- */
  const mid = (h) => `<div class="mid">${h}</div>`;
  const head = () => `<div class="top"><span>${esc(st.n)}</span>${st.x2 && st.phase === 'question' ? '<b class="dbl">Double points</b>' : ''}<span class="chip">${st.s.toLocaleString()}</span></div>`;
  function view() {
    if (!st && me && !joining) return ['find', mid(`<div class="sway">${kite(0, 74)}</div><h1>Finding your game</h1><p>This can take a few seconds. If the TV is off, it carries on when the TV is back.</p><button class="text" id="other">Join a different game</button>`)];
    if (!st) {
      const c = hashCode();
      return ['join' + c, mid(`<div class="sway">${kite(0, 74)}</div><p class="event">${EVENT}</p><h1>Join the quiz</h1>
        <form id="f" novalidate autocomplete="off">
          <label>Game code<input id="code" inputmode="numeric" pattern="[0-9]*" maxlength="7" autocomplete="off" value="${c}"></label>
          <label>Your name<input id="name" maxlength="16" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="go" value="${esc(name)}"></label>
          <p class="err" id="err" role="alert"></p>
          <button class="go" id="go">Ask to join</button>
        </form>`)];
    }
    if (st.t === 'gone') return ['gone', mid({
      removed: `<h1>You're out of this game</h1><p>Your host didn't let you in, or removed you.</p>`,
      elsewhere: `<h1>Open on another screen</h1><p>You joined with this name in another tab. Carry on there, or bring it back here.</p>`,
      left: `<h1>You left the game</h1>`,
    }[st.why] || `<h1>That's the end of the game</h1><p>Thanks for playing!</p>`) .replace('</div>', `<button class="go" id="again">${st.why === 'elsewhere' ? 'Play here instead' : 'Back to the start'}</button></div>`)];
    if (!st.in) return ['wait', mid(`<div class="sway">${kite(st.no, 84)}</div><p class="event">${EVENT}</p><h1>Hi ${esc(st.n)}</h1><p>Waiting for your host to let you in. Keep this page open.</p><button class="text" id="leave">Cancel</button>`)];
    const k = st.phase + st.qi;
    if (st.phase === 'lobby') return [k, mid(`<div class="sway">${kite(st.no, 110)}</div><p class="event">${EVENT}</p><h1>You're in, ${esc(st.n)}</h1><p>Look for your kite on the TV. The quiz starts soon.</p><button class="text" id="leave">Leave the game</button>`)];
    if (st.phase === 'ready') return [k, head() + mid(`${st.qi ? '' : `<p class="event">${EVENT}</p>`}<p>Question ${st.qi + 1} of ${st.total}</p><h1>Get ready</h1>${st.x2 ? '<p class="big">Double points</p>' : ''}<p>Read the question on the TV.</p>${st.img ? `<img hidden alt="" src="${picSrc(st.img)}">` : ''}`)];
    if (st.phase === 'question') return [k, `${head()}<div class="bar"><i id="bar"></i></div><h2 class="q" dir="auto">${qText(st.q, st.j)}</h2>${st.img ? `<img class="${picCls(st.img)}" alt="Picture for this question" src="${picSrc(st.img)}">` : ''}<div class="opts" id="opts">${st.opts.map((o, i) => `<button class="ans a${i}" data-i="${i}">${mark(i)}<b>${LETTER[i]}</b><span dir="auto">${esc(o)}</span></button>`).join('')}</div><p class="top" style="justify-content:center;min-height:2.4em" id="note"></p>`];
    if (st.phase === 'reveal' || st.phase === 'board') {
      const r = st.res, pts = r ? r.base + r.bonus : 0;
      const verdict = !r ? '<h1>You joined mid-game</h1><p>You can answer from the next question.</p>'
        : r.ok ? `<h1 class="good">Correct</h1><p class="big">+${pts.toLocaleString()}</p>${r.bonus ? `<p>${st.st} in a row, with ${r.bonus} bonus points</p>` : ''}`
        : `<h1 class="bad">${st.c === null ? "Time's up" : 'Not this time'}</h1>`;
      return ['res' + st.qi, head() + mid(`${verdict}${r && r.ok ? '' : `<div class="right">${st.ok.map((i) => `<div class="ans a${i}">${mark(i)}<span dir="auto">${esc(st.opts[i])}</span></div>`).join('')}</div>`}<p class="chip">You're ${ord(st.r)} of ${st.of}</p>`)];
    }
    return [k, mid(`<div class="sway">${kite(st.no, 110)}</div><h1>${st.r === 1 ? 'You won!' : `You finished ${ord(st.r)}`}</h1><p class="big">${st.s.toLocaleString()}</p><p>points, out of ${st.of} ${st.of === 1 ? 'player' : 'players'}</p>`)];
  }
  function draw() {
    const [key, html] = view();
    if (key !== drawn) { drawn = key; document.body.classList.toggle('asking', st?.phase === 'question' && !!st.in); app.innerHTML = html; scrollTo(0, 0); wire(); if ((st?.phase === 'reveal' && st.res?.ok) || (st?.phase === 'podium' && st.r === 1)) window.scene?.burst(100); }
    if ($('err')) { $('err').textContent = wait > Date.now() ? `${err} Try again in ${Math.ceil((wait - Date.now()) / 60000)} min.` : err; $('go').disabled = busy; $('go').textContent = busy ? 'Asking…' : 'Ask to join'; }
    if (st?.phase === 'question') {
      for (const b of document.querySelectorAll('#opts button')) { const i = +b.dataset.i; b.disabled = picked !== null; b.classList.toggle('off', picked !== null && picked !== i); b.classList.toggle('mine', picked === i); }
      $('note').textContent = picked === null ? '' : st.c === null ? 'Sending your answer…' : `Locked in ${LETTER[picked]}. Look at the TV.`;
      tick();
    }
  }
  function wire() {
    $('f')?.addEventListener('submit', (e) => {
      e.preventDefault(); if (busy) return;
      const code = $('code').value.replace(/\D/g, ''); name = $('name').value.trim();
      err = code.length !== 6 ? 'The code is the 6 numbers on the TV.' : !name ? 'Type your name first.' : wait > Date.now() ? err : '';
      if (err) return draw();
      store.set('kq.name', name); busy = true; const k = rnd(24); joining = { code, name, k }; me = { token: k, code, at: Date.now() }; draw();
      if (link && !link.dead && link.code === code && link.up) { me.pin = link.pin; store.set('kq.me', me); link.send({ t: 'join', ...joining }); } else connect();
    });
    $('again')?.addEventListener('click', () => { const here = st.why === 'elsewhere'; st = null; err = ''; if (here) { me = store.get('kq.me'); } else history.replaceState(null, '', location.pathname); draw(); if (me) connect(); });
    $('other')?.addEventListener('click', () => { link?.stop(); me = null; store.set('kq.me', null); history.replaceState(null, '', location.pathname); net(true); draw(); });
    $('leave')?.addEventListener('click', () => link.send({ t: 'leave' }));
    $('opts')?.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) choose(+b.dataset.i); });
    const f = $('f') && (hashCode() ? $('name') : $('code')); if (f && !f.value && matchMedia?.('(hover:hover)').matches) f.focus();
  }
  function tick() {
    const b = $('bar'); if (!b || st?.phase !== 'question') return;
    const left = Math.max(0, endAt - performance.now());
    b.style.transform = `scaleX(${left / st.time})`;
    if (!left && picked === null) { for (const x of document.querySelectorAll('#opts button')) x.disabled = true; $('note').textContent = "Time's up"; }
  }
  setInterval(tick, 200);
  addEventListener('hashchange', () => { if (!st) draw(); });
  // A fresh QR code beats an old ticket for a different game.
  if (me && hashCode() && me.code && me.code !== hashCode()) { me = null; store.set('kq.me', null); }
  draw(); if (me || hashCode()) connect();
}
