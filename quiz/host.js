'use strict';
{
  const app = $('app'), dock = $('dock'), people = $('people');
  let link = null, g = null, quizzes = null, edit = null, drawn = '', endAt = 0, showPeople = false, seenTick = 0, sentAt = '', saveNo = 0, savedNo = 0, saveTimer = 0, signed = false;
  let sound = store.get('kq.sound') !== false;

  /* ---------- small helpers ---------- */
  let toastTimer = 0;
  const toast = (t) => { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000); };
  let netTimer = 0;
  const net = (ok) => { if (ok) { clearTimeout(netTimer); netTimer = 0; $('net').hidden = true; } else netTimer ||= setTimeout(() => { $('net').hidden = false; }, 700); };
  const send = (o) => { if (!link?.send(o)) { net(false); toast('Not connected yet. Try again in a moment.'); return false; } return true; };
  let ac = null;
  function tone(notes, len = 0.14, type = 'triangle', vol = 0.12) {
    if (!sound) return;
    try {
      ac ||= new AudioContext(); if (ac.state === 'suspended') ac.resume();
      notes.forEach((f, i) => { const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime + i * len; o.type = type; o.frequency.value = f; v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + len * 1.8); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + len * 2); });
    } catch {}
  }

  /* ---------- one host tab at a time ---------- */
  let hub = null;
  function begin() {
    signed = true; drawn = 'load'; app.innerHTML = '';
    hub = new Hub((n) => { net(n > 0 || !g); if (g && showPeople) draw(); });
    link = new QuizRoom(hub).open(got);
    navigator.storage?.persist?.();
  }
  function start(steal) {
    if (!navigator.locks) return begin();
    navigator.locks.request('kite-quiz-host', steal ? { steal: true } : { ifAvailable: true }, (l) => {
      if (!l) { app.innerHTML = '<div class="gate"><div class="sheet"><h1>Already open</h1><p>The host page is open in another tab. Carry on there, or move it here.</p><button class="go" id="take">Use this tab</button></div></div>'; $('take').onclick = () => start(true); return; }
      begin(); return new Promise(() => {});
    }).catch(() => location.reload());            // another tab took over
  }
  function got(m) {
    if (m.t === 'quizzes') { quizzes = m.list; if (!g && !edit) draw(true); }
    if (m.t === 'saved') { savedNo = Math.max(savedNo, m.n); const z = edit && quizzes && quizzes.findIndex((q) => q.id === edit.id); if (edit && z >= 0) quizzes[z] = structuredCloneSafe(edit); else if (edit && quizzes && m.id === edit.id) quizzes.unshift(structuredCloneSafe(edit)); saveNote(); }
    if (m.t === 'err') toast(m.msg);
    if (m.t === 'game') {
      const was = g; g = m.g; sentAt = '';
      if (g) {
        if (edit) edit = null;
        endAt = performance.now() + g.left;
        if (was && g.players.length > was.players.length && g.phase === 'lobby') tone([520, 780], 0.08);
        if (was && g.waiting.length > was.waiting.length) tone([660], 0.12, 'sine');
        if (was && was.phase !== g.phase) { if (g.phase === 'reveal') tone([523, 659, 784]); if (g.phase === 'question') tone([392, 523]); if (g.phase === 'podium') tone([523, 659, 784, 1047, 784, 1047], 0.18); }
      }
      net(!g || hub.relays.up > 0); awake(!!g); draw();
    }
  }
  const structuredCloneSafe = (o) => JSON.parse(JSON.stringify(o));

  /* ---------- quizzes ---------- */
  function mode(play) { document.body.classList.toggle('play', play); dock.hidden = !play; if (!play) { people.hidden = true; people.innerHTML = ''; showPeople = false; } }
  const problem = (z) => {
    if (!z.qs.length) return 'Add a question to use this quiz.';
    for (let i = 0; i < z.qs.length; i++) { const q = z.qs[i]; if (!q.q.trim()) return `Question ${i + 1} has no text.`; if (q.opts.some((o) => !o.trim())) return `Question ${i + 1} has an empty answer.`; if (!q.ok.length) return `Question ${i + 1} has no right answer marked.`; }
    return '';
  };
  function home() {
    mode(false); drawn = 'home';
    app.innerHTML = `<div class="page"><div class="row"><h1 class="grow">Your quizzes</h1><button class="go" data-do="new">New quiz</button></div>
      <div class="list">${quizzes.length ? quizzes.map((z) => { const p = problem(z); return `<section class="sheet quiz"><div class="grow"><h2 dir="auto">${esc(z.title)}</h2><p${p ? ' class="warn"' : ''}>${p ? esc(p) : `${z.qs.length} ${z.qs.length === 1 ? 'question' : 'questions'}`}</p></div><div class="row"><button class="go" data-do="open" data-id="${z.id}"${p ? ' disabled' : ''}>Host</button><button data-do="edit" data-id="${z.id}">Edit</button><button data-do="copy" data-id="${z.id}">Copy</button><button class="danger" data-do="del" data-id="${z.id}">Delete</button></div></section>`; }).join('') : '<section class="sheet"><h2>No quizzes yet</h2><p>Choose New quiz to write your first one.</p></section>'}</div>
      <p style="margin-top:22px">Quizzes are saved in this browser, on this device. To move one, open it with Edit and use Copy as text.</p></div>`;
  }
  const blank = () => ({ q: '', opts: ['', '', '', ''], ok: [], t: 20 });
  const newId = () => 'q' + [...crypto.getRandomValues(new Uint8Array(7))].map((x) => x.toString(16).padStart(2, '0')).join('');
  function editor() {
    mode(false); drawn = 'edit';
    app.innerHTML = `<div class="page"><div class="row"><button data-do="done">Back to quizzes</button><span class="grow" id="saved" role="status"></span></div>
      <section class="sheet" style="margin-top:16px"><label>Quiz name<input id="title" maxlength="80" value="${esc(edit.title)}"></label></section>
      ${edit.qs.map((q, i) => `<section class="sheet qcard" data-q="${i}"><div class="qhead"><h3>Question ${i + 1}</h3><button data-do="up" aria-label="Move question ${i + 1} up"${i ? '' : ' disabled'}>↑</button><button data-do="down" aria-label="Move question ${i + 1} down"${i < edit.qs.length - 1 ? '' : ' disabled'}>↓</button><button data-do="dup">Copy</button><button class="danger" data-do="cut">Delete</button></div>
        <input data-f="q" maxlength="220" aria-label="Question ${i + 1}" placeholder="Type the question" dir="auto" value="${esc(q.q)}">
        ${q.img ? `<div class="row">${pic(q)}<button data-do="nopic">Remove picture</button></div>` : ''}${q.opts.map((o, j) => `<div class="opt"><button class="tick a${j}" data-do="tick" data-j="${j}" aria-pressed="${q.ok.includes(j)}" aria-label="Answer ${LETTER[j]} is right">${mark(j)} ${q.ok.includes(j) ? 'Right' : LETTER[j]}</button><input data-f="o" data-j="${j}" maxlength="90" aria-label="Answer ${LETTER[j]}" placeholder="Answer ${LETTER[j]}" dir="auto" value="${esc(o)}"></div>`).join('')}
        <div class="row"><label class="grow">Time to answer<select data-f="t">${[10, 20, 30, 60, 90].map((t) => `<option value="${t}"${t === q.t ? ' selected' : ''}>${t} seconds</option>`).join('')}</select></label>${q.opts.length < 4 ? '<button data-do="more">Add an answer</button>' : ''}${q.opts.length > 2 ? '<button data-do="less">Remove last answer</button>' : ''}<button data-do="tf">True or false</button></div><label class="tog">Double points<input type="checkbox" data-f="x2"${q.x2 ? ' checked' : ''}></label></section>`).join('')}
      <div class="row" style="margin-top:16px"><button class="go" data-do="add"${edit.qs.length >= 60 ? ' disabled' : ''}>Add question</button></div>
      <details class="sheet" style="margin-top:16px"><summary>Paste many questions at once</summary><p>One question, then its answers on the lines below. Put a * before each right answer, [double] before a question worth double points, and leave an empty line between questions.</p><pre>Which planet is known as the red planet?\nVenus\n*Mars\nJupiter</pre><textarea id="paste" aria-label="Questions to add"></textarea><p class="err" id="pasteErr" role="alert"></p><div class="row"><button data-do="paste">Add these questions</button><button data-do="astext">Copy this quiz as text</button></div></details></div>`;
    saveNote();
  }
  function saveNote() { const s = $('saved'); if (!s) return; const p = problem(edit); s.textContent = (saveNo > savedNo ? 'Saving…' : saveNo ? 'Saved. ' : '') + (saveNo > savedNo ? '' : p); s.className = 'grow' + (p && saveNo <= savedNo ? ' warn' : ''); }
  function push() { clearTimeout(saveTimer); if (edit) link.send({ t: 'save', id: edit.id, n: saveNo, quiz: { title: edit.title, qs: edit.qs } }); }
  function changed(redraw) { saveNo++; clearTimeout(saveTimer); saveTimer = setTimeout(push, 500); if (redraw) { const y = scrollY; editor(); scrollTo(0, y); } else saveNote(); }
  function parse(t) {
    const out = [];
    for (const block of t.replace(/\r/g, '').split(/\n\s*\n/)) {
      const l = block.split('\n').map((x) => x.trim()).filter(Boolean); if (!l.length) continue;
      const n = out.length + 1, o = l.slice(1);
      if (o.length < 2 || o.length > 4) throw `Question ${n} needs 2 to 4 answers, and it has ${o.length}.`;
      const ok = o.flatMap((x, i) => (x[0] === '*' ? [i] : [])); if (!ok.length) throw `Question ${n} has no * in front of a right answer.`;
      const x2 = /^\[double\]\s*/i.test(l[0]) && l[0].replace(/^\[double\]\s*/i, '') ? 1 : 0; if (x2) l[0] = l[0].replace(/^\[double\]\s*/i, '');
      out.push({ ...(x2 ? { x2 } : {}), q: l[0].slice(0, 220), opts: o.map((x) => x.replace(/^\*\s*/, '').slice(0, 90)), ok, t: 20 });
    }
    if (!out.length) throw 'Paste some questions first.';
    if (out.length + edit.qs.length > 60) throw 'A quiz can hold 60 questions.';
    return out;
  }

  /* ---------- game screens ---------- */
  const base = new URL('.', location.href).href, joinUrl = () => `${base}#${g.code}.${g.print}`, shown = base.replace(/^https?:\/\//, '').replace(/\/$/, '');
  function qr(t) {
    const q = qrcode(0, 'M'); q.addData(t); q.make();
    const n = q.getModuleCount(); let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="QR code to join"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#000" d="${d}"/></svg>`;
  }
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const knock = () => !g.waiting.length ? '' : `<div class="knock"><b class="grow">${plural(g.waiting.length, 'person').replace('persons', 'people')} waiting to come in</b><button class="go" data-do="all">Let everyone in</button><div class="names">${g.waiting.map((p) => `<span>${esc(p.n)}<button class="go" data-do="admit" data-id="${p.id}" aria-label="Let ${esc(p.n)} in">Let in</button><button data-do="remove" data-id="${p.id}" aria-label="Turn ${esc(p.n)} away">No</button></span>`).join('')}</div></div>`;
  const flock = () => g.players.length ? [...g.players].sort((a, b) => a.no - b.no).map((p) => `<figure${p.on ? '' : ' style="opacity:.45"'}>${kite(p.no)}<figcaption>${esc(p.n)}</figcaption></figure>`).join('') : '<p class="sub">Kites appear here as you let people in.</p>';
  const dbl = (q) => (q.x2 ? '<b class="dbl">Double points</b>' : '');
  const long = (s, n) => ([...s].length > n ? ' long' : '');
  const pic = (q, show) => { const p = (show && q.full) || q.img; return p ? `<img class="${picCls(p)}" src="${picSrc(p)}" alt="Picture for this question">` : ''; };
  function stage() {
    const q = g.q;
    if (g.phase === 'lobby') return `<div class="lobby"><div class="ticket">${qr(joinUrl())}<p>Point your phone's camera here, or go to</p><p class="url">${esc(shown)}</p><p>and type this code</p><p class="code">${g.code.slice(0, 3)} ${g.code.slice(3)}</p></div><div class="sky"><h1 class="event">${EVENT}</h1><h2 class="topic" dir="auto">${esc(g.title)}</h2><p class="sub" id="sub"></p><div class="flock" id="flock"></div><div id="knock"></div></div></div>`;
    if (g.phase === 'ready') return `${g.qi ? '' : `<div class="intro" id="intro"><h1 class="event">${EVENT}</h1><h2 dir="auto">${esc(g.title)}</h2></div>`}<div class="stage"><p class="meta"><span>Question ${g.qi + 1} of ${g.total}</span></p>${q.x2 ? `<p class="big2">${dbl(q)}</p>` : ''}<div class="ask" style="margin-top:.6em"><h1 dir="auto" class="${long(q.q, 90)}">${qText(q.q, q.j)}</h1></div>${q.img ? `<div class="alone">${pic(q)}</div>` : ''}</div>`;
    if (g.phase === 'question' || g.phase === 'reveal') {
      const show = g.phase === 'reveal';
      return `<p class="meta"><span>Question ${g.qi + 1} of ${g.total}</span>${dbl(q)}<span id="got"></span></p><div class="stage"><div class="ask"><h1 dir="auto" class="${long(q.q, 90)}">${qText(q.q, q.j, show ? q.opts[q.ok[0]] : '')}</h1>${show ? '' : '<div class="count" id="count" role="timer"></div>'}</div>
        ${q.img ? `<div class="split">${pic(q, show)}` : ''}<div class="grid">${q.opts.map((o, i) => `<div class="ans a${i}${long(o, 34)}${show ? (q.ok.includes(i) ? ' yes' : ' no') : ''}">${mark(i)}<b>${LETTER[i]}</b><span dir="auto">${esc(o)}</span>${show ? `<b class="tally" aria-label="${plural(q.tally[i], 'answer')}">${q.tally[i]}</b>` : ''}</div>`).join('')}</div>${q.img ? '</div>' : ''}</div>`;
    }
    if (g.phase === 'board') return `<div class="scores"><h1>Scores after question ${g.done}</h1>${g.players.slice(0, 5).map((p) => `<div class="score"><span>${p.r}</span>${kite(p.no)}<span class="nm">${esc(p.n)}</span><span class="up">${p.up ? '+' + p.up.toLocaleString() : ''}</span><span>${p.s.toLocaleString()}</span></div>`).join('')}</div>`;
    const top = g.players.slice(0, 3), rest = g.players.slice(3), n = rest.length;
    return `<p class="meta"><span>Final results</span><span dir="auto">${esc(g.title)}</span></p><div class="podium${n > 30 ? ' low' : ''}">${top.map((p, i) => `<figure class="p${i + 1} r${p.r}"><div class="up"><div class="sway">${kite(p.no, 120)}</div><figcaption><span dir="auto">${esc(p.n)}</span><small>${p.s.toLocaleString()} points</small></figcaption></div><div class="step" aria-label="${ord(p.r)} place">${p.r}</div></figure>`).join('')}</div>
      ${n ? `<ol class="rest${n > 30 ? ' many' : n > 12 ? ' some' : ''}">${rest.map((p) => `<li><b>${p.r}</b><span dir="auto">${esc(p.n)}</span><i>${p.s.toLocaleString()}</i></li>`).join('')}</ol>` : ''}`;
  }
  const NEXT = () => ({ lobby: 'Start the quiz', ready: '', question: 'Show the answer', reveal: g.qi + 1 >= g.total ? 'Show the winners' : 'Show the scores', board: 'Next question', podium: 'Finish and close' })[g.phase];
  const cheer = (n) => { if (n && g?.phase === 'podium') { window.scene?.burst(120); setTimeout(cheer, 1500, n - 1); } };
  function draw(force) {
    if (!signed) return;
    if (!g) {
      if (!quizzes) return;
      if (edit) { if (drawn !== 'edit' || force) editor(); } else if (force || drawn !== 'home') home();
      return;
    }
    mode(true);
    const key = g.phase + g.qi + g.code;
    if (key !== drawn) { drawn = key; app.innerHTML = stage(); scrollTo(0, 0); seenTick = 0; if (g.phase === 'question' && g.q.full) new Image().src = picSrc(g.q.full); if (g.phase === 'reveal') window.scene?.burst(90); if (g.phase === 'ready' && g.q.x2) window.scene?.burst(120); if ($('intro')) { window.scene?.burst(120); setTimeout(() => $('intro')?.remove(), INTRO_MS - 300); } if (g.phase === 'podium') cheer(5); }
    if (g.phase === 'lobby') {
      $('flock').innerHTML = flock(); $('flock').classList.toggle('many', g.players.length > 24);
      $('knock').innerHTML = knock();
      $('sub').textContent = g.locked ? 'The game is locked. Nobody new can join.' : g.players.length ? `${plural(g.players.length, 'player')} ready to fly` : 'Waiting for the first player';
    }
    if ($('got')) $('got').textContent = g.phase === 'question' ? `${g.players.filter((p) => p.a).length} of ${g.players.length} answered` : `${g.players.filter((p) => p.a).length} answered`;
    const n = NEXT(), w = g.waiting.length;
    dock.innerHTML = `${n ? `<button class="go" data-do="${g.phase === 'podium' ? 'close' : 'next'}" id="next"${g.phase === 'lobby' && !g.players.length ? ' disabled' : ''}>${n}</button>` : ''}<button data-do="people" class="${w ? 'hot' : ''}" aria-expanded="${showPeople}">${w ? `People: ${w} waiting` : 'People'}</button><button data-do="sound" aria-pressed="${sound}">Sound ${sound ? 'on' : 'off'}</button><button data-do="full">Full screen</button>${g.phase === 'podium' ? '' : `<button class="danger" data-do="end">${g.done ? 'End now' : 'Cancel game'}</button>`}<span class="grow" style="text-align:right">${g.phase === 'lobby' ? '' : g.locked ? 'Locked to new players' : `Join code ${g.code.slice(0, 3)} ${g.code.slice(3)}`}</span>`;
    people.hidden = !showPeople; if (!showPeople) people.innerHTML = '';
    if (showPeople) people.innerHTML = `<div class="row"><h2 class="grow">People</h2><button data-do="people">Close</button></div>
      <label class="tog">Let people in without asking me<input type="checkbox" data-set="auto"${g.auto ? ' checked' : ''}></label>
      <label class="tog">Lock the game to new players<input type="checkbox" data-set="lock"${g.locked ? ' checked' : ''}></label>
      <p id="relays">Connected through ${hub.relays.up} of ${hub.relays.list.length} relay services. One is enough.</p><button data-do="code">Make a new code</button>${knock()}
      <div>${g.players.map((p) => `<div class="who"><b class="${p.on ? '' : 'off'}">${esc(p.n)}${p.on ? '' : ' (away)'}</b><button class="danger" data-do="remove" data-id="${p.id}" data-n="${esc(p.n)}">Remove</button></div>`).join('') || '<p>No players yet.</p>'}</div>`;
    tick();
  }
  function tick() {
    const c = $('count'); if (!c || g?.phase !== 'question') return;
    const s = Math.ceil(Math.max(0, endAt - performance.now()) / 1000);
    if (c.textContent !== String(s)) { c.textContent = s; c.classList.toggle('low', s <= 5); if (s <= 5 && s > 0 && seenTick !== s) { seenTick = s; tone([880], 0.06, 'square', 0.04); } }
  }
  setInterval(tick, 100);

  /* ---------- actions ---------- */
  function next() { if (!g || g.phase === 'ready') return; const at = g.phase + g.qi; if (sentAt === at) return; if (g.phase === 'podium') return; if (send({ t: 'next', at })) { sentAt = at; setTimeout(() => { if (sentAt === at) sentAt = ''; }, 1500); } }
  async function act(b) {
    const d = b.dataset, qi = +b.closest('[data-q]')?.dataset.q, q = edit?.qs[qi];
    switch (d.do) {
      case 'new': edit = { id: newId(), title: 'New quiz', qs: [blank()] }; saveNo = savedNo = 0; editor(); $('title').select(); return;
      case 'edit': edit = structuredCloneSafe(quizzes.find((z) => z.id === d.id)); saveNo = savedNo = 0; editor(); scrollTo(0, 0); return;
      case 'copy': { const z = structuredCloneSafe(quizzes.find((x) => x.id === d.id)); edit = { id: newId(), title: (z.title + ' copy').slice(0, 80), qs: z.qs }; saveNo = savedNo = 0; editor(); changed(); return; }
      case 'del': if (confirm(`Delete "${quizzes.find((z) => z.id === d.id)?.title}"? This can't be undone.`)) send({ t: 'delete', id: d.id }); return;
      case 'open': tone([1], 0.01, 'sine', 0.0002); send({ t: 'open', id: d.id }); return;
      case 'done': if (saveNo > savedNo) { if (!link.up && !confirm('Your last change is not saved yet because you are offline. Leave anyway?')) return; push(); } if (saveNo) { const i = quizzes.findIndex((z) => z.id === edit.id); if (i >= 0) quizzes.splice(i, 1); quizzes.unshift(edit); } edit = null; draw(true); scrollTo(0, 0); return;
      case 'add': edit.qs.push(blank()); changed(true); document.querySelector(`[data-q="${edit.qs.length - 1}"] [data-f=q]`).focus(); return;
      case 'up': edit.qs.splice(qi - 1, 0, edit.qs.splice(qi, 1)[0]); return changed(true);
      case 'down': edit.qs.splice(qi + 1, 0, edit.qs.splice(qi, 1)[0]); return changed(true);
      case 'dup': if (edit.qs.length < 60) { edit.qs.splice(qi + 1, 0, structuredCloneSafe(q)); changed(true); } return;
      case 'cut': if (!q.q && !q.opts.some(Boolean) || confirm(`Delete question ${qi + 1}?`)) { edit.qs.splice(qi, 1); changed(true); } return;
      case 'tick': { const j = +d.j; q.ok = q.ok.includes(j) ? q.ok.filter((x) => x !== j) : [...q.ok, j].sort(); return changed(true); }
      case 'nopic': if (confirm('Remove the picture from this question?')) { delete q.img; delete q.full; changed(true); } return;
      case 'more': q.opts.push(''); return changed(true);
      case 'less': q.opts.pop(); q.ok = q.ok.filter((x) => x < q.opts.length); return changed(true);
      case 'tf': if (q.opts.some(Boolean) && !confirm('Replace these answers with True and False?')) return; q.opts = ['True', 'False']; q.ok = []; return changed(true);
      case 'paste': try { edit.qs = [...edit.qs.filter((x) => x.q || x.opts.some(Boolean)), ...parse($('paste').value)]; changed(true); } catch (e) { if (typeof e !== 'string') throw e; $('pasteErr').textContent = e; } return;
      case 'astext': { const t = edit.qs.map((x) => [(x.x2 ? '[double] ' : '') + x.q, ...x.opts.map((o, i) => (x.ok.includes(i) ? '*' : '') + o)].join('\n')).join('\n\n'); $('paste').value = t; $('paste').select(); try { await navigator.clipboard.writeText(t); toast('Copied. Paste it into a new quiz on the other device.'); } catch { toast('Select the text and copy it.'); } return; }
      case 'next': return next();
      case 'all': return send({ t: 'admit', all: true });
      case 'admit': return send({ t: 'admit', id: d.id });
      case 'remove': if (!d.n || confirm(`Remove ${d.n} from the game?`)) send({ t: 'remove', id: d.id }); return;
      case 'people': showPeople = !showPeople; return draw();
      case 'sound': sound = !sound; store.set('kq.sound', sound); tone([660, 880]); return draw();
      case 'full': try { document.fullscreenElement ? await document.exitFullscreen() : await document.documentElement.requestFullscreen(); } catch { toast('This browser has no full screen here.'); } return;
      case 'code': return send({ t: 'code' });
      case 'end': if (confirm(g.done ? 'End the quiz now and show the winners?' : 'Cancel this game? Everyone will be sent out.')) send({ t: 'end' }); return;
      case 'close': return send({ t: 'close' });
    }
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('button[data-do]'); if (b && !b.disabled) act(b); });
  document.addEventListener('change', (e) => { const s = e.target.dataset?.set; if (s && g) send({ t: s, on: e.target.checked }); });
  app.addEventListener('input', (e) => {
    if (!edit) return; const t = e.target, q = edit.qs[+t.closest('[data-q]')?.dataset.q];
    if (t.id === 'title') edit.title = t.value; else if (t.dataset.f === 'q') q.q = t.value; else if (t.dataset.f === 'o') q.opts[+t.dataset.j] = t.value; else if (t.dataset.f === 't') q.t = +t.value; else if (t.dataset.f === 'x2') { if (t.checked) q.x2 = 1; else delete q.x2; } else return;
    changed();
  });
  document.addEventListener('keydown', (e) => { if (g && (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight' || e.key === 'PageDown') && !e.target.closest?.('button,input,select,textarea') && !e.repeat) { e.preventDefault(); next(); } });
  addEventListener('beforeunload', (e) => { if (edit && saveNo > savedNo) { push(); e.preventDefault(); } });
  start();
}
