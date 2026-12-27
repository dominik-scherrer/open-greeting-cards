/* Rendering the keepsake PDF.
 *
 * The print page is made fully self-contained first — SVG inlined, raster art as
 * a data URI, Lottie as inline animationData — so Chromium can render it from
 * setContent with no server, no temp directory and no network at all. Then every
 * animation on it is driven to its settled end, because the keepsake is the final
 * frame, not frame zero (ADR-0016, ADR-0024).
 *
 * One browser is kept warm between renders and dropped after a minute idle: a
 * card is published now and then, not continuously.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import {
  ROOT, ENGINE, LOTTIE, keepsake, linkPreview, chromiumPath, address, esc, cardVars, assetMarkup, fill, rmrf,
} from './cards.js';

const SETTLE_CAP = 5000;     // ms a looping animation may run before the frame is taken
const IDLE_MS    = 60_000;

let browser = null;
let idleTimer = null;
let launching = null;

async function getBrowser() {
  if (browser) return browser;
  if (launching) return launching;
  launching = chromium.launch({
    executablePath: chromiumPath(),
    args: [
      '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--no-proxy-server',
      '--no-default-browser-check', '--disable-background-networking',
      '--disable-component-update', '--disable-sync', '--metrics-recording-only',
      '--mute-audio',
    ],
  }).then((b) => {
    browser = b;
    launching = null;
    b.on('disconnected', () => { browser = null; });
    return b;
  }).catch((e) => {
    launching = null;
    if (/Executable doesn't exist|please run|install/i.test(String(e.message))) {
      throw new Error('Chromium is missing — run: npx playwright install chromium');
    }
    throw e;
  });
  return launching;
}

function touchIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    const b = browser;
    browser = null;
    if (b) { try { await b.close(); } catch {} }
  }, IDLE_MS);
  idleTimer.unref?.();
}

export async function closeBrowser() {
  clearTimeout(idleTimer);
  const b = browser;
  browser = null;
  if (b) { try { await b.close(); } catch {} }
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' };
const dataUri = (file) =>
  `data:${MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'};base64,` +
  fs.readFileSync(file).toString('base64');

/* The server has hardly any fonts installed, so the keepsake brings its own. */
const FONT_DIR = path.join(ROOT, 'node_modules/@fontsource/eb-garamond/files');
const fonts = () => ['normal', 'italic'].flatMap((style) => [
  ['latin-ext', 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C0'],
  ['latin', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212'],
].map(([set, range]) => `@font-face{font-family:"Card Serif";font-style:${style};unicode-range:${range};src:url(data:font/woff2;base64,${
  fs.readFileSync(path.join(FONT_DIR, `eb-garamond-${set}-400-${style}.woff2`)).toString('base64')})}`)).join('\n');

/* Everything the print page needs, embedded in the print page. `picture` is a default
   picture to print instead of the card's own (ADR-0037). */
function selfContainedPrintHtml(card, { picture, digital }) {
  const which = picture ? null : card.still || card.asset;
  const ext = path.extname(which || '').toLowerCase();
  let still = picture ? fs.readFileSync(picture, 'utf8') : assetMarkup(card, which);
  let script = '';

  if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
    still = `<img src="${dataUri(path.join(card.dir, which))}" alt="">`;
  } else if (ext === '.json') {
    const anim = fs.readFileSync(path.join(card.dir, which), 'utf8');
    still = `<div class="lottie" id="lot"></div>`;
    script = `<script>${fs.readFileSync(LOTTIE, 'utf8')}</script>
<script>window.__lottie=[lottie.loadAnimation({container:document.getElementById('lot'),
  renderer:'svg',loop:false,autoplay:false,animationData:${anim}})];</script>`;
  }

  const tpl = fs.readFileSync(path.join(ENGINE, 'print.html'), 'utf8');
  return fill(tpl, {
    ...cardVars(card, { frontSrc: card.front && dataUri(path.join(card.dir, card.front)) }),
    PDF_TITLE: `Card for ${esc(address(card.cfg).front)}${digital ? '' : ' — print double-sided, flip on short edge, fold down the middle'}`,
    FORMAT: digital ? 'digital' : 'print',
    PAGE_SIZE: digital ? '148.5mm 210mm' : 'A4 landscape',
    FONTS: fonts(),
    STILL: still,
    LOTTIE_SCRIPT: script,
  });
}

async function settle(page) {
  await page.evaluate(async (cap) => {
    for (const svg of document.querySelectorAll('svg')) {
      try { svg.setCurrentTime(cap / 1000); svg.pauseAnimations(); } catch {}
    }
    for (const a of document.getAnimations()) {
      try { a.finish(); }
      catch { try { a.currentTime = cap; a.pause(); } catch {} }
    }
    if (window.__lottie) {
      for (const l of window.__lottie) {
        await Promise.race([
          new Promise((r) => (l.isLoaded ? r() : l.addEventListener('DOMLoaded', r))),
          new Promise((r) => setTimeout(r, 4000)),
        ]);
        if (!l.isLoaded) { window.__lottieFailed = true; continue; }
        l.goToAndStop(Math.max(0, l.totalFrames - 1), true);
      }
    }
  }, SETTLE_CAP);
  if (await page.evaluate(() => !!window.__lottieFailed))
    throw new Error('the inside picture did not load — the keepsake would print blank');
  await page.waitForTimeout(150);
}

/* A few words are set large, as long as they leave the page airy; a long message as
   small as it has to be to fit. */
async function fitText(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const words = document.querySelector('.words');
    const s = getComputedStyle(words.parentElement);
    const room = words.parentElement.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
    for (let pt = 26; pt >= 7; pt -= 0.5) {
      words.style.fontSize = pt + 'pt';
      if (words.scrollHeight <= room * (pt > 19 ? 0.45 : 1)) return;
    }
  });
}

/* Render a keepsake next to the card, by default the one to print. Returns its path.
   Several people may ask for the same one at once: they share one render, and the
   file only appears when it is complete. */
const rendering = new Map();
export function renderPdf(card, which = keepsake(card)) {
  const { file } = which;
  if (!rendering.has(file)) {
    rendering.set(file, render(card, which).finally(() => rendering.delete(file)));
  }
  return rendering.get(file);
}

async function render(card, which) {
  if (!card.asset) throw new Error('the card has no inside picture');
  const b = await getBrowser();
  const page = await b.newPage({ viewport: { width: 1240, height: 900 } });
  try {
    // nothing on the page needs the network, so artwork does not get to use it
    await page.route('**/*', (r) => r.abort());
    await page.setContent(selfContainedPrintHtml(card, which), { waitUntil: 'load' });
    await settle(page);
    await fitText(page);
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });
    fs.writeFileSync(which.file + '.tmp', pdf);
    fs.renameSync(which.file + '.tmp', which.file);
    return which.file;
  } finally {
    await page.close().catch(() => {});
    touchIdle();
  }
}

/* The picture a messenger shows with the link: the address side of the envelope, lying
   on its side to fill the frame, with a stamp that keeps the occasion to itself. */
const previewHtml = (name) => `<!doctype html><meta charset="utf-8"><style>${fonts()}
html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{background:radial-gradient(120% 100% at 50% 10%,#2a2521 0%,#1d1a17 62%);display:grid;place-items:center}
.env{position:relative;width:1010px;height:530px;border-radius:14px;background:#f1e9dc;
  transform:rotate(-2deg);box-shadow:0 26px 60px rgba(0,0,0,.55)}
.mail{position:absolute;top:30px;right:34px;width:290px}
.to{position:absolute;left:70px;right:70px;top:190px;height:270px;display:flex;align-items:center;justify-content:center}
.to span{font:italic 130px/1.12 "Card Serif",Georgia,serif;color:#2b2622;text-align:center;text-wrap:balance;overflow-wrap:anywhere}
</style><div class="env"><svg class="mail" viewBox="0 0 290 160">
  <rect x="172" y="4" width="112" height="136" fill="#fffdf8" stroke="#f1e9dc" stroke-width="9" stroke-dasharray="0 12.4" stroke-linecap="round"/>
  <rect x="184" y="16" width="88" height="112" fill="#f3dfd3" stroke="#b4472f" stroke-width="1.6"/>
  <circle cx="228" cy="72" r="27" fill="#b4472f"/><circle cx="228" cy="72" r="16.5" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="2.6"/>
  <g fill="none" stroke="#2b2622" stroke-width="2.6" opacity=".38" transform="rotate(-7 120 90)">
    <circle cx="66" cy="92" r="46"/><circle cx="66" cy="92" r="31"/>
    <path d="M118 62q13-10 26 0t26 0 26 0 26 0M118 82q13-10 26 0t26 0 26 0 26 0M118 102q13-10 26 0t26 0 26 0 26 0M118 122q13-10 26 0t26 0 26 0 26 0"/>
  </g></svg><div class="to"><span>${esc(name)}</span></div></div>`;

export function renderPreview(card) {
  const which = linkPreview(card);
  if (fs.existsSync(which.file)) return Promise.resolve(which.file);
  if (!rendering.has(which.file)) {
    rendering.set(which.file, drawPreview(card, which).finally(() => rendering.delete(which.file)));
  }
  return rendering.get(which.file);
}

async function drawPreview(card, { name, file }) {
  const b = await getBrowser();
  const page = await b.newPage({ viewport: { width: 1200, height: 630 } });
  try {
    await page.route('**/*', (r) => r.abort());
    await page.setContent(previewHtml(name), { waitUntil: 'load' });
    await page.evaluate(async () => {
      await document.fonts.ready;
      const box = document.querySelector('.to'), t = box.firstChild;
      for (let px = 130; px >= 34 && (t.offsetHeight > box.clientHeight || t.scrollWidth > box.clientWidth); px -= 4) t.style.fontSize = px + 'px';
    });
    const jpg = await page.screenshot({ type: 'jpeg', quality: 86 });
    for (const f of fs.readdirSync(card.dir)) if (/^preview-\w+\.jpg$/.test(f)) rmrf(path.join(card.dir, f));
    fs.writeFileSync(file + '.tmp', jpg);
    fs.renameSync(file + '.tmp', file);
    return file;
  } finally {
    await page.close().catch(() => {});
    touchIdle();
  }
}

const magic = (buf) =>
  buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'image/jpeg'
  : buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? 'image/png'
  : buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp'
  : isSvg(buf) ? 'image/svg+xml'
  : null;

export const isSvg = (buf) => /^\uFEFF?\s*<(\?xml|!--|!doctype svg|svg[\s>])/i.test(buf.toString('utf8', 0, 200));

/* Any PNG, JPEG, WebP or SVG in, one bounded JPEG out. Re-encoding also drops the
   metadata, so a phone photo does not carry its GPS position along. */
export async function toJpeg(buf, maxWidth, quality = 0.86) {
  const type = magic(buf);
  if (!type) throw Object.assign(new Error('PNG, JPEG, WebP or SVG only'), { status: 400 });
  const b = await getBrowser();
  const page = await b.newPage();
  try {
    const out = await page.evaluate(async ({ src, maxWidth, quality, vector }) => {
      const img = new Image();
      img.src = src;
      try { await img.decode(); } catch { return null; }
      const k = vector ? maxWidth / img.naturalWidth : Math.min(1, maxWidth / img.naturalWidth);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', quality).split(',')[1];
    }, { src: `data:${type};base64,${buf.toString('base64')}`, maxWidth, quality, vector: type === 'image/svg+xml' });
    if (!out) throw Object.assign(new Error('that image could not be read'), { status: 400 });
    return Buffer.from(out, 'base64');
  } finally {
    await page.close().catch(() => {});
    touchIdle();
  }
}
