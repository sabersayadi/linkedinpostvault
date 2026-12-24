/**
 * Rasterises public/icon.svg into the PNG sizes required by the Chrome manifest.
 * Run with: npm run icons
 */
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'src/static/icons');
const cacheDir = process.env.PLAYWRIGHT_BROWSERS_PATH || '/home/saber/.cache/ms-playwright';
const executablePath = process.env.CHROMIUM_PATH || path.join(cacheDir, 'chromium-1248/chrome-linux64/chrome');

async function main() {
  await mkdir(outDir, { recursive: true });
  const svg = await readFile(path.join(root, 'public/icon.svg'), 'utf8');
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 });
  await page.setContent(`<style>html,body{margin:0;padding:0;background:transparent}svg{display:block;width:512px;height:512px}</style>${svg}`);
  const big = path.join(root, 'public/icon-512.png');
  await page.screenshot({ path: big, omitBackground: true });
  await browser.close();

  execFileSync('python3', [
    '-c',
    `from PIL import Image
im = Image.open(${JSON.stringify(big)}).convert("RGBA")
im = im.resize((256, 256), Image.LANCZOS)
for size in (128, 48, 32, 16):
    im.resize((size, size), Image.LANCZOS).save(${JSON.stringify(outDir)} + f"/icon{size}.png")
`,
  ]);
  console.log('Icons written to', outDir);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
