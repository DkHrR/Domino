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
  const mode = process.argv.includes('--before') ? 'BEFORE' : 'AFTER';
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const nonLocalRequests = [];
    page.on('request', (req) => {
      const u = req.url();
      if (!u.startsWith('http://localhost') && !u.startsWith('http://127.0.0.1') && !u.startsWith('data:') && !u.startsWith('blob:')) {
        nonLocalRequests.push(u);
      }
    });

    await page.setViewport({ width: 1366, height: 768 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await page.setOfflineMode(true);
    await sleep(2000);

    if (mode === 'AFTER') {
      await saveShot(page, 'step23_neutral.png');
    }

    const measure = () =>
      page.evaluate(() => {
        const box = (el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
        };
        const panel = Array.from(document.querySelectorAll('.coach-card')).find((el) =>
          el.textContent?.includes('Choose which password leaked')
        );
        return {
          panel: box(panel),
          headline: box(document.querySelector('[aria-label="Cascade Blast Radius Status"]')),
          firstGraphCard: box(document.querySelector('.graph-node rect')),
          hasFindOut: Boolean(document.querySelector('[data-leaked-find-out="true"]')),
          hasVertScrollbarInPanel: panel ? panel.scrollHeight > panel.clientHeight : null,
        };
      });

    // Check neutral & other 3 attacks do NOT show the block
    if (mode === 'AFTER') {
      assert(!(await measure()).hasFindOut, 'How would you find out? shown in neutral');
      for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked']) {
        await page.evaluate((t) => document.querySelector(`[data-attack-button="${t}"]`)?.click(), atk);
        await sleep(250);
        assert(!(await measure()).hasFindOut, `How would you find out? shown for ${atk}`);
      }
    }

    await page.evaluate(() => document.querySelector('[data-attack-button="password_leaked"]')?.click());
    await sleep(2000);
    if (mode === 'AFTER') {
      await saveShot(page, 'step23_leaked_password.png');
    }

    const m = await measure();
    console.log(`[23 ${mode} 1366x768]`, JSON.stringify({ ...m, nonLocalRequests }));
    if (mode === 'AFTER') {
      assert(m.hasFindOut, 'How would you find out? block missing for password_leaked');
      assert(m.hasVertScrollbarInPanel === false, 'Panel should not have a vertical scrollbar');
      assert(nonLocalRequests.length === 0, `Expected 0 nonLocalRequests, got ${JSON.stringify(nonLocalRequests)}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
