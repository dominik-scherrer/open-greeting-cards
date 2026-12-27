/* Greeting Cards — admin client.
   Typing pushes straight into the live preview by postMessage (reloading the
   iframe on every keystroke would restart the ceremony); the card on disk is
   written on a debounce. Publishing is explicit: until then the card's URL 404s
   for everyone, including whoever the link was forwarded to. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const frame = $('frame'), saved = $('saved');

  let OCC = {};
  let LIB = {};
  let canDraw = false;
  let showAllLib = false;
  let cards = [];
  let cur = null;              // the selected card's slug
  let cfg = null;              // its current values
  let saveTimer = 0;

  const api = async (url, opts) => {
    const r = await fetch(url, opts);
    if (r.status === 401) { location.href = '/admin'; throw new Error('signed out'); }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
    return r.json();
  };

  function flash(text, ok = true) {
    saved.textContent = text;
    saved.classList.toggle('is-on', ok);
    saved.classList.toggle('is-bad', !ok);
    clearTimeout(flash.t);
    flash.t = setTimeout(() => {
      saved.textContent = '';
      saved.classList.remove('is-on', 'is-bad');
    }, 2600);
  }

  // ------------------------------------------------------------- the list
  async function load(selectSlug) {
    const data = await api('/admin/api/cards');
    OCC = data.occasions;
    canDraw = data.canDraw;
    const isNew = !!selectSlug && !cards.some((c) => c.slug === selectSlug);
    cards = data.cards;
    renderOccasions();

    if (selectSlug) cur = selectSlug;
    renderList(isNew);
    if (selectSlug) select(selectSlug);
    else if (cur && cards.some((c) => c.slug === cur)) select(cur, true);
    else if (cards.length) {
      // one that is in view, rather than one in a closed group
      const first = $('cardList').querySelector('details[open] button.card');
      select(first ? first.dataset.slug : groups()[0].cards[0].slug);
    }
    else { $('form').hidden = true; cur = null; cfg = null; frame.src = 'about:blank'; }
  }

  /* One group per occasion and year, the newest first. A big group starts closed, so
     that thirty Christmas cards take one line; whatever the sender opens or closes is
     remembered in this browser (ADR-0040). */
  const NAMES = { christmas: 'Christmas', birthday: 'Birthdays', newyear: 'New Year', generic: 'Other' };
  const SMALL = 5, KEY = 'gc-admin:groups';
  let remembered = {};
  try { remembered = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  let revealed = null;         // open until it is closed, because its card was just made or moved

  const groupKey = (c) => `${c.occasion}-${(c.created || '').slice(0, 4)}`;
  const needle = () => plain($('find').value.trim());
  const plain = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

  function groups() {
    const by = new Map();
    for (const c of cards) {
      const key = groupKey(c);
      if (!by.has(key)) by.set(key, { key, cards: [], latest: '' });
      const g = by.get(key);
      g.cards.push(c);
      if ((c.created || '') > g.latest) g.latest = c.created;
    }
    const all = [...by.values()].sort((a, b) => b.latest.localeCompare(a.latest) || a.key.localeCompare(b.key));
    for (const g of all) g.cards.sort((a, b) => whoFor(a).localeCompare(whoFor(b)));
    return all;
  }

  function renderList(reveal) {
    const now = cards.find((c) => c.slug === cur);
    if (reveal && now) revealed = groupKey(now);
    $('find').hidden = cards.length <= 8 && !$('find').value;
    const find = needle();
    const list = $('cardList');
    list.innerHTML = '';
    for (const g of groups()) {
      const shown = find ? g.cards.filter((c) => plain(whoFor(c)).includes(find)) : g.cards;
      if (!shown.length) continue;
      const d = document.createElement('details');
      d.className = 'group';
      d.open = !!find || g.key === revealed || (remembered[g.key] ?? g.cards.length <= SMALL);
      d.classList.toggle('has-current', g.cards.includes(now));
      d.innerHTML = '<summary><span class="gname"></span><span class="count"></span></summary><ul></ul>';
      const { occasion, created } = g.cards[0];
      d.querySelector('.gname').textContent =
        `${NAMES[occasion] || OCC[occasion] || occasion} ${(created || '').slice(0, 4)}`.trim();
      const drafts = g.cards.filter((c) => !c.published).length;
      const opened = g.cards.filter((c) => c.opens).length;
      d.querySelector('.count').textContent = find ? shown.length
        : drafts ? `${g.cards.length} · ${drafts} draft${drafts > 1 ? 's' : ''}`
        : opened ? `${opened} of ${g.cards.length} opened` : g.cards.length;
      d.firstChild.onclick = () => {
        if (needle()) return;                  // a search opens groups only for the moment
        if (revealed === g.key) revealed = null;
        remembered[g.key] = !d.open;           // the click has not toggled it yet
        try { localStorage.setItem(KEY, JSON.stringify(remembered)); } catch {}
      };
      for (const c of shown) d.lastChild.appendChild(row(c));
      list.appendChild(d);
    }
    $('findNone').hidden = !find || !!list.childElementCount;
  }

  function row(c) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.className = 'card';
    b.type = 'button';
    b.dataset.slug = c.slug;
    b.setAttribute('aria-current', String(c.slug === cur));
    b.innerHTML = '<span class="who"></span><span class="dot"></span>';
    b.querySelector('.who').textContent = whoFor(c);
    if (c.problems.length) {
      const meta = document.createElement('span');
      meta.className = 'meta warn';
      meta.textContent = c.problems[0];
      b.appendChild(meta);
    }
    const dot = b.querySelector('.dot');
    dot.classList.toggle('is-live', !!c.published);
    dot.classList.toggle('is-opened', !!c.opens);
    dot.title = c.opens ? opensLabel(c) : c.published ? 'published, not opened yet' : 'draft';
    dot.role = 'img';
    dot.ariaLabel = dot.title;
    b.onclick = () => select(c.slug);
    li.appendChild(b);
    if (c.published) {
      const copy = document.createElement('button');
      copy.className = 'copy';
      copy.type = 'button';
      copy.title = 'Copy link';
      copy.ariaLabel = `Copy the link for ${whoFor(c)}`;
      copy.innerHTML = COPY_ICON;
      copy.onclick = async () => {
        await copyText(linkFor(c), `copied: ${whoFor(c)}`);
        copy.classList.add('is-done');
        setTimeout(() => copy.classList.remove('is-done'), 1500);
      };
      const wa = document.createElement('a');
      wa.className = 'wa';
      wa.target = '_blank';
      wa.rel = 'noopener noreferrer';
      wa.href = whatsappFor(c);
      wa.title = 'Send with WhatsApp';
      wa.ariaLabel = `Send the card for ${whoFor(c)} with WhatsApp`;
      wa.innerHTML = WA_ICON;
      li.append(wa, copy);
    }
    return li;
  }
  const COPY_ICON = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>`;
  const WA_ICON = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 21l1.6-4.7A9 9 0 1 1 8 19.6L3 21"/><path fill="currentColor" stroke-width=".8"
    d="M9 7.6c.3-.5 1.100-.5 1.300 0l.7 1.600c.1.300 0 .6-.2.8l-.5.6c.6 1.300 1.600 2.300 2.900 2.900l.6-.5c.2-.2.5-.3.8-.2l1.600.7c.5.2.5 1 0 1.300-3 2.300-9.500-4.200-7.200-7.200z"/></svg>`;
  /* Opens WhatsApp with the message ready; the person is chosen there. It starts with the
     card's own greeting, which is in the right language, and says nothing of the occasion. */
  const GREETING = /^(hoi|hey|hi|hello|hallo|sali|salut|salü|ciao|tschau|liebe[rs]?|dear)(?=[\s,!.]|$)/i;
  function whatsappFor(c) {
    const first = (c.message || '').trim().split('\n')[0].replace(/[\s,!.:]+$/, '');
    const hello = GREETING.test(first) && first.length <= 60 ? first : `Hey ${c.to || ''}`.trim();
    return `https://wa.me/?text=${encodeURIComponent(`${hello}\n${linkFor(c)}`)}`;
  }
  const linkFor = (c) => new URL(`/c/${c.id}/`, location.origin).href;
  async function copyText(text, done) {
    try { await navigator.clipboard.writeText(text); }
    catch {                            // no clipboard access, e.g. without https
      const t = document.createElement('textarea');
      const back = document.activeElement;
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
      if (back) back.focus();
    }
    flash(done);
  }

  $('find').oninput = () => renderList();
  $('find').onkeydown = (e) => {
    if (e.key === 'Escape') { e.target.value = ''; renderList(); }
    if (e.key === 'Enter') $('cardList').querySelector('button.card')?.click();
  };

  function renderOccasions() {
    const wrap = $('f-occasion');
    if (wrap.childElementCount) return;
    for (const [key, label] of Object.entries(OCC)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.role = 'radio';
      b.dataset.occasion = key;
      b.textContent = label;
      b.onclick = () => {
        if (!cfg || cfg.occasion === key) return;
        cfg.occasion = key;
        markOccasion();
        renderLibrary();
        save({ occasion: key }).then(reloadFrame);   // a new motif needs a real reload
      };
      wrap.appendChild(b);
    }
  }
  const whoFor = (c) => c.to || (c.shared ? 'Everyone' : 'Untitled');
  function renderShared() {
    $('f-shared').checked = !!cfg.shared;
    $('rotateWrap').hidden = !cfg.shared;
    $('f-rotate').checked = !!cfg.rotate;
    $('f-to').placeholder = cfg.shared ? 'you' : 'Anna & Tom';
  }
  function markOccasion() {
    for (const b of $('f-occasion').children)
      b.setAttribute('aria-checked', String(cfg && b.dataset.occasion === cfg.occasion));
  }

  // ------------------------------------------------------------ selection
  function select(slug, quiet) {
    cur = slug;
    cfg = cards.find((c) => c.slug === slug);
    if (!cfg) return;
    $('form').hidden = false;
    $('f-to').value = cfg.to || '';
    renderShared();
    $('f-message').value = cfg.message || '';
    $('f-signature').value = cfg.signature || '';
    $('f-created').value = (cfg.created || '').slice(0, 10);
    $('assetName').textContent = cfg.asset || 'no picture yet';
    $('problems').textContent = cfg.problems.join(' · ');
    const d = cfg.drawing || {};
    $('f-frontText').value = cfg.frontText || '';
    $('d-scene').value = d.scene || '';
    $('d-title').value = d.title || '';
    $('d-footer').value = d.footer || '';
    $('drawNote').textContent = '';
    markOccasion();
    renderFront();
    renderLibrary();
    renderSend();
    for (const b of $('cardList').querySelectorAll('button.card'))
      b.setAttribute('aria-current', String(b.dataset.slug === slug));
    for (const d of $('cardList').children)
      d.classList.toggle('has-current', !!d.querySelector('[aria-current="true"]'));
    if (!quiet) reloadFrame();
  }

  const frameUrl = (open) => `/admin/preview/${encodeURIComponent(cur)}/${open ? '?open=1' : ''}`;
  function reloadFrame(open = true) { frame.src = frameUrl(open); }

  // ------------------------------------------------------------ publishing
  function renderSend() {
    const live = !!cfg.published;
    $('state').textContent = live ? 'Published' : 'Draft';
    $('state').className = 'pill' + (live ? ' is-live' : '');
    $('sendNote').textContent = live
      ? (cfg.shared ? 'Send everyone this same link.' : 'Anyone with the link can open it.')
        + ' Changes are live as soon as they are saved, in the PDFs too.'
      : 'Not reachable yet — the link 404s until you publish.';
    $('publish').textContent = 'Publish';
    $('publish').hidden = live;
    $('publish').disabled = cfg.problems.length > 0;
    $('unpublish').hidden = !live;
    $('linkRow').hidden = !live;
    renderOpens();
    if (live) { $('link').value = linkFor(cfg); $('whatsapp').href = whatsappFor(cfg); }
    $('whatsapp').hidden = !live;
  }

  const when = (iso) => new Date(iso).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    ...(new Date(iso).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  });
  function opensLabel(c) {
    const o = c.opens;
    if (!o) return 'Not opened yet, as far as we know.';
    if (o.times === 1) return `Opened on ${when(o.first)}.`;
    return `Opened ${o.times} times${c.shared ? `, on ${o.devices} device${o.devices === 1 ? '' : 's'}` : ''}. `
      + `First on ${when(o.first)}, last on ${when(o.last)}.`;
  }
  function renderOpens() {
    $('opens').hidden = !cfg.published && !cfg.opens;
    $('opensText').textContent = opensLabel(cfg);
    $('opensReset').hidden = !cfg.opens;
  }
  $('opensReset').onclick = async () => {
    if (!confirm('Forget when this card was opened, for example after trying it out yourself?')) return;
    await api(`/admin/api/card/${encodeURIComponent(cur)}/opens`, { method: 'DELETE' });
    cfg.opens = null;
    renderOpens();
    renderList();
  };
  /* Coming back to this tab shows what was opened in the meantime. Only that is taken
     over: the text here may be newer than the one on disk. */
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !cards.length) return;
    try {
      const now = new Map((await api('/admin/api/cards')).cards.map((c) => [c.slug, c.opens]));
      for (const c of cards) if (now.has(c.slug)) c.opens = now.get(c.slug);
      renderList();
      if (cfg) renderOpens();
    } catch {}
  });

  $('publish').onclick = async () => {
    const btn = $('publish');
    btn.disabled = true;
    btn.textContent = 'Making the printable card…';
    try {
      await api(`/admin/api/card/${encodeURIComponent(cur)}/publish`, { method: 'POST' });
      cfg.published = true;
      cfg.portrait = false;
      renderFront();
      renderSend();
      flash('published');
      $('link').select();
    } catch (e) {
      flash(e.message, false);
    } finally {
      btn.disabled = false;
      renderSend();
      load(cur);
    }
  };

  $('unpublish').onclick = async () => {
    await api(`/admin/api/card/${encodeURIComponent(cur)}/unpublish`, { method: 'POST' });
    cfg.published = false;
    renderSend();
    flash('unpublished — the link no longer works');
    load(cur);
  };

  $('copy').onclick = () => copyText($('link').value, 'link copied');

  $('del').onclick = async () => {
    if (!confirm(`Delete the card for ${cfg.to || (cfg.shared ? 'everyone' : 'this recipient')}? This cannot be undone.`)) return;
    await api(`/admin/api/card/${encodeURIComponent(cur)}`, { method: 'DELETE' });
    cur = null;
    flash('deleted');
    load();
  };

  $('signout').onclick = async () => {
    await fetch('/admin/logout', { method: 'POST' });
    location.href = '/admin';
  };

  // -------------------------------------------------------- writing style
  const styleBox = $('style');
  const TONE_FIELDS = { name: 's-name', tone: 's-tone', instructions: 's-instructions', ex1: 's-ex1', ex2: 's-ex2' };
  let tones = [], toneAt = 0;      // edited here, written only on Save

  const blankTone = () => ({ name: '', tone: '', instructions: '', ex1: '', ex2: '' });

  function renderTones() {
    const wrap = $('toneTabs');
    wrap.innerHTML = '';
    tones.forEach((t, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t.name || 'New tone';
      b.setAttribute('aria-pressed', String(i === toneAt));
      b.onclick = () => showTone(i);
      wrap.appendChild(b);
    });
    if (tones.length < 12) {
      const add = document.createElement('button');
      add.type = 'button';
      add.id = 'toneAdd';
      add.textContent = '+ Add';
      add.onclick = () => { tones.push(blankTone()); showTone(tones.length - 1); $('s-name').focus(); };
      wrap.appendChild(add);
    }
  }
  function showTone(i) {
    toneAt = i;
    $('styleNote').textContent = '';
    for (const [k, id] of Object.entries(TONE_FIELDS)) $(id).value = tones[i][k];
    renderTones();
  }
  for (const [k, id] of Object.entries(TONE_FIELDS)) {
    $(id).addEventListener('input', (e) => {
      tones[toneAt][k] = e.target.value;
      $('styleNote').textContent = '';
      if (k === 'name') renderTones();
    });
  }

  $('styleOpen').onclick = async () => {
    try {
      const s = await api('/admin/api/style');
      tones = s.tones.map(({ examples, ...t }) => ({ ...t, ex1: examples[0] || '', ex2: examples[1] || '' }));
      if (!tones.length) tones = [blankTone()];
      showTone(0);
      styleBox.showModal();
    } catch (e) { flash(e.message, false); }
  };
  $('toneRemove').onclick = () => {
    tones.splice(toneAt, 1);
    if (!tones.length) tones = [blankTone()];
    showTone(Math.min(toneAt, tones.length - 1));
  };
  $('styleCancel').onclick = () => styleBox.close();
  $('styleForm').onsubmit = async (e) => {
    e.preventDefault();
    const empty = tones.findIndex((t) => t.name.trim() && !(t.tone + t.instructions + t.ex1 + t.ex2).trim());
    if (empty >= 0) {
      showTone(empty);
      $('styleNote').textContent = 'Give this tone a description, instructions or an example, or remove it.';
      return;
    }
    try {
      await api('/admin/api/style', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tones: tones.map(({ ex1, ex2, ...t }) => ({ ...t, examples: [ex1, ex2] })) }),
      });
      styleBox.close();
      flash('writing style saved');
    } catch (err) { $('styleNote').textContent = 'not saved: ' + err.message; }
  };

  // --------------------------------------------------------------- saving
  function push() {
    if (!cfg || !frame.contentWindow) return;
    frame.contentWindow.postMessage({
      t: 'card',
      front: cfg.to || (cfg.shared ? 'you' : ''),
      envelope: cfg.to || (cfg.shared ? 'For you' : ''),
      label: cfg.occasionLabel || OCC[cfg.occasion] || '',
      message: cfg.message || '',
      signature: cfg.signature || '',
      occasion: cfg.occasion,
      year: (cfg.created || '').slice(0, 4) || String(new Date().getFullYear()),
    }, location.origin);
  }

  async function save(patch) {
    Object.assign(cfg, patch);
    try {
      await api(`/admin/api/card/${encodeURIComponent(cur)}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      flash('saved');
      $('whatsapp').href = whatsappFor(cfg);      // its greeting follows the text
      // another occasion or year is another group, so follow the card there
      renderList('occasion' in patch || 'created' in patch);
    } catch (e) { flash('not saved: ' + e.message, false); }
  }

  function bindText(id, key) {
    $(id).addEventListener('input', (e) => {
      if (!cfg) return;
      cfg[key] = e.target.value;
      push();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => save({ [key]: e.target.value }), 500);
    });
  }
  bindText('f-to', 'to');
  $('f-shared').onchange = async (e) => {
    clearTimeout(saveTimer);          // typing still waiting to be saved goes along
    const { to, message, signature, created } = cfg;
    await save({ shared: e.target.checked, to, message, signature, created });
    push();
    load(cur);                        // whether a name is missing is the server's call
  };
  $('f-rotate').onchange = (e) => save({ rotate: e.target.checked });
  bindText('f-message', 'message');
  bindText('f-signature', 'signature');
  bindText('f-created', 'created');

  frame.addEventListener('load', push);

  // ------------------------------------------------- the default pictures
  const ACCENT = {
    christmas: '#b03a2e', birthday: '#c76a1f', newyear: '#9a7b28', generic: '#4f7a63',
  };

  function renderLibrary() {
    const grid = $('libGrid');
    if (!grid) return;
    const groups = showAllLib ? Object.keys(LIB) : [cfg && cfg.occasion].filter((o) => LIB[o]);
    grid.innerHTML = '';
    for (const occ of groups) {
      for (const item of LIB[occ]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.style.setProperty('--accent', ACCENT[occ] || '#b4472f');
        b.dataset.file = item.file;
        b.setAttribute('aria-current', String(cfg && cfg.pickedFile === item.file));
        b.innerHTML = item.svg + `<span class="cap"></span>`;
        b.querySelector('.cap').textContent = item.name.replace(/-/g, ' ');
        b.title = `${occ} · ${item.name.replace(/-/g, ' ')}`;
        b.onclick = () => pick(item.file);
        grid.appendChild(b);
      }
    }
  }

  async function pick(file) {
    try {
      await api(`/admin/api/asset/${encodeURIComponent(cur)}/pick`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ file }),
      });
      afterAsset('inside.svg', file);
    } catch (e) { flash(e.message, false); }
  }

  function afterAsset(name, pickedFile) {
    cfg.asset = name;
    cfg.pickedFile = pickedFile;
    $('assetName').textContent = name;
    $('problems').textContent = '';
    cfg.problems = cfg.problems.filter((p) => !p.includes('picture'));
    renderLibrary();
    renderSend();
    flash('picture set');
    reloadFrame();
  }

  // ----------------------------------------------------------- the front
  function renderFront() {
    $('frontName').textContent = cfg.front ? 'your picture' : cfg.frontText ? 'text' : "the occasion's motif";
    $('frontRemoveWrap').hidden = !cfg.front && !cfg.frontText;
    $('drawBox').hidden = !canDraw;
    $('portraitState').textContent = cfg.portrait
      ? 'The person in your photo will be drawn. The photo goes to OpenRouter and is deleted here when you publish.'
      : 'To draw a particular person,';
    $('portraitPick').textContent = cfg.portrait ? 'remove the photo' : 'add a photo of them';
  }

  /* Drawing takes a while, so the answer may arrive after another card has been
     selected: `slug` and `target` are the card it was asked for. */
  async function frontCall(kind, opts, done, action = '', text = '') {
    const slug = cur, target = cfg;
    try {
      await api(`/admin/api/${kind}/${encodeURIComponent(slug)}${action}`, opts);
      target[kind] = opts.method !== 'DELETE' && action !== '/text';
      if (kind === 'front') target.frontText = text;
      flash(done);
      if (cur !== slug) return;
      renderFront();
      renderSend();
      if (kind === 'front') reloadFrame(false);     // show it where it appears
    } catch (e) { flash(e.message, false); throw e; }
  }
  const quietly = (p) => p.catch(() => {});

  function takesImage(kind, input, done) {
    const send = (f) => f && quietly(frontCall(kind, { method: 'POST', body: f }, done));
    input.onchange = () => { send(input.files[0]); input.value = ''; };
    return send;
  }
  const sendFront = takesImage('front', $('frontFile'), 'front set');
  takesImage('portrait', $('portraitFile'), 'photo added');

  const frontDrop = $('frontDrop');
  frontDrop.addEventListener('dragover', (e) => { e.preventDefault(); frontDrop.classList.add('is-over'); });
  frontDrop.addEventListener('dragleave', () => frontDrop.classList.remove('is-over'));
  frontDrop.addEventListener('drop', (e) => {
    e.preventDefault();
    frontDrop.classList.remove('is-over');
    sendFront(e.dataTransfer.files[0]);
  });
  $('frontPick').onclick = () => $('frontFile').click();
  $('frontRemove').onclick = () => quietly(frontCall('front', { method: 'DELETE' }, 'back to the motif'));
  $('portraitPick').onclick = () => (cfg.portrait
    ? quietly(frontCall('portrait', { method: 'DELETE' }, 'photo removed'))
    : $('portraitFile').click());

  $('useText').onclick = () => {
    const text = $('f-frontText').value.trim();
    quietly(frontCall('front', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }),
    }, 'front set', '/text', text));
  };

  $('draw').onclick = async () => {
    const btn = $('draw'), slug = cur, target = cfg;
    const drawing = { scene: $('d-scene').value, title: $('d-title').value, footer: $('d-footer').value };
    btn.disabled = true;
    btn.textContent = 'Drawing… up to a minute';
    let note = 'Check the lettering. If it is not right, draw again.';
    try {
      await frontCall('front', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(drawing),
      }, 'front drawn', '/draw');
      target.drawing = drawing;
    } catch (e) { note = e.message; }
    btn.disabled = false;
    btn.textContent = 'Draw the front';
    if (cur === slug) $('drawNote').textContent = note;
  };

  // ------------------------------------------------------------- the art
  async function upload(name, data) {
    try {
      const res = await fetch(`/admin/api/asset/${encodeURIComponent(cur)}?name=${encodeURIComponent(name)}`, {
        method: 'POST', body: data,
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'upload failed');
      afterAsset(name, null);
    } catch (e) { flash(e.message, false); }
  }

  const nameFor = (filename) => {
    const ext = '.' + filename.split('.').pop().toLowerCase();
    return ['.svg', '.png', '.jpg', '.jpeg', '.json'].includes(ext) ? 'inside' + ext : null;
  };

  const drop = $('drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('is-over');
    const f = e.dataTransfer.files[0];
    if (!f) return;
    const name = nameFor(f.name);
    if (!name) return flash('SVG, PNG or Lottie .json only', false);
    upload(name, f);
  });
  $('pick').onclick = () => $('file').click();
  $('file').onchange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const name = nameFor(f.name);
    if (!name) return flash('SVG, PNG or Lottie .json only', false);
    upload(name, f);
  };

  $('useSvg').onclick = () => {
    const text = $('f-svg').value.trim();
    const note = $('svgNote');
    note.className = 'note';
    if (!/^<svg[\s>]/i.test(text)) {
      note.textContent = 'That does not start with <svg>.';
      note.classList.add('bad');
      return;
    }
    // A looping animation never settles, so the printed card would freeze on an
    // arbitrary frame rather than the picture you meant.
    const loops = /animation[^;"']*infinite|repeatCount\s*=\s*["']indefinite["']/i.test(text);
    note.textContent = loops
      ? 'Added. Heads up: this animation loops forever, so the printed card freezes it at five seconds. Add a still.svg if you want a specific frame.'
      : 'Added.';
    upload('inside.svg', new Blob([text], { type: 'image/svg+xml' }));
  };

  // -------------------------------------------------------------- actions
  $('newCard').onclick = async () => {
    const { slug } = await api('/admin/api/card', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ to: '', occasion: 'generic' }),
    });
    cur = slug;
    $('find').value = '';
    await load(slug);
    $('f-to').focus();
  };

  $('libAll').onclick = (e) => {
    showAllLib = !showAllLib;
    e.target.textContent = showAllLib ? 'this occasion only' : 'show all';
    e.target.setAttribute('aria-pressed', String(showAllLib));
    renderLibrary();
  };

  $('replay').onclick = () => reloadFrame(false);
  $('reopen').onclick = () => reloadFrame(true);

  api('/admin/api/insides').then((l) => { LIB = l; renderLibrary(); }).catch(() => {});
  load().catch((e) => { document.body.innerHTML = `<p style="padding:2rem">${e.message}</p>`; });
})();
