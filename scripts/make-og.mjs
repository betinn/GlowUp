/**
 * Draws the preview image of the page /3x4, public/og-3x4.png, 1200 by 630: what a shared link shows in a chat
 * or a search. The person on the photos is a drawing, not anyone real. Run with `node scripts/make-og.mjs`.
 */

import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const font = (path) => `data:font/woff2;base64,${readFileSync(new URL(`../node_modules/${path}`, import.meta.url)).toString('base64')}`;
const serif = font('@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2');
const sans = font('@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2');

/** A head and shoulders drawn in flat shapes, on the background of a document photo. */
const person = `
<svg viewBox="0 0 30 40" xmlns="http://www.w3.org/2000/svg">
  <rect width="30" height="40" fill="#fff"/>
  <path d="M3 40c0-8 5-11.5 12-11.5S27 32 27 40Z" fill="#3b4a63"/>
  <path d="M12.6 26h4.8v4.2h-4.8Z" fill="#c99677"/>
  <ellipse cx="15" cy="17.4" rx="6.4" ry="8.2" fill="#d9a585"/>
  <path d="M8.3 17c-.6-6.6 2.4-10.3 6.9-10.3 4.6 0 7.4 3.4 6.6 10.1-.9-3.6-2.6-5.4-6.7-5.6-3.6.2-5.8 2.1-6.8 5.8Z" fill="#3a2a20"/>
  <ellipse cx="12.6" cy="17.6" rx=".75" ry=".55" fill="#2a1d16"/>
  <ellipse cx="17.4" cy="17.6" rx=".75" ry=".55" fill="#2a1d16"/>
  <path d="M13.4 22.4c1 .5 2.2.5 3.2 0" stroke="#9c5b4c" stroke-width=".55" fill="none" stroke-linecap="round"/>
</svg>`;

const copies = Array.from({ length: 9 }, () => `<div class="copy">${person}</div>`).join('');

const html = `<!doctype html><html><head><style>
@font-face { font-family: S; src: url(${serif}); }
@font-face { font-family: N; src: url(${sans}); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; background: #0b0b0c; color: #f4f1ec; font-family: N; overflow: hidden; position: relative; }
.glow { position: absolute; left: 690px; top: -120px; width: 820px; height: 820px; background: radial-gradient(closest-side, rgb(255 184 119 / 0.16), transparent 70%); }
.text { position: absolute; left: 72px; top: 84px; width: 560px; }
h1 { font-family: S; font-weight: 400; font-size: 92px; line-height: 0.95; letter-spacing: -0.01em; }
h1 em { color: #ffb877; }
p { margin-top: 26px; font-size: 27px; line-height: 1.35; color: rgb(244 241 236 / 0.74); }
.tag { position: absolute; left: 72px; bottom: 64px; font-size: 22px; color: rgb(244 241 236 / 0.6); }
.tag b { color: #f4f1ec; font-weight: 600; }
.sheet { position: absolute; right: 96px; top: 52px; width: 352px; height: 528px; background: #fff; border-radius: 6px; transform: rotate(4deg); box-shadow: 0 30px 80px rgb(0 0 0 / 0.5); padding: 38px 20px 0; display: grid; grid-template-columns: repeat(3, 98px); grid-auto-rows: 131px; gap: 7px 9px; justify-content: center; }
.copy svg { width: 98px; height: 131px; display: block; }
.single { position: absolute; right: 380px; top: 300px; width: 150px; height: 200px; transform: rotate(-6deg); box-shadow: 0 20px 50px rgb(0 0 0 / 0.55); border-radius: 3px; overflow: hidden; }
.single svg { width: 150px; height: 200px; display: block; }
</style></head><body>
<div class="glow"></div>
<div class="text"><h1>Foto <em>3x4</em> pronta para imprimir</h1>
<p>Rosto no tamanho certo, fundo branco e uma folha 10x15 com as cópias. Também 5x7, 2x2 dos EUA e 35x45 do visto.</p></div>
<div class="tag"><b>Glowup</b> · grátis, sem cadastro, a foto não sai do seu celular</div>
<div class="sheet">${copies}</div>
<div class="single">${person}</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: new URL('../public/og-3x4.png', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1') });
await browser.close();
