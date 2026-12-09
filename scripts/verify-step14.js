import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
const LOCAL_DIR = path.resolve('screenshots');
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';

if (!fs.existsSync(LOCAL_DIR)) fs.mkdirSync(LOCAL_DIR, { recursive: true });
if (!fs.existsSync(ARTIFACT_DIR)) fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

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
  await delay(300);
}

async function clickAttack(page, atk) {
  await page.evaluate((t) => {
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((b) => b.offsetParent !== null);
    if (el) el.click();
  }, atk);
  await delay(650);
}

async function checkGraph(page, expectedNodes) {
  const res = await page.evaluate(() => {
    const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find((s) => s.getBoundingClientRect().height > 0);
    const cards = Array.from(svg.querySelectorAll('.graph-node'));
    const overlaps = [];
    const textViolations = [];
    let textElementsChecked = 0;
    const boxes = cards.map((c) => {
      const r = c.getBoundingClientRect();
      return { id: c.getAttribute('aria-label') || '', l: r.left, t: r.top, r: r.right, b: r.bottom };
    });
    for (let i = 0; i < cards.length; i++) {
      for (let j = i + 1; j < cards.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.l < b.r - 2 && a.r > b.l + 2 && a.t < b.b - 2 && a.b > b.t + 2) overlaps.push([a.id, b.id]);
      }
      const cb = cards[i].querySelector('rect').getBoundingClientRect();
      for (const t of cards[i].querySelectorAll('text')) {
        const tr = t.getBoundingClientRect();
        if (tr.width === 0 && tr.height === 0) continue;
        textElementsChecked++;
        if (tr.left < cb.left - 1 || tr.right > cb.right + 1 || tr.top < cb.top - 1 || tr.bottom > cb.bottom + 1) {
          textViolations.push({ nodeId: boxes[i].id, text: (t.textContent || '').trim() });
        }
      }
    }
    return {
      nodeCount: cards.length,
      textElementsChecked,
      overlaps,
      textViolations: textViolations.length,
      pageScrollW: document.documentElement.scrollWidth,
      viewportW: window.innerWidth,
    };
  });
  if (res.nodeCount !== expectedNodes) throw new Error(`Expected ${expectedNodes} nodes, got ${res.nodeCount}`);
  if (res.textViolations > 0) throw new Error(`Text violations: ${JSON.stringify(res)}`);
  return res;
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // 1. Neutral state screenshots at 1440x900 and 375x812
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await selectPreset(page, 'Teacher');
    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(250);
    await saveViewportScreenshot(page, 'step14_neutral_1440x900.png');

    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(250);
    const neutralBtns = await page.evaluate(() =>
      ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'].map((type) => {
        const b = Array.from(document.querySelectorAll(`[data-attack-button="${type}"]`)).find((el) => el.offsetParent !== null);
        const r = b.getBoundingClientRect();
        return { type, top: Math.round(r.top), bottom: Math.round(r.bottom), fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight };
      })
    );
    console.log('[ITEM 4 375x812 NEUTRAL BTNS]', JSON.stringify(neutralBtns));
    await saveViewportScreenshot(page, 'step14_neutral_375x812.png');

    // 2. AI banner collapsed at 1440x900
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes('AI: Off'));
      if (btn) btn.click();
    });
    await delay(2000);
    const aiBanner = await page.evaluate(() => {
      const panel = document.querySelector('[data-ai-panel="true"]');
      const details = document.querySelector('[data-ai-details="true"]');
      const r = panel?.getBoundingClientRect();
      return {
        text: panel?.innerText?.replace(/\s+/g, ' ').trim() ?? null,
        height: r ? Math.round(r.height) : null,
        detailsOpen: details ? details.hasAttribute('open') : null,
      };
    });
    console.log('[ITEM 3 AI BANNER COLLAPSED]', JSON.stringify(aiBanner));
    await saveViewportScreenshot(page, 'step14_ai_banner_collapsed_1440x900.png');

    // Dismiss AI banner so layout re-measure is clean
    await page.evaluate(() => {
      const b = document.querySelector('[aria-label="Dismiss AI notice"]');
      if (b) b.click();
    });
    await delay(150);

    // 3. Re-measure Teacher headline top & first bundle at 1366x650 (sim_swap & email_hacked)
    await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
    for (const atk of ['sim_swap', 'email_hacked']) {
      await clickAttack(page, atk);
      await page.evaluate(() => window.scrollTo(0, 0));
      await delay(200);
      const m = await page.evaluate(() => {
        const vis = (el) => el && el.offsetParent !== null;
        const box = (el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight };
        };
        return {
          headline: box(Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(vis)),
          firstBundle: box(Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(vis)),
        };
      });
      console.log(`[ITEM 4 TEACHER @ 1366x650 attack=${atk}]`, JSON.stringify(m));
    }

    // 4. 8 Teacher runs + 4 Select-all runs (32 nodes, sim_swap & email_hacked, 1440x900 & 375x812)
    for (const [w, h] of [[1366, 650], [375, 812]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
        await clickAttack(page, atk);
        const r = await checkGraph(page, 11);
        console.log(`[ITEM 4 REG Teacher ${atk} @ ${w}x${h}]`, JSON.stringify(r));
      }
    }

    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await selectPreset(page, 'Select all');
    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      for (const atk of ['sim_swap', 'email_hacked']) {
        await clickAttack(page, atk);
        const r = await checkGraph(page, 32);
        console.log(`[ITEM 4 REG Select_all ${atk} @ ${w}x${h}]`, JSON.stringify(r));
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
