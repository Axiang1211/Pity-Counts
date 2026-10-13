#!/usr/bin/env node
/**
 * Render every logo asset in public/brand/ from the two sources in brand-src/:
 *   logo.svg — full logo: the Dreamsworld mascot (from the dreamsworldWEB project) over a gacha
 *              pull — fanned 4★/5★/3★ cards, golden burst, ★★★★★ ribbon
 *   mark.svg — small-size mark: mascot head in a round frame + a gold ★ badge (favicons)
 *
 *   npm run brand:build
 *
 * Needs a Chromium: set CHROME_PATH, or run `npx playwright-core install chromium` once.
 */
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'brand-src');
const OUT = join(ROOT, 'public', 'brand');

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  if (existsSync(base)) {
    for (const d of readdirSync(base).filter((n) => n.startsWith('chromium-')).sort().reverse()) {
      for (const sub of ['chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-win/chrome.exe', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) {
        if (existsSync(join(base, d, sub))) return join(base, d, sub);
      }
    }
  }
  return undefined; // let playwright-core use its own download
}

const browser = await chromium.launch({ executablePath: chromePath(), args: ['--allow-file-access-from-files'] });

/** Render an SVG file (it references sibling images, so it must be opened as a document). */
async function renderSvg(file, size, background = 'transparent') {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.goto(pathToFileURL(join(SRC, file)).href);
  await page.evaluate((bg) => {
    const svg = document.documentElement;
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.style.background = bg;
  }, background);
  await page.waitForFunction(() => [...document.querySelectorAll('image')].every((i) => i.getBBox().width > 0));
  await page.waitForTimeout(200);
  const png = await page.screenshot({ omitBackground: background === 'transparent' });
  await page.close();
  return png;
}

/** Re-encode a PNG through a canvas (WebP for in-page images, much smaller than PNG). */
async function toWebp(png, quality = 0.9) {
  const page = await browser.newPage();
  const b64 = await page.evaluate(
    async ({ src, q }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      return c.toDataURL('image/webp', q).split(',')[1];
    },
    { src: `data:image/png;base64,${png.toString('base64')}`, q: quality },
  );
  await page.close();
  return Buffer.from(b64, 'base64');
}

/** Minimal .ico containing PNG-encoded images (supported by every current browser). */
function toIco(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

await mkdir(OUT, { recursive: true });
const write = async (name, data) => {
  await writeFile(join(OUT, name), data);
  console.log(`${name.padEnd(24)} ${(data.length / 1024).toFixed(1)} KB`);
};

// Full logo
const logo512 = await renderSvg('logo.svg', 512);
await write('logo-512.webp', await toWebp(logo512));
await write('logo-256.webp', await toWebp(await renderSvg('logo.svg', 256)));
await write('icon-512.png', logo512);
await write('icon-192.png', await renderSvg('logo.svg', 192));
await write('logo-120.png', await renderSvg('logo.svg', 120));
await write('apple-touch-icon.png', await renderSvg('logo.svg', 180, '#eaf3ff'));

// Small mark
await write('mark-128.webp', await toWebp(await renderSvg('mark.svg', 128)));
const fav = { 16: await renderSvg('mark.svg', 16), 32: await renderSvg('mark.svg', 32), 48: await renderSvg('mark.svg', 48) };
await write('favicon-32.png', fav[32]);
await writeFile(join(ROOT, 'public', 'favicon.ico'), toIco([16, 32, 48].map((size) => ({ size, data: fav[size] }))));
console.log('favicon.ico (16/32/48)');

// Social preview (1200×630)
{
  const logoSrc = `data:image/png;base64,${(await renderSvg('logo.svg', 440)).toString('base64')}`;
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(`<body style="margin:0"><div style="width:1200px;height:630px;display:flex;align-items:center;gap:48px;padding:0 80px;box-sizing:border-box;
    background:linear-gradient(135deg,#eaf3ff 0%,#d8e8ff 55%,#fff3cf 100%);font-family:'Noto Sans TC','Noto Sans CJK TC','PingFang TC','Microsoft JhengHei',system-ui,sans-serif">
    <img src="${logoSrc}" width="440" height="440">
    <div><div style="font-size:84px;font-weight:900;color:#1d3a8f;letter-spacing:-1px">Pity Counts</div>
    <div style="font-size:44px;font-weight:700;color:#2b4fb8;margin-top:8px">抽卡紀錄・保底分析</div>
    <div style="font-size:30px;color:#4a5a80;margin-top:22px">原神 · 崩壞：星穹鐵道 · 絕區零</div>
    <div style="font-size:26px;color:#6b7896;margin-top:30px">www.pitycounts.app.dreamsworld.top</div></div></div></body>`);
  await page.waitForTimeout(300);
  await write('og-image.png', await page.screenshot());
  await page.close();
}

await browser.close();
