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
  console.log(`Saved viewport-only PNG: ${localPath}`);
}

async function measureViewport(page, caseLabel, width, height) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await delay(300);

  const metrics = await page.evaluate(() => {
    const headlineEl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const bundleEl = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight,
      };
    };
    return {
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      headline: box(headlineEl),
      firstBundle: box(bundleEl),
    };
  });
  console.log(`[MEASURE ${caseLabel} @ ${width}x${height}]`, JSON.stringify(metrics));
  return metrics;
}

async function checkGraphGeometry(page, label) {
  const report = await page.evaluate(() => {
    const svg = document.querySelector('section[aria-label="Account Recovery Graph Canvas"] svg');
    if (!svg) return { error: 'No Graph SVG found' };
    const nodes = Array.from(svg.querySelectorAll('.graph-node'));
    const rects = nodes.map((g) => {
      const rectEl = g.querySelector('rect');
      const titleEl = g.querySelectorAll('text')[1];
      const box = rectEl ? rectEl.getBoundingClientRect() : g.getBoundingClientRect();
      const titleBox = titleEl ? titleEl.getBBox() : { width: 0 };
      const titleText = titleEl ? titleEl.textContent || '' : '';
      const attrW = rectEl ? parseFloat(rectEl.getAttribute('width') || '0') : box.width;
      return {
        x: box.left,
        y: box.top,
        w: box.width,
        h: box.height,
        attrW,
        titleText,
        titleWidth: titleBox.width,
      };
    });

    const overlaps = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        if (a.x + 1 < b.x + b.w && a.x + a.w - 1 > b.x && a.y + 1 < b.y + b.h && a.y + a.h - 1 > b.y) {
          overlaps.push(`${a.titleText} vs ${b.titleText}`);
        }
      }
    }

    const clipped = rects
      .filter((r) => r.titleText.includes('…') || r.titleWidth > r.attrW - 18)
      .map((r) => `${r.titleText} (${Math.round(r.titleWidth)}/${r.attrW - 18})`);

    return {
      nodeCount: rects.length,
      overlaps,
      clipped,
      pageScrollW: document.documentElement.scrollWidth,
      viewportW: window.innerWidth,
    };
  });
  console.log(`[REGRESSION ${label}]`, JSON.stringify(report));
}

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(500);

  // Case (i): Teacher + email_hacked
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(250);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.innerText.trim().toLowerCase() === 'teacher'
    );
    if (btn) btn.click();
  });
  await delay(250);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(400);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('breached email')
    );
    if (btn) btn.click();
  });
  await delay(1000);

  await measureViewport(page, 'case_i_teacher_email_hacked', 1366, 650);
  await saveViewportScreenshot(page, 'step4e_i_teacher_email_hacked_1366x650.png');
  await measureViewport(page, 'case_i_teacher_email_hacked', 1920, 950);
  await saveViewportScreenshot(page, 'step4e_i_teacher_email_hacked_1920x950.png');
  await measureViewport(page, 'case_i_teacher_email_hacked', 1280, 620);

  // Case (ii): Select all + sim_swap
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(250);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('select all')
    );
    if (btn) btn.click();
  });
  await delay(250);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(400);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('sim swap fraud')
    );
    if (btn) btn.click();
  });
  await delay(1500);

  await measureViewport(page, 'case_ii_select_all_sim_swap', 1366, 650);
  await saveViewportScreenshot(page, 'step4e_ii_select_all_sim_swap_1366x650.png');
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1920, 950);
  await saveViewportScreenshot(page, 'step4e_ii_select_all_sim_swap_1920x950.png');
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1280, 620);

  // Font check on <14px in right column at 1366x650
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await delay(300);
  const under14 = await page.evaluate(() => {
    const rightCol = Array.from(document.querySelectorAll('div.hidden.lg\\:block')).find(
      (el) => el.offsetParent !== null && el.querySelector('[data-bundle-button="true"]')
    );
    const out = {};
    if (!rightCol) return out;
    const walker = document.createTreeWalker(rightCol, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const txt = (node.textContent || '').trim();
      if (!txt) continue;
      const p = node.parentElement;
      if (!p || p.offsetParent === null) continue;
      const fsPx = parseFloat(getComputedStyle(p).fontSize);
      if (fsPx < 14) {
        const k = `${fsPx}px`;
        if (!out[k]) out[k] = [];
        if (!out[k].includes(txt)) out[k].push(txt);
      }
    }
    return out;
  });
  console.log('[RIGHT COL <14px @ 1366x650]', JSON.stringify(under14));

  // Regression check: Select all (all 4 attacks) at 1440x900 and 375x812
  for (const [w, h] of [[1440, 900], [375, 812]]) {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await delay(400);
    for (const lbl of ['sim swap fraud', 'stolen smartphone', 'breached email', 'leaked password']) {
      await page.evaluate((l) => {
        const btn = Array.from(document.querySelectorAll('button')).find(
          (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes(l)
        );
        if (btn) btn.click();
      }, lbl);
      await delay(1400);
      await checkGraphGeometry(page, `${w}x${h}_${lbl}`);
    }
  }

  await browser.close();
  console.log('Step 4e verification complete.');
}

run().catch((err) => {
  console.error('Step 4e error:', err);
  process.exit(1);
});
