/* Greeting Cards — the ceremony.
 *
 * The envelope arrives address side up and, after a beat, turns itself over to the
 * seal (ADR-0033). From there it is the recipient's:
 *
 * Three faces (Envelope, Front, Inside), two reveals. Each reveal is a group of
 * paused Web Animations whose currentTime is scrubbed by the drag: the finger is
 * the timeline. Release past the threshold plays to the end, short of it rewinds.
 * A tap plays the current reveal at its own pace. Sound is synthesised, not loaded,
 * so its intensity can follow the same progress value as the picture.
 */
(() => {
  'use strict';

  // ------------------------------------------------------------ constants
  const BOUNDS_CLOSED = { w: 200, h: 300 };   // design units for phases 0 and 1
  const BOUNDS_OPEN   = { w: 322, h: 236 };   // design units for the open spread
  const MAX_SCALE     = 3.0;
  const DRAG1         = 170;   // px of upward drag for a full reveal 1
  const DRAG2         = 210;   // px of leftward drag for a full reveal 2
  const TAP_SLOP      = 8;     // px below which a pointer gesture counts as a tap
  const COMMIT        = 0.40;  // release past this progress completes the reveal
  const D1            = 1150;  // ms
  const D2            = 1000;  // ms
  const BEAT          = 1700;  // ms to read the name before the envelope turns over
  const TURN          = 1100;  // ms
  const READ_MIN      = 1.5;   // below this open-spread scale, switch to reading view
  const SETTLE        = 900;   // ms after the last reveal before the controls appear

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // --------------------------------------------------------------- lookup
  const $ = (id) => document.getElementById(id);
  const stage = $('stage'), fit = $('fit'), scene = $('scene');
  const cardwrap = $('cardwrap'), cardEl = cardwrap.querySelector('.card'), cover = $('cover');
  const envBack = $('envBack'), envPocket = $('envPocket'), envFlap = $('envFlap'), envFlapRot = $('envFlapRot');
  const hint = $('hint'), hintText = $('hintText');
  const controls = $('controls'), again = $('again'), mute = $('mute');
  const reading = $('reading'), readArt = $('readArt'), readMsg = $('readMsg'), readSig = $('readSig');
  const artMount = $('artMount'), skip = $('skip');
  const storeKey = 'gc:' + document.body.dataset.card + ':open';

  const ownArt = artMount.innerHTML;    // held back until the inside is about to show
  let artHTML = ownArt;
  artMount.innerHTML = '';
  let artLive = false, lottieAnim = null;

  readMsg.textContent = $('msg').textContent;
  readSig.textContent = document.querySelector('.sig').textContent;

  /* A long message is set smaller, down to half size, rather than cut off at the edge of
     the page. Observed, because the admin's preview changes the text while it is open. */
  const page = document.querySelector('.inside-text');
  function fitMessage() {
    const css = getComputedStyle(page);
    const room = page.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
    for (let f = 1; f >= 0.5; f -= 0.04) {
      page.style.setProperty('--fit', f.toFixed(2));
      if ($('msg').offsetHeight + page.querySelector('.sig').offsetHeight <= room) return;
    }
  }
  fitMessage();
  new MutationObserver(fitMessage).observe(page, { childList: true, characterData: true, subtree: true });

  // ----------------------------------------------------------------- sound
  const Sound = (() => {
    let ctx = null, noise = null, muted = false;

    function ensure() {
      if (ctx) return ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const len = Math.floor(ctx.sampleRate * 2);
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noise.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {           // slightly brown noise: paper, not hiss
        last = (last + 0.42 * (Math.random() * 2 - 1)) / 1.42;
        d[i] = last * 1.6;
      }
      return ctx;
    }

    function unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume();
    }

    /* A friction bed whose loudness follows how fast the paper is moving. */
    function friction(opts) {
      const c = ensure();
      if (!c) return { set() {}, stop() {} };
      const src = c.createBufferSource();
      src.buffer = noise; src.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = opts.f || 1400; bp.Q.value = opts.q || 0.7;
      const hp = c.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 320;
      const g = c.createGain();
      g.gain.value = 0;
      src.connect(bp).connect(hp).connect(g).connect(c.destination);
      src.start();
      const max = opts.gain || 0.16;
      return {
        set(level, tone) {
          if (muted) { g.gain.value = 0; return; }
          const t = c.currentTime;
          g.gain.setTargetAtTime(Math.min(1, Math.max(0, level)) * max, t, 0.05);
          if (tone != null) bp.frequency.setTargetAtTime((opts.f || 1400) * (0.7 + tone * 0.7), t, 0.08);
        },
        stop() {
          const t = c.currentTime;
          g.gain.setTargetAtTime(0, t, 0.06);
          setTimeout(() => { try { src.stop(); } catch (e) {} }, 400);
        }
      };
    }

    /* A short shaped noise burst — the flap, the paper landing. */
    function burst(o) {
      const c = ensure();
      if (!c || muted) return;
      const t = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = noise; src.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = o.type || 'bandpass';
      bp.frequency.setValueAtTime(o.f0, t);
      bp.frequency.exponentialRampToValueAtTime(Math.max(60, o.f1), t + o.dur);
      bp.Q.value = o.q || 1;
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(o.gain, t + (o.attack || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
      src.connect(bp).connect(g).connect(c.destination);
      src.start(t); src.stop(t + o.dur + 0.02);
    }

    /* A low body thump — the card meeting the table. */
    function thock(freq, gain) {
      const c = ensure();
      if (!c || muted) return;
      const t = c.currentTime;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + 0.12);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(c.destination);
      o.start(t); o.stop(t + 0.2);
    }

    return {
      unlock, friction,
      /* May happen before any gesture, when there is no sound to be had yet. */
      turn()   { if (ctx) burst({ f0: 1300, f1: 600, dur: 0.34, gain: 0.05, q: 0.6, attack: 0.08 }); },
      flap()   { burst({ f0: 2600, f1: 900,  dur: 0.16, gain: 0.10, q: 0.8 }); },
      settle() { burst({ f0: 1500, f1: 500,  dur: 0.22, gain: 0.07, q: 0.7 }); thock(150, 0.09); },
      fold()   { burst({ f0: 1100, f1: 380,  dur: 0.26, gain: 0.06, q: 0.6 }); thock(120, 0.07); },
      set muted(v) { muted = v; },
      get muted() { return muted; }
    };
  })();

  // ------------------------------------------------------------ animations
  const G = [[], []];        // reveal 0 -> phase 1, reveal 1 -> phase 2
  const DUR = [D1, D2];

  function mk(el, frames, dur, easing) {
    const a = el.animate(frames, { duration: dur, fill: 'both', easing: easing || 'linear' });
    a.pause();
    a.currentTime = 0;
    return a;
  }

  function buildAnimations() {
    const d1 = reduce ? 260 : D1, d2 = reduce ? 240 : D2;
    DUR[0] = d1; DUR[1] = d2;

    if (reduce) {
      // Same structure, no travel: the faces cross-fade instead of moving.
      G[0] = [
        mk(envFlap,  [{ opacity: 1 }, { opacity: 0 }], d1),
        mk(envBack,  [{ opacity: 1 }, { opacity: 0 }], d1),
        mk(envPocket,[{ opacity: 1 }, { opacity: 0 }], d1),
      ];
      G[1] = [
        mk(cover,  [{ transform: 'translateZ(0.6px) rotateY(0deg)' },
                    { transform: 'translateZ(0.6px) rotateY(-180deg)' }], d2, 'ease'),
        mk(cardEl, [{ transform: 'translateX(0px)' }, { transform: 'translateX(74px)' }], d2, 'ease'),
      ];
      return;
    }

    G[0] = [
      // the flap lifts first
      mk(envFlapRot, [
        { transform: 'rotateX(0deg)',    offset: 0,   easing: 'cubic-bezier(.34,.9,.35,1)' },
        { transform: 'rotateX(-166deg)', offset: .40 },
        { transform: 'rotateX(-166deg)', offset: 1 },
      ], d1),
      // the card rises out and settles back to centre
      mk(cardwrap, [
        { transform: 'translateZ(4px) translateY(0px) scale(1)',        offset: 0,   easing: 'cubic-bezier(.4,0,.5,1)' },
        { transform: 'translateZ(12px) translateY(-8px) scale(1.01)',   offset: .32, easing: 'cubic-bezier(.2,.6,.3,1)' },
        { transform: 'translateZ(54px) translateY(-56px) scale(1.07)',  offset: .80, easing: 'cubic-bezier(.3,0,.2,1)' },
        { transform: 'translateZ(46px) translateY(0px) scale(1.06)',    offset: 1 },
      ], d1),
      // the envelope slides away underneath it
      ...[[envBack, 'translateZ(0px)'], [envPocket, 'translateZ(10px)'], [envFlap, 'translateZ(12px)']]
        .map(([el, base]) => mk(el, [
          { transform: base + ' translateY(0px)',  offset: 0,   easing: 'cubic-bezier(.4,0,.6,1)' },
          { transform: base + ' translateY(0px)',  offset: .34 },
          { transform: base + ' translateY(104px)', offset: 1 },
        ], d1)),
      ...[envBack, envPocket, envFlap].map((el) => mk(el, [
        { opacity: 1, offset: 0 }, { opacity: 1, offset: .42 },
        { opacity: 0, offset: .95 }, { opacity: 0, offset: 1 },
      ], d1)),
    ];

    G[1] = [
      mk(cover, [
        { transform: 'translateZ(0.6px) rotateY(0deg)' },
        { transform: 'translateZ(0.6px) rotateY(-180deg)' },
      ], d2, 'cubic-bezier(.42,0,.32,1)'),
      mk(cardEl, [
        { transform: 'translateX(0px)' },
        { transform: 'translateX(74px)' },
      ], d2, 'cubic-bezier(.42,0,.32,1)'),
    ];
  }

  // -------------------------------------------------------------- the turn
  let turned = false, turning = false, turnTimer = 0;
  let turnAnim = null, turnFade = null;

  function buildTurn() {
    turnAnim = mk(scene, reduce
      ? [ // no travel: swap sides while faded out
          { transform: 'rotateY(180deg)', offset: 0 }, { transform: 'rotateY(180deg)', offset: .5 },
          { transform: 'rotateY(0deg)', offset: .5 }, { transform: 'rotateY(0deg)', offset: 1 },
        ]
      : [ // pressed flat while it turns: the layers sit apart in depth, and edge-on it shows
          { transform: 'rotateY(180deg) scale3d(1, 1, .08)', easing: 'cubic-bezier(.45,0,.6,.6)' },
          { transform: 'rotateY(90deg) scale3d(.95, .95, .08)', offset: .44, easing: 'cubic-bezier(.35,.4,.3,1)' },
          { transform: 'rotateY(0deg) scale3d(1, 1, .08)', offset: .88, easing: 'ease-out' },
          { transform: 'rotateY(0deg) scale3d(1, 1, 1)' },
        ], reduce ? 500 : TURN);
    if (reduce) turnFade = mk(fit, [{ opacity: 1 }, { opacity: 0 }, { opacity: 1 }], 500);
    turnAnim.onfinish = () => {
      turning = false;
      turned = true;
      showHint(true);
    };
  }
  function turnOver() {
    clearTimeout(turnTimer);
    if (turned || turning) return;
    turning = true;
    Sound.turn();
    turnAnim.play();
    if (turnFade) turnFade.play();
  }
  /* A card opened in a background tab waits until someone is looking. */
  function waitThenTurn() {
    clearTimeout(turnTimer);
    if (document.hidden) document.addEventListener('visibilitychange', waitThenTurn, { once: true });
    else turnTimer = setTimeout(turnOver, BEAT);
  }
  function addressSideUp() {
    turned = turning = false;
    for (const a of [turnAnim, turnFade]) if (a) { a.pause(); a.currentTime = 0; }
    waitThenTurn();
  }

  // ----------------------------------------------------------------- state
  let phase = 0;              // 0 sealed · 1 front · 2 open
  let prog  = 0;              // progress of the reveal in motion, 0..1
  let mode  = 'idle';         // idle | drag | play
  let dir   = 1;
  let fric  = null;
  let lastP = 0, flapped = false;
  let settleTimer = 0;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (t) => t * t * (3 - 2 * t);

  function scaleFor(bounds) {
    const r = stage.getBoundingClientRect();
    const w = Math.max(200, r.width) * 0.92;
    const h = Math.max(200, r.height) * 0.88;
    return Math.min(MAX_SCALE, Math.min(w / bounds.w, h / bounds.h));
  }
  function openScale() { return scaleFor(BOUNDS_OPEN); }

  function applyFit() {
    const a = scaleFor(BOUNDS_CLOSED), b = openScale();
    let s = a;
    if (phase === 2) s = b;
    else if (phase === 1 && mode !== 'idle') s = a + (b - a) * smooth(prog);
    fit.style.transform = 'scale(' + s.toFixed(4) + ')';
  }

  function setGroup(i, t) { for (const a of G[i]) a.currentTime = t; }

  /* The artwork is held back until the moment it is revealed, so its animation
     plays once, in the right place, from its first frame. */
  function mountArt(into) {
    if (artLive) return;
    artLive = true;
    into.innerHTML = artHTML;
    const box = into.querySelector('.lottie');
    if (box && window.lottie) {
      lottieAnim = window.lottie.loadAnimation({
        container: box, renderer: 'svg', loop: false, autoplay: true,
        path: box.dataset.lottie,
      });
    }
  }
  /* A shared card may show the next picture at every opening (ADR-0037). The first is
     picked at random, so people comparing cards see different ones. It is fetched
     while the envelope is still closed; until it is here, the card's own stands in. */
  const pictures = JSON.parse(document.body.dataset.rotation || '[]');
  const artKey = 'gc:' + document.body.dataset.card + ':picture';
  let shown = -1;
  try { shown = Number(localStorage.getItem(artKey) ?? -1); } catch (e) {}
  function pdfPicture(name) {
    const q = name ? 'picture=' + name : '';
    $('dlPrint').setAttribute('href', 'card.pdf' + (q && '?' + q));
    $('dlDigital').setAttribute('href', 'card.pdf?format=digital' + (q && '&' + q));
  }
  function nextArt() {
    const n = pictures.length;
    if (!n) return;
    shown = shown >= 0 ? (shown + 1) % n : Math.floor(Math.random() * n);
    try { localStorage.setItem(artKey, String(shown)); } catch (e) {}
    const turn = shown;
    artHTML = ownArt;
    pdfPicture(null);
    if (!pictures[turn]) return;
    fetch(pictures[turn]).then((r) => (r.ok ? r.text() : Promise.reject(r.status))).then((svg) => {
      if (turn !== shown || artLive) return;      // too late, the card is already open
      artHTML = svg;
      pdfPicture(pictures[turn].match(/([a-z-]+)\.svg$/)[1]);     // the PDFs show the same one
    }).catch(() => {});
  }
  function unmountArt() {
    if (lottieAnim) { lottieAnim.destroy(); lottieAnim = null; }
    artMount.innerHTML = '';
    readArt.innerHTML = '';
    artLive = false;
  }

  function showHint(on) {
    hint.classList.toggle('is-on', !!on);
    if (!on) return;
    hintText.textContent = phase === 0 ? 'drag to open' : 'drag to unfold';
    hint.querySelector('.arrow').style.transform = phase === 0 ? '' : 'rotate(-90deg)';
  }

  function narrow() { return openScale() < READ_MIN; }

  function enterReading() {
    if (artLive) for (const n of Array.from(artMount.childNodes)) readArt.appendChild(n);
    else mountArt(readArt);
    reading.hidden = false;
    reading.classList.add('is-on');
    stage.hidden = true;
  }
  function leaveReading() {
    if (!artLive) mountArt(artMount);
    for (const n of Array.from(readArt.childNodes)) artMount.appendChild(n);
    reading.classList.remove('is-on');
    reading.hidden = true;
    stage.hidden = false;
  }

  /* Tells the sender that the card was opened: once per visit, with no more than whether
     this device is new to it (ADR-0041). The admin's preview is not a visit. */
  let told = false;
  function tellOpened() {
    if (told || !location.pathname.startsWith('/c/')) return;
    told = true;
    const key = 'gc:' + document.body.dataset.card + ':told';
    let isNew = true;
    try { isNew = localStorage.getItem(key) !== '1'; localStorage.setItem(key, '1'); } catch (e) {}
    fetch('opened', { method: 'POST', body: isNew ? 'new' : '', keepalive: true }).catch(() => {});
  }

  function finishPhase() {
    phase += 1;
    prog = 0;
    mode = 'idle';
    stage.classList.toggle('is-open', phase === 2);
    if (phase === 2) {
      try { localStorage.setItem(storeKey, '1'); } catch (e) {}
      tellOpened();
      skip.hidden = true;
      showHint(false);
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        controls.classList.add('is-on');
        if (narrow()) enterReading();
      }, reduce ? 120 : SETTLE);
    } else {
      flapped = false;
      showHint(true);
    }
    applyFit();
  }

  // ------------------------------------------------------------ the loop
  function tick() {
    if (mode === 'idle') return;
    const i = phase;
    const lead = G[i][0];
    if (mode === 'play') {
      prog = clamp(Number(lead.currentTime) / DUR[i], 0, 1);
      const done = (dir > 0 && prog >= 0.999) || (dir < 0 && prog <= 0.001);
      if (done) {
        for (const a of G[i]) { a.pause(); a.currentTime = dir > 0 ? DUR[i] : 0; }
        if (fric) { fric.stop(); fric = null; }
        if (dir > 0) {
          if (i === 0) Sound.settle(); else Sound.fold();
          finishPhase();
        } else {
          mode = 'idle'; prog = 0; showHint(true);
        }
        applyFit();
        return;
      }
    }

    // sound and fit follow the same progress value the picture does
    const speed = Math.abs(prog - lastP) * 60;
    lastP = prog;
    if (fric) fric.set(Math.min(1, speed * (phase === 0 ? 2.6 : 3.0)), prog);
    if (phase === 0 && !flapped && prog > 0.10) { flapped = true; Sound.flap(); }
    if (phase === 1 && !artLive && prog > 0.5 && !narrow()) mountArt(artMount);
    applyFit();

    requestAnimationFrame(tick);
  }

  function play(direction) {
    const i = phase;
    if (i > 1) return;
    dir = direction;
    mode = 'play';
    if (!fric) fric = Sound.friction(i === 0 ? { f: 1500, q: .7, gain: .16 } : { f: 1000, q: .6, gain: .13 });
    // play() on an animation that is already at its end starts over from the other one,
    // so a card dragged all the way open would snap shut first. Keep the time it had.
    for (const a of G[i]) {
      const t = a.currentTime;
      a.playbackRate = direction;
      a.play();
      a.currentTime = t;
    }
    requestAnimationFrame(tick);
  }

  function scrubTo(p) {
    const i = phase;
    prog = clamp(p, 0, 1);
    setGroup(i, prog * DUR[i]);
  }

  // ------------------------------------------------------------- gestures
  let drag = null;

  stage.addEventListener('pointerdown', (e) => {
    Sound.unlock();
    if (phase > 1 || mode === 'play') return;
    if (e.button != null && e.button !== 0) return;
    if (!turned) { turnOver(); return; }       // impatient: turn it now
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, from: prog };
    stage.setPointerCapture(e.pointerId);
    stage.style.cursor = 'grabbing';
    if (!reduce) {
      mode = 'drag';
      if (!fric) fric = Sound.friction(phase === 0 ? { f: 1500, q: .7, gain: .16 } : { f: 1000, q: .6, gain: .13 });
      lastP = prog;
      requestAnimationFrame(tick);
    }
    showHint(false);
  });

  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (reduce) return;
    const travel = phase === 0 ? (drag.y - e.clientY) / DRAG1 : (drag.x - e.clientX) / DRAG2;
    scrubTo(drag.from + travel);
  });

  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const tapped = drag.moved < TAP_SLOP;
    drag = null;
    stage.style.cursor = '';
    if (phase > 1) return;
    if (tapped) { if (prog < 0.999) play(1); else finishPhase(); return; }
    play(prog >= COMMIT ? 1 : -1);
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  stage.tabIndex = 0;
  stage.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    Sound.unlock();
    if (!turned) { turnOver(); return; }
    if (phase <= 1 && mode !== 'play') play(1);
  });

  // ------------------------------------------------------------- shortcut
  /* Every visit starts sealed, but whoever has opened this card on this device
     before may go straight to the inside (ADR-0036). */
  function offerSkip() {
    try { skip.hidden = localStorage.getItem(storeKey) !== '1'; } catch (e) {}
  }

  /* Straight to the open card, from wherever the ceremony is. */
  function landOpen() {
    clearTimeout(turnTimer);
    drag = null;
    stage.style.cursor = '';
    if (fric) { fric.stop(); fric = null; }
    for (const a of [turnAnim, turnFade, ...G[0], ...G[1]]) if (a) a.pause();
    turning = false; turned = true;
    turnAnim.currentTime = reduce ? 500 : TURN;
    if (turnFade) turnFade.currentTime = 500;
    setGroup(0, DUR[0]);
    setGroup(1, DUR[1]);
    phase = 2; prog = 0; mode = 'idle';
    stage.classList.add('is-open');
    skip.hidden = true;
    showHint(false);
    applyFit();
    controls.classList.add('is-on');
    if (narrow()) enterReading(); else mountArt(artMount);
  }
  skip.addEventListener('click', () => { landOpen(); tellOpened(); again.focus({ preventScroll: true }); });

  // ------------------------------------------------------------- controls
  again.addEventListener('click', () => {
    clearTimeout(settleTimer);
    controls.classList.remove('is-on');
    if (!reading.hidden) leaveReading();
    unmountArt();
    nextArt();
    for (const g of G) for (const a of g) { a.pause(); a.playbackRate = 1; a.currentTime = 0; }
    phase = 0; prog = 0; mode = 'idle'; flapped = false;
    stage.classList.remove('is-open');
    applyFit();
    showHint(false);
    addressSideUp();
    offerSkip();
    stage.focus({ preventScroll: true });
  });

  const dl = $('dl'), dlMenu = $('dlMenu');
  function showMenu(on) {
    dlMenu.hidden = !on;
    dl.setAttribute('aria-expanded', String(on));
  }
  dl.addEventListener('click', () => showMenu(dlMenu.hidden));
  dlMenu.addEventListener('click', () => showMenu(false));
  addEventListener('pointerdown', (e) => { if (!e.target.closest('.dl')) showMenu(false); });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dlMenu.hidden) { showMenu(false); dl.focus(); }
  });

  mute.addEventListener('click', () => {
    Sound.muted = !Sound.muted;
    mute.classList.toggle('is-muted', Sound.muted);
    mute.setAttribute('aria-pressed', String(Sound.muted));
    mute.setAttribute('aria-label', Sound.muted ? 'Unmute sound' : 'Mute sound');
    if (fric && Sound.muted) fric.set(0);
  });

  // --------------------------------------------------------------- resize
  let rt = 0;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      applyFit();
      if (phase === 2 && controls.classList.contains('is-on')) {
        if (narrow() && reading.hidden) enterReading();
        else if (!narrow() && !reading.hidden) leaveReading();
      }
    }, 120);
  });

  // ----------------------------------------------------------------- boot
  buildAnimations();
  buildTurn();

  // Every visit starts sealed (ADR-0036). Only ?open=1 lands on the open card: the
  // editor's preview uses it so the sender sees the inside while writing.
  if (new URLSearchParams(location.search).get('open') === '1') {
    landOpen();
  } else {
    nextArt();
    applyFit();
    addressSideUp();
    offerSkip();
  }
})();
