/* Generates engine/og.png — the sealed envelope that stands in when a card's
   own link preview cannot be rendered (ADR-0043). Committed as a file so the server needs no Chromium at boot.

     node tools/make-og.js
*/
import path from 'node:path';
import { chromium } from 'playwright';
import { ENGINE, chromiumPath } from '../lib/cards.js';

const HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{background:radial-gradient(120% 100% at 50% 10%,#2a2521 0%,#1d1a17 62%);
display:grid;place-items:center;font-family:Georgia,serif}
.wrap{transform:rotate(-4deg);filter:drop-shadow(0 30px 60px rgba(0,0,0,.55))}
svg{width:430px;height:auto;display:block}
</style></head><body><div class="wrap">
<svg viewBox="0 0 162 224" xmlns="http://www.w3.org/2000/svg">
  <rect x=".5" y=".5" width="161" height="223" rx="5" fill="#f1e9dc"/>
  <path d="M1 5 L79 114 L1 219" stroke="#e2d6c3" stroke-width="1" fill="none"/>
  <path d="M161 5 L83 114 L161 219" stroke="#e2d6c3" stroke-width="1" fill="none"/>
  <path d="M4 220 L81 128 L158 220" stroke="#e2d6c3" stroke-width="1" fill="none"/>
  <path d="M5 1 H157 a5 5 0 0 1 4 5 L83 114 a3 3 0 0 1 -4 0 L1 6 a5 5 0 0 1 4 -5 Z"
        fill="#ece2d2" stroke="#e2d6c3" stroke-width="1"/>
  <circle cx="81" cy="110" r="9" fill="#b4472f"/>
  <circle cx="81" cy="110" r="5.4" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1"/>
</svg></div></body></html>`;

const browser = await chromium.launch({
  executablePath: chromiumPath(),
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--no-proxy-server',
         '--disable-background-networking'],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(HTML, { waitUntil: 'load' });
await page.screenshot({ path: path.join(ENGINE, 'og.png') });
await browser.close();
console.log('  · engine/og.png');
