import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
const LOCAL_DIR = path.resolve('screenshots');
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

if (!fs.existsSync(LOCAL_DIR)) fs.mkdirSync(LOCAL_DIR, { recursive: true });
if (!fs.existsSync(ARTIFACT_DIR)) fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

async function savePair(page, baseName) {
  for (const [suffix, fullPage] of [['viewport', false], ['full', true]]) {
    const filename = `${baseName}_${suffix}.png`;
    const localPath = path.join(LOCAL_DIR, filename);
    const artifactPath = path.join(ARTIFACT_DIR, filename);
    await page.screenshot({ path: localPath, fullPage });
    fs.copyFileSync(localPath, artifactPath);
    console.log(`Saved PNG: ${localPath}`);
  }
}

async function saveSingle(page, filename) {
  const localPath = path.join(LOCAL_DIR, filename);
  const artifactPath = path.join(ARTIFACT_DIR, filename);
  await page.screenshot({ path: localPath, fullPage: false });
  fs.copyFileSync(localPath, artifactPath);
  console.log(`Saved PNG: ${localPath}`);
}

async function selectPreset(page, presetText) {
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Choose apps')
    );
    if (btn) btn.click();
  });
  await delay(200);
  await page.evaluate((pt) => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.innerText || '').toLowerCase().includes(pt.toLowerCase())
    );
    if (btn) btn.click();
  }, presetText);
  await delay(150);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.innerText || '').toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(350);
}

async function clickAttack(page, atk) {
  await page.evaluate((t) => {
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find(
      (b) => b.offsetParent !== null
    );
    if (!el) throw new Error(`Attack button not found: ${t}`);
    el.click();
  }, atk);
  await delay(750);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  const budgetWarnings = [];
  try {
    const page = await browser.newPage();

    // 1. Check PlainResultBlock at 375x812, 360x740, 1440x900 for Quick demo and Teacher x 4 attacks
    for (const vp of [{ width: 375, height: 812 }, { width: 360, height: 740 }, { width: 1440, height: 900 }]) {
      for (const preset of ['Quick demo', 'Teacher']) {
        for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
          await page.setViewport(vp);
          await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
          await delay(200);
          if (preset === 'Teacher') await selectPreset(page, 'Teacher');
          await clickAttack(page, atk);

          const info = await page.evaluate(() => {
            const blocks = document.querySelectorAll('[data-plain-result-block="true"]');
            if (blocks.length !== 1) {
              return { error: `Expected exactly 1 PlainResultBlock, found ${blocks.length}` };
            }
            const block = blocks[0];
            const r = block.getBoundingClientRect();
            const minFont = Math.min(
              ...Array.from(block.querySelectorAll('h3, p, button')).map((el) =>
                parseFloat(window.getComputedStyle(el).fontSize)
              )
            );
            const paras = Array.from(block.querySelectorAll('p')).map((p) => (p.textContent || '').trim());
            return {
              top: Math.round(r.top + window.scrollY),
              bottom: Math.round(r.bottom + window.scrollY),
              minFont,
              paras,
            };
          });
          if (info.error) throw new Error(info.error);
          if (info.minFont < 14) throw new Error(`Font < 14px in PlainResultBlock: ${info.minFont}`);
          console.log(`[15g BLOCK ${preset} | ${atk} @ ${vp.width}x${vp.height}] top=${info.top} bottom=${info.bottom} minFont=${info.minFont}px`);
          if (vp.width === 375 && atk !== 'password_leaked' && info.bottom > 812) {
            budgetWarnings.push(`${preset} ${atk} @ 375x812 block bottom=${info.bottom} > 812`);
          }
        }
      }
    }

    // 2. Desktop BEFORE/AFTER at 1440x900 Quick demo + sim_swap
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    const d1440 = await page.evaluate(() => {
      const sy = window.scrollY;
      const sx = window.scrollX;
      const box = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top + sy), left: Math.round(r.left + sx), width: Math.round(r.width) };
      };
      const atkBar = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((e) => e.offsetParent !== null)?.closest('.coach-card');
      const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
      const bundlesH = Array.from(document.querySelectorAll('h3')).find(
        (h) => h.offsetParent !== null && (h.textContent || '').includes('Quick protection bundles')
      );
      const fixPanel = bundlesH?.closest('section');
      const firstCard = Array.from(document.querySelectorAll('svg:has(.graph-node) .graph-node')).find(
        (e) => e.getBoundingClientRect().height > 0
      );
      return {
        attackBar: box(atkBar),
        headline: box(hl),
        fixPanel: box(fixPanel),
        firstGraphCard: box(firstCard),
      };
    });
    console.log('[15g DESKTOP AFTER Quick demo | sim_swap @ 1440x900]', JSON.stringify(d1440));

    // 3. Desktop budgets Teacher sim_swap at 1366x650, 1920x950, 1280x620
    for (const vp of [{ width: 1366, height: 650 }, { width: 1920, height: 950 }, { width: 1280, height: 620 }]) {
      await page.setViewport(vp);
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      await delay(250);
      await selectPreset(page, 'Teacher');
      await clickAttack(page, 'sim_swap');
      const b = await page.evaluate(() => {
        const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
        const fb = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find((e) => e.offsetParent !== null);
        const hr = hl?.getBoundingClientRect();
        const fr = fb?.getBoundingClientRect();
        return {
          headlineTop: hr ? Math.round(hr.top) : null,
          firstBundleTop: fr ? Math.round(fr.top) : null,
          firstBundleBottom: fr ? Math.round(fr.bottom) : null,
          firstBundleFullyVisible: fr ? fr.bottom <= window.innerHeight : false,
        };
      });
      console.log(`[15g DESKTOP BUDGET Teacher sim_swap @ ${vp.width}x${vp.height}]`, JSON.stringify(b));
    }

    // 4. Screenshots
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    await savePair(page, 'step15g_quick_demo_sim_swap_375x812');

    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'password_leaked');
    await savePair(page, 'step15g_quick_demo_password_leaked_375x812');

    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await selectPreset(page, 'Teacher');
    await clickAttack(page, 'email_hacked');
    await savePair(page, 'step15g_teacher_email_hacked_375x812');

    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'phone_stolen');
    await saveSingle(page, 'step15g_quick_demo_phone_stolen_1440x900.png');

    if (budgetWarnings.length > 0) {
      console.log('[15g BUDGET WARNINGS]', JSON.stringify(budgetWarnings));
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
