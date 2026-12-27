/* Greeting Cards — the server.
 *
 *   GC_PASSWORD=... GC_DATA=/data node server.js
 *
 * One process serves two very different audiences:
 *
 *   ·  the cards, publicly, at /c/<id>/ — no auth, no cookies, nothing reachable
 *      until the card is published (ADR-0029), and all that is kept of a visit is
 *      that the card was opened, and when (ADR-0041)
 *   ·  the admin, at /admin, behind one password (ADR-0028), and the same
 *      actions as MCP tools at /mcp, behind an OAuth sign-in (ADR-0031)
 *
 * Cards live in the data directory, which is a mounted volume in production and
 * never part of the repo (ADR-0027).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  ENGINE, ADMIN, DATA, LOTTIE, OCCASIONS, ASSET_NAMES, PDF_NAME, FRONT_NAMES,
  ensureData, readCards, cardBySlug, cardById, renderCardPage, keepsake, linkPreview,
  noteOpened, forgetOpens, slugify, esc, rmrf,
} from './lib/cards.js';
import { renderPdf, renderPreview, closeBrowser } from './lib/pdf.js';
import * as auth from './lib/auth.js';
import * as act from './lib/actions.js';
import * as oauth from './lib/oauth.js';
import * as mcp from './lib/mcp.js';
import { canDraw } from './lib/draw.js';
import { readTones, saveTones } from './lib/style.js';

const PORT = Number(process.env.PORT) || 8080;
const setImage = { front: act.setFront, portrait: act.setPortrait };

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
};

// ------------------------------------------------------------------ replies
const json = (res, code, obj) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
};
const text = (res, code, s, type = 'text/plain; charset=utf-8') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(s);
};
/* Artwork is inlined into the card page, and some of it is written by an LLM. The
   page shares an origin with the admin, so scripts inside a picture must not run:
   only our own files may. Lottie expressions need eval, hence the exception. */
function cardPolicy(res, card, nonce) {
  const lottie = card.asset && card.asset.endsWith('.json');
  res.setHeader('content-security-policy',
    `script-src 'self'${lottie ? " 'unsafe-eval'" : ''}${nonce ? ` 'nonce-${nonce}'` : ''}; object-src 'none'; base-uri 'none'; form-action 'none'`);
  res.setHeader('x-content-type-options', 'nosniff');
}
function sendArt(res, file, opts) {
  res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
  res.setHeader('x-content-type-options', 'nosniff');
  return sendFile(res, file, opts);
}
const notFound = (res) => text(res, 404, 'not found');

function sendFile(res, file, { cache = 'no-store', download } = {}) {
  if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return notFound(res);
  const headers = {
    'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'cache-control': cache,
  };
  if (download) headers['content-disposition'] = `attachment; filename="${download}"`;
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}

function body(req, limit = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    req.on('data', (c) => {
      n += c.length;
      if (n > limit) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
const jsonBody = async (req) => { try { return JSON.parse((await body(req)).toString() || '{}'); } catch { return {}; } };

const isHttps = (req) =>
  req.headers['x-forwarded-proto'] === 'https' || process.env.GC_SECURE_COOKIE === '1';

/* Lets the admin push text straight into the live preview: reloading the iframe
   on every keystroke would restart the ceremony. */
const previewBridge = (nonce) => `<script nonce="${nonce}">
addEventListener('message', function (e) {
  var d = e.data; if (!d || d.t !== 'card') return;
  document.documentElement.dataset.occasion = d.occasion || 'generic';
  var set = function (sel, v) {
    document.querySelectorAll(sel).forEach(function (el) { el.textContent = v; });
  };
  set('.front-name', d.front);
  set('.env-name', d.envelope);
  set('.front-occ', d.label);
  set('.msg, .r-msg', d.message);
  set('.sig, .r-sig', d.signature);
  var mark = document.querySelector('.back-inner');
  if (mark) mark.textContent = 'made for you · ' + d.year;
});
<\/script>`;

// --------------------------------------------------------------- the server
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { return notFound(res); }

  try {
    if (p === '/healthz') return text(res, 200, 'ok');

    // ================================================== public: the cards
    const mCard = p.match(/^\/c\/([a-z0-9]+)\/?(.*)$/);
    if (mCard) {
      const card = cardById(mCard[1]);
      // An unpublished card does not exist as far as the world is concerned,
      // and says so the same way a wrong id does.
      if (!card || !card.published) return notFound(res);
      const rest = mCard[2];

      if (rest === '' || rest === 'index.html') {
        if (!p.endsWith('/')) { res.writeHead(301, { location: p + '/' }); return res.end(); }
        renderPreview(card).catch(() => {});      // a messenger asks for it next
        cardPolicy(res, card);
        return text(res, 200, renderCardPage(card, { base: '/', ogImage: ogUrl(req, card) }), TYPES['.html']);
      }
      // sent by the page once the inside is showing; the sender's own visits do not count
      if (rest === 'opened') {
        if (req.method !== 'POST') return notFound(res);
        const newDevice = (await body(req, 64)).toString() === 'new';
        if (!auth.authed(req)) noteOpened(card, { newDevice });
        res.writeHead(204, { 'cache-control': 'no-store' });
        return res.end();
      }
      if (rest === PDF_NAME) {
        // to print or to look at, and of a rotating card the picture that was on screen
        const q = url.searchParams;
        const which = keepsake(card, { picture: q.get('picture'), digital: q.get('format') === 'digital' });
        if (!fs.existsSync(which.file)) { try { await renderPdf(card, which); } catch { return notFound(res); } }
        return sendFile(res, which.file, { cache: 'public, max-age=3600', download: keepsakeName(card, which) });
      }
      if (rest === 'preview.jpg') {
        try { return sendFile(res, await renderPreview(card), { cache: 'public, max-age=3600' }); }
        catch { return sendFile(res, path.join(ENGINE, 'og.png')); }
      }
      if (ASSET_NAMES.includes(rest) || FRONT_NAMES.includes(rest)) {
        return sendArt(res, path.join(card.dir, rest), { cache: 'public, max-age=3600' });
      }
      return notFound(res);
    }

    // =============================================== public: shared engine
    if (p === '/engine.css' || p === '/engine.js') {
      return sendFile(res, path.join(ENGINE, p.slice(1)), { cache: 'public, max-age=600' });
    }
    if (p === '/favicon.svg' || p === '/og.png') {
      return sendFile(res, path.join(ENGINE, p.slice(1)), { cache: 'public, max-age=3600' });
    }
    if (/^\/insides\/[a-z]+\/[a-z-]+\.svg$/.test(p)) {
      return sendArt(res, path.join(ENGINE, p.slice(1)), { cache: 'public, max-age=3600' });
    }
    if (p === '/lottie.min.js') return sendFile(res, LOTTIE, { cache: 'public, max-age=3600' });
    if (p === '/robots.txt') return text(res, 200, 'User-agent: *\nDisallow: /\n');
    if (p === '/') return text(res, 200, LANDING, TYPES['.html']);

    // ============================================================ agents
    if (await oauth.handle(req, res, p, url, { json, text, body, base: baseUrl(req) })) return;

    if (p === '/mcp') {
      if (!oauth.authorized(req)) {
        res.setHeader('www-authenticate', oauth.challenge(baseUrl(req)));
        return json(res, 401, { error: 'sign in first' });
      }
      if (req.method !== 'POST') { res.setHeader('allow', 'POST'); return json(res, 405, { error: 'POST only' }); }
      let msg;
      try { msg = JSON.parse((await body(req, 4 * 1024 * 1024)).toString()); }
      catch { return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'not JSON' } }); }
      const reply = await mcp.answer(msg, baseUrl(req));
      if (!reply) { res.writeHead(202); return res.end(); }
      return json(res, 200, reply);
    }

    // an upload link handed out by the MCP server: the token is the permission
    const mUp = p.match(/^\/upload\/([\w.-]+)$/);
    if (mUp) {
      const t = auth.unseal('upload', mUp[1]);
      const card = t && cardById(t.id);
      if (!card) return text(res, 404, oauth.shell('<h1>This upload link has expired.</h1><p>Ask your AI agent for a new one.</p>'), TYPES['.html']);
      if (req.method === 'POST') {
        await setImage[t.kind](card, await body(req));
        return json(res, 200, { ok: true });
      }
      return text(res, 200, uploadPage(card, t.kind), TYPES['.html']);
    }

    // ========================================================== the admin
    if (p === '/admin' || p === '/admin/') {
      if (!auth.authed(req)) return text(res, 200, loginPage(), TYPES['.html']);
      return sendFile(res, path.join(ADMIN, 'admin.html'));
    }

    if (p === '/admin/login' && req.method === 'POST') {
      const ip = auth.clientIp(req);
      const wait = auth.locked(ip);
      if (wait) return json(res, 429, { error: `too many attempts — try again in ${Math.ceil(wait / 60)} min` });
      const { password } = await jsonBody(req);
      if (!auth.checkPassword(password)) {
        auth.noteFailure(ip);
        await new Promise((r) => setTimeout(r, 400));     // a beat, on every miss
        return json(res, 401, { error: 'wrong password' });
      }
      auth.noteSuccess(ip);
      res.setHeader('set-cookie', auth.cookieHeader(auth.issue(), { secure: isHttps(req) }));
      return json(res, 200, { ok: true });
    }

    if (p === '/admin/logout' && req.method === 'POST') {
      res.setHeader('set-cookie', auth.cookieHeader('', { secure: isHttps(req) }));
      return json(res, 200, { ok: true });
    }

    if (p === '/admin/admin.css' || p === '/admin/admin.js') {
      return sendFile(res, path.join(ADMIN, path.basename(p)));
    }

    // everything below this line needs a session
    if (p.startsWith('/admin/')) {
      if (!auth.authed(req)) return json(res, 401, { error: 'not signed in' });
      return admin(req, res, p, url);
    }

    return notFound(res);
  } catch (e) {
    if (!e.status) console.error(e);
    return json(res, e.status || 500, { error: String((e && e.message) || e) });
  }
});

// --------------------------------------------------------------- admin api
async function admin(req, res, p, url) {
  if (p === '/admin/api/cards' && req.method === 'GET') {
    const { cards } = readCards();
    return json(res, 200, {
      occasions: OCCASIONS,
      canDraw: canDraw(),
      cards: cards.map((c) => ({
        slug: c.slug, id: c.id, asset: c.asset, front: !!c.front, portrait: !!c.portrait, problems: c.problems,
        ...c.cfg, published: c.published, opens: c.opens,
      })),
    });
  }

  if (p === '/admin/api/insides' && req.method === 'GET') return json(res, 200, act.library());

  if (p === '/admin/api/style' && req.method === 'GET') return json(res, 200, { tones: readTones() });
  if (p === '/admin/api/style' && req.method === 'PUT') {
    const { tones } = await jsonBody(req);
    if (!Array.isArray(tones)) return json(res, 400, { error: 'no tones given' });
    return json(res, 200, { tones: saveTones(tones) });
  }

  if (p === '/admin/api/card' && req.method === 'POST') {
    return json(res, 200, { slug: act.createCard(await jsonBody(req)) });
  }

  const m = p.match(/^\/admin\/api\/card\/([^/]+)(?:\/(publish|unpublish|opens))?$/);
  if (m) {
    const card = cardBySlug(m[1]);
    if (!card) return notFound(res);
    const action = m[2];

    if (!action && req.method === 'PUT') {
      act.updateCard(card, await jsonBody(req));
      return json(res, 200, { ok: true });
    }
    if (!action && req.method === 'DELETE') {
      rmrf(card.dir);
      return json(res, 200, { ok: true });
    }
    if (action === 'publish' && req.method === 'POST') {
      await act.publishCard(card);
      return json(res, 200, { ok: true, url: `/c/${card.id}/` });
    }
    if (action === 'opens' && req.method === 'DELETE') {
      forgetOpens(card);
      return json(res, 200, { ok: true });
    }
    if (action === 'unpublish' && req.method === 'POST') {
      act.unpublishCard(card);
      return json(res, 200, { ok: true });
    }
  }

  const mAsset = p.match(/^\/admin\/api\/asset\/([^/]+)(?:\/(pick))?$/);
  if (mAsset && req.method === 'POST') {
    const card = cardBySlug(mAsset[1]);
    if (!card) return notFound(res);
    if (mAsset[2] === 'pick') act.pickInside(card, (await jsonBody(req)).file);
    else act.setInside(card, url.searchParams.get('name') || '', await body(req));
    return json(res, 200, { ok: true, asset: 'inside.svg' });
  }

  // the front drawing, and the photo it may be drawn from
  const mFront = p.match(/^\/admin\/api\/(front|portrait)\/([^/]+)(?:\/(draw|text))?$/);
  if (mFront) {
    const [, kind, slug, how] = mFront;
    const card = cardBySlug(slug);
    if (!card) return notFound(res);
    if (how && (kind !== 'front' || req.method !== 'POST')) return notFound(res);
    if (how === 'draw') await act.drawFront(card, await jsonBody(req));
    else if (how === 'text') act.setFrontText(card, (await jsonBody(req)).text);
    else if (req.method === 'POST') await setImage[kind](card, await body(req));
    else if (req.method === 'DELETE') (kind === 'front' ? act.removeFront : act.removePortrait)(card);
    else return notFound(res);
    return json(res, 200, { ok: true });
  }

  // live preview — unpublished content, so it lives behind the session
  const mPrev = p.match(/^\/admin\/preview\/([^/]+)\/?(.*)$/);
  if (mPrev) {
    const card = cardBySlug(mPrev[1]);
    if (!card) return notFound(res);
    const rest = mPrev[2];
    if (rest === '' || rest === 'index.html') {
      if (!card.asset) return text(res, 200, NO_ASSET, TYPES['.html']);
      const nonce = crypto.randomBytes(12).toString('base64');
      cardPolicy(res, card, nonce);
      const html = renderCardPage(card, { base: '/' }).replace('</body>', () => previewBridge(nonce) + '\n</body>');
      return text(res, 200, html, TYPES['.html']);
    }
    if (ASSET_NAMES.includes(rest) || FRONT_NAMES.includes(rest)) return sendArt(res, path.join(card.dir, rest));
    return notFound(res);
  }

  return notFound(res);
}

// ------------------------------------------------------------------ pieces
const keepsakeName = (card, { name, digital }) =>
  ['card', card.cfg.to && slugify(card.cfg.to), name, digital ? 'digital' : 'print'].filter(Boolean).join('-') + '.pdf';

function baseUrl(req) {
  const base = (process.env.GC_BASE_URL || '').replace(/\/+$/, '');
  if (base) return base;
  const host = req.headers.host;
  return host ? `${isHttps(req) ? 'https' : 'http'}://${host}` : '';
}
const ogUrl = (req, card) => `${baseUrl(req)}/c/${card.id}/preview.jpg?v=${linkPreview(card).hash}`;

const uploadPage = (card, kind) => oauth.shell(`
  <h1>${kind === 'front' ? 'A picture for the front' : 'A photo to draw from'}</h1>
  <p>For the card to ${esc(card.cfg.to || (card.cfg.shared ? 'everyone' : 'someone'))}. PNG, JPEG${kind === 'front' ? ', WebP or SVG.'
    : ' or WebP. It is sent to the image model when the front is drawn, and deleted when the card is published.'}</p>
  <form id="f">
    <label for="file">Image</label>
    <input id="file" type="file" accept="image/png,image/jpeg,image/webp${kind === 'front' ? ',image/svg+xml' : ''}" required>
    <p class="err" id="note" role="status"></p>
    <button type="submit" id="go">Upload</button>
  </form>
  <script>
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const note = document.getElementById('note'), go = document.getElementById('go');
    go.disabled = true; note.textContent = 'Uploading…';
    try {
      const r = await fetch(location.href, { method: 'POST', body: document.getElementById('file').files[0] });
      note.textContent = r.ok ? 'Done. You can go back to the chat.'
        : (await r.json().catch(() => ({}))).error || 'That did not work.';
    } catch { note.textContent = 'That did not work.'; }
    go.disabled = false;
  });
  <\/script>`);

const LANDING = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cards</title><meta name="robots" content="noindex,nofollow">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>html,body{height:100%;margin:0;display:grid;place-items:center;background:#1d1a17;
color:#6d635a;font:15px/1.6 system-ui,sans-serif}p{max-width:24rem;text-align:center;padding:1rem}</style>
</head><body><p>Nothing to see here. A card lives at its own link.</p></body></html>`;

const NO_ASSET = `<!doctype html><meta charset="utf-8"><style>
html,body{height:100%;margin:0;display:grid;place-items:center;background:#1d1a17;
color:#6d635a;font:14px/1.6 system-ui,sans-serif;text-align:center;padding:2rem}
</style><p>Add an inside picture to see the card.</p>`;

const loginPage = () => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cards — sign in</title><meta name="robots" content="noindex,nofollow">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
:root{color-scheme:dark}
html,body{height:100%;margin:0}
body{display:grid;place-items:center;background:#17140f;color:#ece4d8;
  font:14px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
form{display:grid;gap:12px;width:min(320px,88vw);padding:26px;
  background:#1f1b16;border:1px solid #332c23;border-radius:14px}
h1{margin:0 0 4px;font-size:15px;font-weight:600}
label{font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;color:#9a8f80}
input{font:inherit;color:inherit;background:#262119;border:1px solid #332c23;
  border-radius:8px;padding:10px 12px;width:100%;box-sizing:border-box}
input:focus-visible{outline:2px solid #c9743f;outline-offset:1px}
button{font:inherit;font-size:13.5px;color:#1a1611;background:#c9743f;border:0;
  border-radius:999px;padding:9px 16px;cursor:pointer}
.err{color:#c96a5a;font-size:13px;min-height:1.2em;margin:0}
</style></head><body>
<form id="f" autocomplete="on">
  <h1>Cards</h1>
  <label for="pw">Password</label>
  <input id="pw" name="password" type="password" autocomplete="current-password" autofocus>
  <p class="err" id="err" role="alert"></p>
  <button type="submit">Sign in</button>
</form>
<script>
document.getElementById('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.getElementById('err');
  err.textContent = '';
  const r = await fetch('/admin/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: document.getElementById('pw').value }),
  });
  if (r.ok) location.href = '/admin';
  else err.textContent = (await r.json().catch(() => ({}))).error || 'could not sign in';
});
<\/script></body></html>`;

// ------------------------------------------------------------------- start
if (!auth.password()) {
  console.error([
    '',
    '  GC_PASSWORD is not set.',
    '',
    '  The admin writes cards and publishes pages, so it will not run without a',
    '  password. Set one and start again:',
    '',
    '      GC_PASSWORD=... node server.js',
    '',
  ].join('\n'));
  process.exit(1);
}

ensureData();
server.listen(PORT, () => {
  console.log(`\n  Greeting Cards`);
  console.log(`  listening on :${PORT}`);
  console.log(`  data         ${DATA}`);
  console.log(`  admin        /admin\n`);
  // cards published before there were previews; one at a time, nobody is waiting
  (async () => {
    for (const c of readCards().cards) if (c.published) await renderPreview(c);
  })().catch((e) => console.error('link previews:', e.message));
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    server.close();
    await closeBrowser();
    process.exit(0);
  });
}
