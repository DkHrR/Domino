import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync, copyFileSync } from 'fs';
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
mkdirSync(LOCAL_DIR, { recursive: true });
mkdirSync(ARTIFACT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function saveShot(page, name) {
  const localPath = path.join(LOCAL_DIR, name);
  const artPath = path.join(ARTIFACT_DIR, name);
  await page.screenshot({ path: localPath, fullPage: false });
  copyFileSync(localPath, artPath);
  console.log(`Saved PNG: ${localPath}`);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 768 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });

    // Click Sim swap fraud and wait 2s for animations to finish
    await page.evaluate(() => document.querySelector('[data-attack-button="sim_swap"]')?.click());
    await sleep(2000);
    await saveShot(page, 'step20_sim_swap.png');

    // Click + Apply on first bundle and wait 2s for animations to finish
    await page.evaluate(() => document.querySelector('[data-bundle-button="true"]')?.click());
    await sleep(2000);
    await saveShot(page, 'step20_applied.png');

    // Print-only A: In plain words text & bundles box text
    const partA = await page.evaluate(() => {
      const plain = document.querySelector('[aria-label="In plain words"]')?.textContent?.replace(/\s+/g, ' ').trim();
      const fixPanel = document.querySelector('[aria-label="Fix Panel and Defense Protections"]');
      const bundlesHeading = Array.from(fixPanel?.querySelectorAll('h3, h4, div') || []).find((el) =>
        el.textContent?.includes('Quick protection bundles')
      );
      const bundlesBox = bundlesHeading?.closest('.coach-card')?.textContent?.replace(/\s+/g, ' ').trim();
      return { plain, bundlesBox };
    });
    console.log('[STEP 20 PRINT-ONLY A]', JSON.stringify(partA));

    // Print-only B: bounding boxes & grid row classes at 1366x768 after Sim swap + Apply
    const partB = await page.evaluate(() => {
      const box = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          left: Math.round(r.left),
          right: Math.round(r.right),
          className: el.className,
        };
      };
      const cascadeHeader = document.querySelector('[aria-label="Cascade Blast Radius Status"]');
      const explainActions = document.querySelector('[aria-label="Explain and share actions"]');
      const fixPanel = document.querySelector('[aria-label="Fix Panel and Defense Protections"]');
      const plainBlock = document.querySelector('[aria-label="In plain words"]');
      const firstGraphCard = document.querySelector('.graph-node rect');
      const grid = cascadeHeader?.parentElement;
      return {
        gridClass: grid?.className,
        cascadeHeader: box(cascadeHeader),
        explainActions: box(explainActions),
        fixPanel: box(fixPanel),
        plainBlock: box(plainBlock),
        firstGraphCard: box(firstGraphCard),
      };
    });
    console.log('[STEP 20 PRINT-ONLY B]', JSON.stringify(partB));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
