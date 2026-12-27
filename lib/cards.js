/* The card model: where cards live, what makes one valid, and how a card page
   is stamped. Shared by server.js (which serves them) and the export tool.

   Cards live in the DATA directory, never in the repo (ADR-0027). In production
   that is a mounted volume; in development it defaults to ./data, which is
   gitignored. A card is still just a folder with a card.json and one picture —
   the format from ADR-0006 is unchanged. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT   = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const ENGINE = path.join(ROOT, 'engine');
export const INSIDES = path.join(ENGINE, 'insides');
export const ADMIN  = path.join(ROOT, 'admin');
export const LOTTIE = path.join(ROOT, 'node_modules/lottie-web/build/player/lottie_svg.min.js');

export const DATA   = path.resolve(process.env.GC_DATA || path.join(ROOT, 'data'));
export const CARDS  = path.join(DATA, 'cards');

export const OCCASIONS = {
  christmas: 'Merry Christmas',
  birthday:  'Happy Birthday',
  newyear:   'Happy New Year',
  generic:   'Thinking of you',
};
export const ASSET_NAMES = ['inside.svg', 'inside.png', 'inside.jpg', 'inside.jpeg', 'inside.json'];
export const STILL_NAMES = ['still.svg', 'still.png', 'still.jpg', 'still.jpeg'];
export const PDF_NAME    = 'card.pdf';
/* The optional picture on the Front: any raster image, normalised to JPEG on the
   way in, or a static SVG (ADR-0030, ADR-0032). At most one exists. The portrait
   is a photo to draw from: it is working material, no route serves it, and publishing deletes it. */
export const FRONT_NAMES   = ['front.jpg', 'front.svg'];
export const PORTRAIT_NAME = 'portrait.jpg';

export function readJSON(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }
export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function fill(tpl, vars) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
}
export function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }
export function copy(from, to) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); }
export function write(p, s) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); }

/* ~60 bits, no ambiguous characters, safe anywhere in a URL or a shell. */
const ALPHABET = 'abcdefghijkmnopqrstuvwxyz23456789';
export function newId(n = 12) {
  const bytes = crypto.randomBytes(n);
  let s = '';
  for (let i = 0; i < n; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return s;
}

export function slugify(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')   // strip accents
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'card';
}

/* Playwright ships with a pinned browser build; some images preinstall their own
   and forbid downloads. Prefer whatever is actually on disk. */
export function chromiumPath() {
  for (const p of [process.env.CHROME_PATH, '/opt/pw-browsers/chromium']) {
    if (p && fs.existsSync(p)) return p;
  }
  return undefined;
}

export function ensureData() {
  fs.mkdirSync(CARDS, { recursive: true });
  return DATA;
}

// ------------------------------------------------------------------- cards
function shape(slug) {
  const dir = path.join(CARDS, slug);
  const cfgPath = path.join(dir, 'card.json');
  const cfg = readJSON(cfgPath);
  if (!cfg) return null;

  const problems = [];
  if (!cfg.shared && (!cfg.to || !String(cfg.to).trim())) problems.push('needs a name to send it to');
  if (!cfg.message || !String(cfg.message).trim()) problems.push('needs a message');
  if (!OCCASIONS[cfg.occasion])
    problems.push(`occasion "${cfg.occasion}" is not one of ${Object.keys(OCCASIONS).join(', ')}`);

  const assets = ASSET_NAMES.filter((n) => fs.existsSync(path.join(dir, n)));
  if (assets.length === 0) problems.push('needs an inside picture');
  if (assets.length > 1)   problems.push(`has more than one inside picture: ${assets.join(', ')}`);

  if (!cfg.id) {
    cfg.id = newId();
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
  }

  return {
    slug, dir, cfg, cfgPath,
    id: cfg.id,
    asset: assets[0] || null,
    still: STILL_NAMES.find((n) => fs.existsSync(path.join(dir, n))) || null,
    front: FRONT_NAMES.find((n) => fs.existsSync(path.join(dir, n))) || null,
    portrait: fs.existsSync(path.join(dir, PORTRAIT_NAME)) ? PORTRAIT_NAME : null,
    published: cfg.published === true,
    opens: readOpens(dir),
    problems,
  };
}

/* When the card was opened, and nothing about who or from where (ADR-0041). Kept beside
   card.json rather than in it, so that an opening cannot collide with the sender's typing. */
const opensFile = (dir) => path.join(dir, 'opens.json');
function readOpens(dir) {
  try {
    const { first, last, times, devices } = JSON.parse(fs.readFileSync(opensFile(dir), 'utf8'));
    return { first, last, times, devices };
  } catch { return null; }
}
export function noteOpened(card, { newDevice }) {
  const now = new Date().toISOString();
  const was = readOpens(card.dir) || { first: now, times: 0, devices: 0 };
  const next = { first: was.first, last: now, times: was.times + 1, devices: was.devices + (newDevice ? 1 : 0) };
  fs.writeFileSync(opensFile(card.dir) + '.tmp', JSON.stringify(next) + '\n');
  fs.renameSync(opensFile(card.dir) + '.tmp', opensFile(card.dir));
}
export const forgetOpens = (card) => rmrf(opensFile(card.dir));

export function readCards() {
  ensureData();
  const cards = [], problems = [];
  for (const slug of fs.readdirSync(CARDS).sort()) {
    if (slug.startsWith('.')) continue;
    const dir = path.join(CARDS, slug);
    if (!fs.statSync(dir).isDirectory()) continue;
    const card = shape(slug);
    if (!card) { problems.push(`${slug}: no readable card.json`); continue; }
    cards.push(card);
    for (const p of card.problems) problems.push(`${slug}: ${p}`);
  }
  return { cards, problems };
}

export function cardBySlug(slug) {
  if (!/^[A-Za-z0-9._-]+$/.test(slug || '')) return null;
  const dir = path.join(CARDS, slug);
  if (!dir.startsWith(CARDS) || !fs.existsSync(path.join(dir, 'card.json'))) return null;
  return shape(slug);
}

/* Card pages are addressed by the unguessable id, never by the folder name. */
export function cardById(id) {
  if (!/^[a-z0-9]{6,32}$/.test(id || '')) return null;
  return readCards().cards.find((c) => c.id === id) || null;
}

export function saveCard(card, patch) {
  const next = { ...card.cfg };
  for (const k of ['to', 'shared', 'rotate', 'occasion', 'message', 'signature', 'created', 'occasionLabel', 'published', 'publishedAt', 'drawing', 'frontText']) {
    if (k in patch) next[k] = patch[k];
  }
  fs.writeFileSync(card.cfgPath, JSON.stringify(next, null, 2) + '\n');
  return next;
}

// -------------------------------------------------------- asset -> markup
/* SVG is inlined rather than <img>-referenced so the PDF render can drive its
   animations to a settled state (ADR-0024). */
export function assetMarkup(card, which) {
  const name = which || card.asset;
  if (!name) return '';
  const ext = path.extname(name).toLowerCase();
  const file = path.join(card.dir, name);
  if (ext === '.svg') return fs.readFileSync(file, 'utf8').replace(/<\?xml[\s\S]*?\?>/, '').trim();
  if (ext === '.json') return `<div class="lottie" data-lottie="${esc(name)}"></div>`;
  return `<img src="${esc(name)}" alt="">`;
}

/* What stands where the name goes. A shared card may have none, and then reads
   "For you" on the envelope and "for you" on the front (ADR-0037). */
export function address({ to, shared }) {
  const name = String(to || '').trim();
  if (name || !shared) return { front: name, envelope: name };
  return { front: 'you', envelope: 'For you' };
}

/* What a messenger shows of the link: the name, never the occasion (ADR-0043). The hash
   is in the file name and the address, so a new name is a new picture everywhere.
   Raise the number when the drawing in lib/pdf.js changes. */
export function linkPreview(card) {
  const name = `For ${address(card.cfg).front}`;
  const hash = crypto.createHash('sha256').update(`1 ${name}`).digest('hex').slice(0, 10);
  return { name, title: `A card ${name.replace('For', 'for')}`, hash, file: path.join(card.dir, `preview-${hash}.jpg`) };
}

/* `frontSrc` overrides where the drawing is read from: the print page has no
   server behind it and embeds the file instead. The query makes a replaced
   drawing show up at once, although the file itself is cached. */
export function cardVars(card, { frontSrc } = {}) {
  const { cfg } = card;
  const src = card.front
    && (frontSrc || `${card.front}?v=${Math.floor(fs.statSync(path.join(card.dir, card.front)).mtimeMs)}`);
  return {
    FRONT_KIND: src ? 'drawing' : cfg.frontText ? 'text' : 'motif',
    FRONT_TEXT: esc(cfg.frontText || ''),
    FRONT_DRAWING: src
      ? `<img class="front-drawing" src="${esc(src)}" alt="${esc(cfg.occasionLabel || OCCASIONS[cfg.occasion] || '')}" draggable="false">`
      : '',
    OCCASION: esc(cfg.occasion),
    OCCASION_LABEL: esc(cfg.occasionLabel || OCCASIONS[cfg.occasion] || ''),
    NAME: esc(address(cfg).front),
    ENVELOPE_NAME: esc(address(cfg).envelope),
    MESSAGE: esc(cfg.message || ''),
    SIGNATURE: esc(cfg.signature || ''),
    YEAR: esc(String(cfg.created || new Date().toISOString()).slice(0, 4)),
    MOTIF: OCCASIONS[cfg.occasion]
      ? fs.readFileSync(path.join(ENGINE, 'motifs', cfg.occasion + '.svg'), 'utf8').trim()
      : '',
  };
}

/* A shared card may show a different inside picture at every opening: the defaults
   of its occasion, plus the card's own picture (as "") if it is no default at all.
   The page fetches them; the card's own picture stays embedded as the fallback (ADR-0037). */
export function rotation(card, base) {
  const { occasion, shared, rotate } = card.cfg;
  if (!shared || !rotate || !OCCASIONS[occasion]) return [];
  const defaults = (occ) => {
    const dir = path.join(INSIDES, occ);
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort() : [];
  };
  // a default of another occasion is a leftover from before the occasion was changed
  const own = card.asset && fs.readFileSync(path.join(card.dir, card.asset));
  const isDefault = own && Object.keys(OCCASIONS).some((occ) =>
    defaults(occ).some((f) => own.equals(fs.readFileSync(path.join(INSIDES, occ, f)))));
  return [...defaults(occasion).map((f) => `${base}insides/${occasion}/${f}`), ...(own && !isDefault ? [''] : [])];
}

/* Which keepsake is meant, and where it is kept: to print or to look at (ADR-0039),
   and for a rotating card with which picture. A picture that is not in the card's
   rotation is ignored. */
export function keepsake(card, { picture: name, digital = false } = {}) {
  const inRotation = name && rotation(card, '').find((f) => path.basename(f, '.svg') === name);
  return {
    digital,
    name: inRotation ? name : null,
    picture: inRotation ? path.join(ENGINE, inRotation) : null,
    file: path.join(card.dir, `card${inRotation ? `-${name}` : ''}${digital ? '.digital' : ''}.pdf`),
  };
}
export function dropPdfs(card, { keepMain = false } = {}) {
  for (const f of fs.readdirSync(card.dir)) {
    if (/^card(-[a-z-]+)?(\.digital)?\.pdf$/.test(f) && !(keepMain && f === PDF_NAME)) rmrf(path.join(card.dir, f));
  }
}

/* Stamp the card page. `base` is where the shared engine assets live — "/" when
   the server serves them at the root, "" for a flat export folder. */
export function renderCardPage(card, { base = '/', ogImage } = {}) {
  const tpl = fs.readFileSync(path.join(ENGINE, 'page.html'), 'utf8');
  const html = fill(tpl, {
    ...cardVars(card),
    CARD_ID: esc(card.id),
    ROTATION: esc(JSON.stringify(rotation(card, base))),
    INSIDE: assetMarkup(card),
    OG_IMAGE: esc(ogImage || base + 'og.png'),
    OG_TITLE: esc(linkPreview(card).title),
    LOTTIE_SCRIPT: card.asset && card.asset.endsWith('.json')
      ? `<script src="${base}lottie.min.js"></script>` : '',
  });
  return html.replaceAll('../../', base);
}
