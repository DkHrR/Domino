import puppeteer from 'puppeteer-core';
import { existsSync } from 'fs';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No Chrome/Edge binary found');

const BASE_URL = 'http://localhost:3001';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 768 });

    // FIX 1 BEFORE: 4 attacks after + Apply on first bundle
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
      console.log(`[FIX 1 BEFORE ${atk} +Apply]`, JSON.stringify(res));
    }

    // FIX 2 BEFORE: neutral, sim_swap, sim_swap + Apply, email_hacked, password_leaked at 1366x768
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
    await sleep(300);
    console.log('[FIX 2 BEFORE neutral]', JSON.stringify(await measureBoxes()));

    for (const atk of ['sim_swap', 'sim_swap_applied', 'email_hacked', 'password_leaked']) {
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      const realAtk = atk === 'sim_swap_applied' ? 'sim_swap' : atk;
      await page.evaluate((t) => document.querySelector(`[data-attack-button="${t}"]`)?.click(), realAtk);
      await sleep(400);
      if (atk === 'sim_swap_applied') {
        await page.evaluate(() => document.querySelector('[data-bundle-button="true"]')?.click());
        await sleep(400);
      }
      console.log(`[FIX 2 BEFORE ${atk}]`, JSON.stringify(await measureBoxes()));
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
