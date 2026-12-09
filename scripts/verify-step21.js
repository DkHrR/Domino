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
const DL_DIR = path.resolve('screenshots', '_step21_dl');
mkdirSync(LOCAL_DIR, { recursive: true });
mkdirSync(ARTIFACT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
};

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
    rmSync(DL_DIR, { recursive: true, force: true });
    mkdirSync(DL_DIR, { recursive: true });
    const cdp = await page.createCDPSession();
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL_DIR });

    await page.setViewport({ width: 1366, height: 768 });

    // FIX 1 AFTER: 4 attacks after + Apply on first bundle
    for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      await page.evaluate((t) => document.querySelector(`[data-attack-button="${t}"]`)?.click(), atk);
      await sleep(300);
      await page.evaluate(() => document.querySelector('[data-bundle-button="true"]')?.click());
      await sleep(300);
      await page.evaluate(() => {
        Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Explain in simple words'))?.click();
      });
      await sleep(300);
      const res = await page.evaluate(() => {
        const plainSteps = document.querySelector('[aria-label="In plain words"] p:nth-of-type(3)')?.textContent?.trim();
        const explainer = document.querySelector('[data-explainer-text="true"]')?.textContent?.trim();
        return { plainSteps, explainer };
      });
      console.log(`[FIX 1 AFTER ${atk} +Apply]`, JSON.stringify(res));
    }

    // FIX 2 AFTER + SCREENSHOTS: neutral, sim_swap, sim_swap_applied, email_hacked, password_leaked
    const measureBoxes = () =>
      page.evaluate(() => {
        const box = (el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
        };
        return {
          cascadeHeader: box(document.querySelector('[aria-label="Cascade Blast Radius Status"]')),
          explainActions: box(document.querySelector('[aria-label="Explain and share actions"]')),
          fixPanel: box(document.querySelector('[aria-label="Fix Panel and Defense Protections"]')),
          plainBlock: box(document.querySelector('[aria-label="In plain words"]')),
          firstGraphCard: box(document.querySelector('.graph-node rect')),
        };
      });

    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await sleep(2000);
    await saveShot(page, 'step21_neutral.png');
    console.log('[FIX 2 AFTER neutral]', JSON.stringify(await measureBoxes()));

    for (const atk of ['sim_swap', 'sim_swap_applied', 'email_hacked', 'password_leaked']) {
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      const realAtk = atk === 'sim_swap_applied' ? 'sim_swap' : atk;
      await page.evaluate((t) => document.querySelector(`[data-attack-button="${t}"]`)?.click(), realAtk);
      await sleep(2000);
      if (atk === 'sim_swap') {
        await saveShot(page, 'step21_sim_swap.png');
      }
      if (atk === 'sim_swap_applied') {
        await page.evaluate(() => document.querySelector('[data-bundle-button="true"]')?.click());
        await sleep(2000);
        await saveShot(page, 'step21_applied.png');

        // Save share image for Sim swap + Apply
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
        assert(dlFiles.length > 0, 'step21_share_image.png not downloaded');
        copyFileSync(path.join(DL_DIR, dlFiles[0]), path.join(LOCAL_DIR, 'step21_share_image.png'));
        copyFileSync(path.join(DL_DIR, dlFiles[0]), path.join(ARTIFACT_DIR, 'step21_share_image.png'));
        console.log(`Saved PNG: ${path.join(LOCAL_DIR, 'step21_share_image.png')}`);
      }
      const boxes = await measureBoxes();
      console.log(`[FIX 2 AFTER ${atk}]`, JSON.stringify(boxes));
      if (boxes.explainActions && boxes.fixPanel) {
        const gap = boxes.fixPanel.top - boxes.explainActions.bottom;
        assert(gap <= 16, `Gap between actions bottom and FixPanel top is ${gap}px (> 16px) for ${atk}`);
      }
    }
  } finally {
    rmSync(DL_DIR, { recursive: true, force: true });
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
