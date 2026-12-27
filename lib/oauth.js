/* The OAuth sign-in in front of /mcp (ADR-0031).
 *
 * Agents connect to a remote MCP server through OAuth 2.1, and some through nothing
 * else, so this is the smallest server that satisfies them: discovery, dynamic client
 * registration, an authorization page that asks for the admin password, and
 * PKCE-bound codes. There is no store. Clients, codes and tokens are sealed values
 * (lib/auth.js); changing GC_PASSWORD revokes every one of them.
 *
 * Registration is open by design, so where a code may be sent is not: only to the
 * agents listed here, or to a program on the user's own machine (ADR-0044).
 */
import crypto from 'node:crypto';
import * as auth from './auth.js';
import { esc } from './cards.js';

const CODE_MS    = 2 * 60 * 1000;
const ACCESS_MS  = 60 * 60 * 1000;
const REFRESH_MS = 90 * 24 * 60 * 60 * 1000;

/* Whole addresses, compared in full. Never add one that passes the code on to an
   address of the caller's choosing, such as https://vscode.dev/redirect. */
const CALLBACKS = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
  'https://chatgpt.com/connector_platform_oauth_redirect',
  'https://www.cursor.com/agents/mcp/oauth/callback',
  'cursor://anysphere.cursor-mcp/oauth/callback',      // desktop versions before mid-2026
];
const CHATGPT = /^https:\/\/chatgpt\.com\/connector\/oauth\/[\w-]{1,200}$/;   // one address per connection

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('base64url');

function loopback(uri) {
  try {
    const u = new URL(uri);
    return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) && !u.username && !u.hash
      ? u : null;
  } catch { return null; }
}
const allowed = (uri) => typeof uri === 'string' && (CALLBACKS.includes(uri) || CHATGPT.test(uri) || !!loopback(uri));

/* A native app picks its port at run time, so the port may differ (RFC 8252). */
function matches(registered, uri) {
  if (registered === uri) return true;
  const a = loopback(registered), b = loopback(uri);
  return !!a && !!b && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}

export function authorized(req) {
  const m = /^Bearer (\S+)$/i.exec(req.headers.authorization || '');
  return !!(m && auth.unseal('access', m[1]));
}

export const challenge = (base) =>
  `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`;

// ------------------------------------------------------------ the routes
/* Returns true if the request was one of ours. `http` carries the server's reply
   helpers and `base`, the public origin. */
export async function handle(req, res, p, url, { json, text, body, base }) {
  if (p === '/.well-known/oauth-protected-resource' || p === '/.well-known/oauth-protected-resource/mcp') {
    json(res, 200, { resource: `${base}/mcp`, authorization_servers: [base], bearer_methods_supported: ['header'] });
    return true;
  }
  if (p === '/.well-known/oauth-authorization-server') {
    json(res, 200, {
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/oauth/token`,
      registration_endpoint: `${base}/oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
    });
    return true;
  }

  if (p === '/oauth/register' && req.method === 'POST') {
    let meta = null;
    try { meta = JSON.parse((await body(req, 16 * 1024)).toString()); } catch {}
    // An editor registers every address it might use. The ones we do not know are left
    // out of the registration, so no code can be sent there, and the rest still work.
    const given = meta?.redirect_uris;
    const uris = Array.isArray(given) && given.length <= 10 ? given.filter(allowed) : [];
    if (!uris.length) {
      json(res, 400, { error: 'invalid_redirect_uri', error_description: 'none of these addresses is accepted; see CALLBACKS in lib/oauth.js' });
      return true;
    }
    const name = String(meta.client_name || 'An MCP client').slice(0, 80);
    json(res, 201, {
      client_id: auth.seal('client', { uris, name }),
      client_name: name,
      redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
    return true;
  }

  if (p === '/oauth/authorize' && (req.method === 'GET' || req.method === 'POST')) {
    const q = req.method === 'GET'
      ? url.searchParams : new URLSearchParams((await body(req, 64 * 1024)).toString());
    await authorize(req, res, q, { text });
    return true;
  }

  if (p === '/oauth/token' && req.method === 'POST') {
    const [code, obj] = token(new URLSearchParams((await body(req, 64 * 1024)).toString()));
    json(res, code, obj);
    return true;
  }
  return false;
}

async function authorize(req, res, q, { text }) {
  const page = (code, html) => {
    res.setHeader('content-security-policy', "frame-ancestors 'none'");
    res.setHeader('referrer-policy', 'no-referrer');
    text(res, code, html, 'text/html; charset=utf-8');
  };

  // Until the client and its address check out, errors stay on this page.
  const client = auth.unseal('client', q.get('client_id'));
  const redirect = q.get('redirect_uri');
  if (!client || !client.uris.some((u) => matches(u, redirect))) {
    return page(400, shell('<h1>This sign-in link is not valid.</h1><p>Start again from your AI agent. If it is refused again, its address is not on the list of this server.</p>'));
  }
  const back = (params) => {
    const to = new URL(redirect);
    for (const [k, v] of Object.entries(params)) to.searchParams.set(k, v);
    if (q.get('state')) to.searchParams.set('state', q.get('state'));
    res.writeHead(302, { location: to.href, 'cache-control': 'no-store' });
    res.end();
  };
  if (q.get('response_type') !== 'code') return back({ error: 'unsupported_response_type' });
  if (q.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(q.get('code_challenge') || '')) {
    return back({ error: 'invalid_request', error_description: 'PKCE with S256 is required' });
  }

  const ask = (code, err = '') => page(code, shell(`
    <h1>Let ${esc(client.name)} write cards?</h1>
    <p>It will be able to read, write and publish your cards, but not delete them.
       You will be sent back to <b>${esc(new URL(redirect).host)}</b>.</p>
    <p>Only allow this if you have just started it yourself.</p>
    <form method="post" action="/oauth/authorize">
      ${['client_id', 'redirect_uri', 'response_type', 'code_challenge', 'code_challenge_method', 'state']
        .filter((k) => q.has(k)).map((k) => `<input type="hidden" name="${k}" value="${esc(q.get(k))}">`).join('')}
      <label for="pw">Admin password</label>
      <input id="pw" name="password" type="password" autocomplete="current-password" autofocus required>
      <p class="err" role="alert">${esc(err)}</p>
      <button type="submit">Allow</button>
    </form>`));
  if (req.method === 'GET') return ask(200);

  // The password is asked for every time, admin session or not: that makes the
  // approval deliberate, and leaves nothing for a forged request to ride on.
  const ip = auth.clientIp(req);
  const wait = auth.locked(ip);
  if (wait) return ask(429, `Too many attempts. Try again in ${Math.ceil(wait / 60)} min.`);
  if (!auth.checkPassword(q.get('password'))) {
    auth.noteFailure(ip);
    await new Promise((r) => setTimeout(r, 400));
    return ask(401, 'Wrong password.');
  }
  auth.noteSuccess(ip);
  back({
    code: auth.seal('code', {
      client: sha(q.get('client_id')), redirect, challenge: q.get('code_challenge'),
      n: crypto.randomBytes(9).toString('base64url'),
    }, CODE_MS),
  });
}

const spent = new Map();      // codes already exchanged, until they would expire anyway

function token(q) {
  const client = sha(q.get('client_id'));
  const issue = () => [200, {
    access_token: auth.seal('access', { client }, ACCESS_MS),
    token_type: 'Bearer',
    expires_in: ACCESS_MS / 1000,
    refresh_token: auth.seal('refresh', { client }, REFRESH_MS),
  }];
  const refuse = [400, { error: 'invalid_grant' }];

  if (q.get('grant_type') === 'authorization_code') {
    const c = auth.unseal('code', q.get('code'));
    for (const [n, exp] of spent) if (exp < Date.now()) spent.delete(n);
    if (!c || spent.has(c.n) || c.client !== client || c.redirect !== q.get('redirect_uri')
        || c.challenge !== sha(q.get('code_verifier'))) return refuse;
    spent.set(c.n, c.exp);
    return issue();
  }
  if (q.get('grant_type') === 'refresh_token') {
    const r = auth.unseal('refresh', q.get('refresh_token'));
    return r && r.client === client ? issue() : refuse;
  }
  return [400, { error: 'unsupported_grant_type' }];
}

// --------------------------------------------------------------- the page
export const shell = (inner) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cards</title><meta name="robots" content="noindex,nofollow">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
:root{color-scheme:dark}
html,body{height:100%;margin:0}
body{display:grid;place-items:center;background:#17140f;color:#ece4d8;
  font:14px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{width:min(340px,88vw);padding:26px;box-sizing:border-box;
  background:#1f1b16;border:1px solid #332c23;border-radius:14px}
form{display:grid;gap:12px}
h1{margin:0 0 8px;font-size:15px;font-weight:600}
p{margin:0 0 16px;color:#b5a998}
label{font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;color:#9a8f80}
input{font:inherit;color:inherit;background:#262119;border:1px solid #332c23;
  border-radius:8px;padding:10px 12px;width:100%;box-sizing:border-box}
input:focus-visible,button:focus-visible{outline:2px solid #ece4d8;outline-offset:1px}
button{font:inherit;font-size:13.5px;color:#1a1611;background:#c9743f;border:0;
  border-radius:999px;padding:9px 16px;cursor:pointer}
.err{color:#c96a5a;font-size:13px;min-height:1.2em;margin:0}
</style></head><body><main>${inner}</main></body></html>`;
