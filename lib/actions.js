/* What can be done to a card. The admin and the MCP server are two doors to the
 * same room: both call these, so neither can drift from the other.
 *
 * Anything thrown with a `status` is the caller's to fix; the rest is ours.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  INSIDES, CARDS, OCCASIONS, ASSET_NAMES, FRONT_NAMES, PORTRAIT_NAME,
  ensureData, cardBySlug, saveCard, dropPdfs, newId, slugify, write, rmrf, copy,
} from './cards.js';
import { renderPdf, renderPreview, toJpeg, isSvg } from './pdf.js';
import { draw } from './draw.js';

const FRONT_WIDTH = 1400;       // 240 dpi across an A5 cover, a few hundred KB
const PORTRAIT_WIDTH = 1024;

const bad = (message) => Object.assign(new Error(message), { status: 400 });

// ------------------------------------------------------- default pictures
export function library() {
  const out = {};
  if (!fs.existsSync(INSIDES)) return out;
  for (const occ of fs.readdirSync(INSIDES).sort()) {
    const dir = path.join(INSIDES, occ);
    if (!fs.statSync(dir).isDirectory()) continue;
    out[occ] = fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort().map((f) => ({
      name: f.replace(/\.svg$/, ''),
      file: `${occ}/${f}`,
      svg: fs.readFileSync(path.join(dir, f), 'utf8'),
    }));
  }
  return out;
}
function libraryFile(rel) {
  if (!/^[a-z0-9-]+\/[a-z0-9-]+\.svg$/.test(rel || '')) return null;
  const f = path.join(INSIDES, rel);
  return f.startsWith(INSIDES) && fs.existsSync(f) ? f : null;
}

// ------------------------------------------------------------- the card
export function createCard({ to = '', occasion = 'generic', shared = false, rotate = false }) {
  if (!Object.hasOwn(OCCASIONS, occasion)) throw bad('unknown occasion');
  ensureData();
  const stem = slugify(`${to || (shared ? 'everyone' : 'new card')}-${occasion}`);
  let slug = stem, n = 2;
  while (fs.existsSync(path.join(CARDS, slug))) slug = `${stem}-${n++}`;
  write(path.join(CARDS, slug, 'card.json'), JSON.stringify({
    to, ...(shared && { shared }), ...(rotate && { rotate }), occasion, message: '', signature: '',
    created: new Date().toISOString().slice(0, 10),
    id: newId(), published: false,
  }, null, 2) + '\n');
  const first = (library()[occasion] || [])[0];
  if (first) copy(path.join(INSIDES, first.file), path.join(CARDS, slug, 'inside.svg'));
  return slug;
}

/* the printed keepsake no longer matches the card */
const stale = (card) => dropPdfs(card);

/* A new card gets its occasion's first picture by itself. When the occasion changes and
   nobody has touched that picture, it follows, or a Christmas card keeps a bouquet. */
function swapAutomatic(card, from, to) {
  const [old, next] = [from, to].map((occ) => (library()[occ] || [])[0]);
  if (!old || !next || card.asset !== 'inside.svg') return;
  const file = path.join(card.dir, card.asset);
  if (fs.readFileSync(file, 'utf8') === old.svg) copy(path.join(INSIDES, next.file), file);
}

export function updateCard(card, patch) {
  delete patch.published; delete patch.publishedAt;   // only the actions move that
  const was = card.cfg.occasion;
  saveCard(card, patch);
  if (patch.occasion && patch.occasion !== was) swapAutomatic(card, was, patch.occasion);
  if (card.published) stale(card);
}

export async function publishCard(card) {
  if (card.problems.length) throw bad(card.problems.join(' · '));
  try {
    await renderPdf(card);
    dropPdfs(card, { keepMain: true });   // the rotated ones are made again when asked for
  } catch (e) {
    throw new Error(`could not make the printable card: ${e.message}`);
  }
  // re-read: the text may have been saved again while Chromium was busy
  saveCard(cardBySlug(card.slug) || card, { published: true, publishedAt: new Date().toISOString() });
  rmrf(path.join(card.dir, PORTRAIT_NAME));
  await renderPreview(cardBySlug(card.slug)).catch(() => {});   // the plain envelope stands in
}

export const unpublishCard = (card) => saveCard(card, { published: false });

// ----------------------------------------------------- the inside picture
export function pickInside(card, file) {
  const src = libraryFile(file);
  if (!src) throw bad('no such default picture');
  for (const old of ASSET_NAMES) rmrf(path.join(card.dir, old));
  copy(src, path.join(card.dir, 'inside.svg'));
  stale(card);
}

export function setInside(card, name, buf) {
  if (!ASSET_NAMES.includes(name)) throw bad('unsupported file type');
  if (!buf.length) throw bad('empty file');
  for (const old of ASSET_NAMES) rmrf(path.join(card.dir, old));
  fs.writeFileSync(path.join(card.dir, name), buf);
  stale(card);
}

// -------------------------------------------------------------- the front
/* The motif, a line of text, or a picture. Choosing one clears the others. */
const clearFront = (card) => { for (const n of FRONT_NAMES) rmrf(path.join(card.dir, n)); };

/* An SVG front is shown as an image, so it is sealed off from the page, but that
   also means its animations cannot be driven to their end for the PDF. */
async function checkedSvg(buf) {
  let s = buf.toString('utf8').replace(/^\uFEFF/, '').trim();
  const tag = (s.match(/<svg\b[^>]*>/i) || [''])[0];
  if (!/\bviewBox\s*=/.test(tag)) throw bad('the SVG needs a viewBox');
  if (/<(animate|set)\b|<animate(Transform|Motion)|@keyframes/i.test(s)) {
    throw bad('the front has to be still; animation belongs on the inside picture');
  }
  // optional when inlined in a page, required in a file of its own
  if (!/\bxmlns\s*=/.test(tag)) s = s.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  const out = Buffer.from(s);
  await toJpeg(out, 100);       // throws if it does not render
  return out;
}

export async function setFront(card, buf) {
  if (!buf.length) throw bad('empty file');
  const svg = isSvg(buf);
  const out = svg ? await checkedSvg(buf) : await toJpeg(buf, FRONT_WIDTH);
  if (!fs.existsSync(card.cfgPath)) throw bad('the card was deleted in the meantime');
  clearFront(card);
  fs.writeFileSync(path.join(card.dir, svg ? 'front.svg' : 'front.jpg'), out);
  saveCard(cardBySlug(card.slug) || card, { frontText: '' });
  stale(card);
}

export function setFrontText(card, text) {
  if (typeof text !== 'string' || !text.trim()) throw bad('write the text first');
  clearFront(card);
  saveCard(card, { frontText: text.trim() });
  stale(card);
}

export function removeFront(card) {
  clearFront(card);
  saveCard(card, { frontText: '' });
  stale(card);
}

export async function setPortrait(card, buf) {
  if (!buf.length) throw bad('empty file');
  if (isSvg(buf)) throw bad('a photo has to be PNG, JPEG or WebP');
  fs.writeFileSync(path.join(card.dir, PORTRAIT_NAME), await toJpeg(buf, PORTRAIT_WIDTH));
}

export const removePortrait = (card) => rmrf(path.join(card.dir, PORTRAIT_NAME));

/* The description is kept with the card, so the next attempt starts from it. */
export async function drawFront(card, { scene, title = '', footer = '', style = '' }) {
  const portrait = card.portrait ? fs.readFileSync(path.join(card.dir, card.portrait)) : null;
  await setFront(card, await draw({ scene, title, footer, style, portrait }));
  saveCard(cardBySlug(card.slug) || card, { drawing: { scene, title, footer, style } });
}
