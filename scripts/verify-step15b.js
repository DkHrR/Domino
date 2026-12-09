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

async function saveViewportScreenshot(page, filename) {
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
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((b) => b.offsetParent !== null);
    if (el) el.click();
  }, atk);
  await delay(800);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // 1. Quick demo + sim_swap @ 375x812 (fresh open)
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(300);

    // Measure 375x812 attack-button rows
    const atkBtns = await page.evaluate(() => {
      const types = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'];
      return types.map((t) => {
        const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((b) => b.offsetParent !== null);
        const r = el.getBoundingClientRect();
        return { type: t, top: Math.round(r.top), bottom: Math.round(r.bottom), fullyVisible: r.bottom <= window.innerHeight };
      });
    });
    console.log('[ITEM 4 375x812 ATTACK BTNS]', JSON.stringify(atkBtns));

    await clickAttack(page, 'sim_swap');
    await saveViewportScreenshot(page, 'step15b_quick_demo_sim_swap_375x812.png');

    // Full text of result view for Quick demo + sim_swap @ 375x812
    const dump = await page.evaluate(() => {
      const blocks = [];
      const seen = new Set();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
          if (!text) return NodeFilter.FILTER_REJECT;
          const el = node.parentElement;
          if (!el || el.closest('svg')) return NodeFilter.FILTER_REJECT;
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) return NodeFilter.FILTER_REJECT;
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      let n;
      while ((n = walker.nextNode())) {
        const el = n.parentElement;
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        const text = (n.textContent || '').replace(/\s+/g, ' ').trim();
        const key = `${Math.round(rect.top)}|${Math.round(rect.left)}|${text}`;
        if (seen.has(key)) continue;
        seen.add(key);
        blocks.push({ top: Math.round(rect.top), left: Math.round(rect.left), fontSize: style.fontSize, text });
      }
      blocks.sort((a, b) => (a.top !== b.top ? a.top - b.top : a.left - b.left));
      return blocks;
    });
    console.log('\n=== ITEM 4: QUICK DEMO + SIM_SWAP @ 375x812 ===');
    for (const b of dump) {
      console.log(`${b.top} | ${b.fontSize} | ${b.text}`);
    }

    // Open explainer at 375x812 and screenshot
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.offsetParent !== null && (b.textContent || '').includes('Explain in simple words')
      );
      if (btn) btn.click();
    });
    await delay(400);
    await page.evaluate(() => {
      const el = document.querySelector('[data-explainer-text="true"]');
      if (el) el.scrollIntoView({ block: 'center' });
    });
    await delay(200);
    await saveViewportScreenshot(page, 'step15b_explainer_open_375x812.png');

    // 2. Teacher @ 1366x650 headline top & first bundle visibility
    await page.setViewport({ width: 1366, height: 650 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await selectPreset(page, 'Teacher');
    for (const atk of ['sim_swap', 'email_hacked']) {
      await clickAttack(page, atk);
      const metrics = await page.evaluate(() => {
        const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
        const fb = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find((e) => e.offsetParent !== null);
        const hr = hl?.getBoundingClientRect();
        const fr = fb?.getBoundingClientRect();
        return {
          headline: hr ? { top: Math.round(hr.top), bottom: Math.round(hr.bottom), fullyVisible: hr.bottom <= window.innerHeight } : null,
          firstBundle: fr ? { top: Math.round(fr.top), bottom: Math.round(fr.bottom), fullyVisible: fr.bottom <= window.innerHeight } : null,
        };
      });
      console.log(`[ITEM 4 TEACHER @ 1366x650 attack=${atk}]`, JSON.stringify(metrics));
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
