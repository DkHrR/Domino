import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync, rmSync, readdirSync, copyFileSync } from 'fs';
import path from 'path';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No Chrome/Edge binary found');

const BASE_URL = 'http://localhost:3001';
const LOCAL_DIR = path.resolve('screenshots');
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
const DL_DIR = path.resolve('screenshots', '_step19_dl');
mkdirSync(LOCAL_DIR, { recursive: true });
mkdirSync(ARTIFACT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
};

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    rmSync(DL_DIR, { recursive: true, force: true });
    mkdirSync(DL_DIR, { recursive: true });
    const cdp = await page.createCDPSession();
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL_DIR });

    await page.setViewport({ width: 1366, height: 768 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });

    // Click Sim swap fraud
    await page.evaluate(() => document.querySelector('[data-attack-button="sim_swap"]')?.click());
    await page.waitForFunction(
      () => (document.querySelector('[data-cascade-headline="true"]')?.textContent || '').includes('10 of these 10'),
      { timeout: 5000 }
    );

    // Click + Apply on first bundle
    await page.evaluate(() => document.querySelector('[data-bundle-button="true"]')?.click());
    await page.waitForFunction(
      () => (document.querySelector('[data-cascade-headline="true"]')?.textContent || '').includes('3 of these 10'),
      { timeout: 5000 }
    );

    // Click Save share image
    await page.evaluate(() => {
      Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Save share image'))?.click();
    });

    let dlFiles = [];
    for (let i = 0; i < 20; i++) {
      await sleep(150);
      if (existsSync(DL_DIR)) {
        dlFiles = readdirSync(DL_DIR).filter((f) => f.endsWith('.png'));
        if (dlFiles.length > 0) break;
      }
    }
    assert(dlFiles.length > 0, 'Share PNG not downloaded');
    const srcPng = path.join(DL_DIR, dlFiles[0]);
    const destLocal = path.join(LOCAL_DIR, 'step19_share_image.png');
    const destArt = path.join(ARTIFACT_DIR, 'step19_share_image.png');
    copyFileSync(srcPng, destLocal);
    copyFileSync(srcPng, destArt);
    console.log(`Saved PNG: ${destLocal}`);
  } finally {
    rmSync(DL_DIR, { recursive: true, force: true });
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
