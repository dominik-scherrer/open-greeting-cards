/* Admin authentication.
 *
 * One password, held in GC_PASSWORD, for one person. The server refuses to start
 * without it: this UI writes files and publishes pages on a public domain, so
 * "no password configured" must fail closed rather than fall open (ADR-0028).
 *
 * The session is a signed cookie, not server state — nothing to expire, nothing
 * to store, and a container restart simply logs you out.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA, ensureData } from './cards.js';

const COOKIE = 'gc_admin';
const TTL_MS = 30 * 24 * 60 * 60 * 1000;   // a month; this is a personal tool
const LOCK_AFTER = 8;                       // failed attempts before the slow lane
const LOCK_MS = 15 * 60 * 1000;

export function password() {
  const p = process.env.GC_PASSWORD || '';
  return p.length ? p : null;
}

/* Signing key: explicit if given, otherwise derived once from the password and a
   random salt kept in the data directory, so sessions survive a restart but die
   if the password changes. */
let cachedKey = null;
function key() {
  if (cachedKey) return cachedKey;
  if (process.env.GC_SECRET) {
    cachedKey = crypto.createHash('sha256').update(process.env.GC_SECRET).digest();
    return cachedKey;
  }
  ensureData();
  const saltFile = path.join(DATA, '.session-salt');
  let salt;
  try {
    salt = fs.readFileSync(saltFile);
  } catch {
    salt = crypto.randomBytes(32);
    fs.writeFileSync(saltFile, salt, { mode: 0o600 });
  }
  cachedKey = crypto.createHmac('sha256', salt).update(password() || '').digest();
  return cachedKey;
}

const sign = (v) => crypto.createHmac('sha256', key()).update(v).digest('base64url');

function safeEqual(a, b) {
  const A = Buffer.from(String(a)), B = Buffer.from(String(b));
  if (A.length !== B.length) {
    // still compare, so the timing does not leak the length
    crypto.timingSafeEqual(A, A);
    return false;
  }
  return crypto.timingSafeEqual(A, B);
}

export function checkPassword(given) {
  const p = password();
  if (!p) return false;
  return safeEqual(
    crypto.createHash('sha256').update(String(given ?? '')).digest(),
    crypto.createHash('sha256').update(p).digest(),
  );
}

// --------------------------------------------------------------- the cookie
export function issue() {
  const exp = String(Date.now() + TTL_MS);
  return `${exp}.${sign(exp)}`;
}

export function valid(token) {
  if (typeof token !== 'string') return false;
  const dot = token.lastIndexOf('.');
  if (dot < 1) return false;
  const exp = token.slice(0, dot), mac = token.slice(dot + 1);
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  return safeEqual(mac, sign(exp));
}

export function cookieHeader(token, { secure }) {
  const bits = [
    `${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax',
    token ? `Max-Age=${Math.floor(TTL_MS / 1000)}` : 'Max-Age=0',
  ];
  if (secure) bits.push('Secure');
  return bits.join('; ');
}

export function fromRequest(req) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return null;
}

export const authed = (req) => valid(fromRequest(req));

// ------------------------------------------------------------- brute force
/* Deliberately crude: a personal tool behind one password does not need a store,
   it needs the eighth guess to cost fifteen minutes. */
const fails = new Map();

export function locked(ip) {
  const f = fails.get(ip);
  if (!f) return 0;
  if (Date.now() > f.until) { fails.delete(ip); return 0; }
  return f.n >= LOCK_AFTER ? Math.ceil((f.until - Date.now()) / 1000) : 0;
}

export function noteFailure(ip) {
  const f = fails.get(ip) || { n: 0, until: 0 };
  f.n += 1;
  f.until = Date.now() + LOCK_MS;
  fails.set(ip, f);
  if (fails.size > 1000) fails.clear();   // no unbounded growth
}

export function noteSuccess(ip) { fails.delete(ip); }

/* X-Forwarded-For counts only when a proxy on this machine or its private network
   sent the request, and only its last entry, which that proxy wrote itself. Anything
   else in it comes from the visitor, who could pick a new address for every guess. */
const PRIVATE = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:)/i;

export function clientIp(req) {
  const peer = (req.socket.remoteAddress || 'unknown').replace(/^::ffff:/i, '');
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd !== 'string' || !PRIVATE.test(peer)) return peer;
  return fwd.split(',').pop().trim() || peer;
}

// ---------------------------------------------------------- sealed values
/* Signed, self-describing values for everything that is not the admin cookie:
   OAuth clients, codes and tokens, and upload links. Nothing is stored. Each kind
   has its own key, so one can never pass for another, and the password is part of
   every key, so changing it revokes them all. */
const kindKey = (kind) => crypto.createHmac('sha256', key()).update(`sealed\0${kind}\0${password()}`).digest();
const mac = (kind, s) => crypto.createHmac('sha256', kindKey(kind)).update(s).digest('base64url');

export function seal(kind, data, ttlMs) {
  const s = Buffer.from(JSON.stringify(ttlMs ? { ...data, exp: Date.now() + ttlMs } : data)).toString('base64url');
  return `${s}.${mac(kind, s)}`;
}

export function unseal(kind, token) {
  const [s, m, more] = String(token || '').split('.');
  if (!s || !m || more !== undefined || !safeEqual(m, mac(kind, s))) return null;
  const data = JSON.parse(Buffer.from(s, 'base64url').toString());
  return data.exp && data.exp < Date.now() ? null : data;
}
