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

async function auditFonts(page, caseLabel, width, height) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await delay(350);

  const report = await page.evaluate(() => {
    const containers = [];
    // Right column on desktop
    const rightCol = Array.from(document.querySelectorAll('div.hidden.lg\\:block')).find(
      (el) => el.offsetParent !== null && el.querySelector('[data-bundle-button="true"]')
    );
    if (rightCol) containers.push({ name: 'rightColumn', el: rightCol });

    // Mobile sticky bar
    const stickyBar = document.querySelector('[data-mobile-sticky-bar="true"]');
    if (stickyBar && stickyBar.offsetParent !== null) {
      containers.push({ name: 'stickyBar', el: stickyBar });
    }

    // Bundle buttons (wherever visible)
    const bundleButtons = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).filter(
      (el) => el.offsetParent !== null
    );
    bundleButtons.forEach((b, idx) => containers.push({ name: `bundleButton#${idx + 1}`, el: b }));

    const under14 = {};
    for (const c of containers) {
      const walker = document.createTreeWalker(c.el, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const txt = (node.textContent || '').trim();
        if (!txt) continue;
        const parent = node.parentElement;
        if (!parent || parent.offsetParent === null) continue;
        const fsPx = parseFloat(window.getComputedStyle(parent).fontSize);
        if (fsPx < 14) {
          const key = `${fsPx}px`;
          if (!under14[key]) under14[key] = new Set();
          under14[key].add(`[${c.name}] "${txt}"`);
        }
      }
    }

    const formatted = {};
    for (const [k, set] of Object.entries(under14)) {
      formatted[k] = Array.from(set);
    }
    return formatted;
  });

  console.log(`[FONT AUDIT <14px | ${caseLabel} @ ${width}x${height}]`, JSON.stringify(report));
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

  await auditFonts(page, 'case_i_teacher_email_hacked', 1366, 650);
  await measureViewport(page, 'case_i_teacher_email_hacked', 1366, 650);
  await measureViewport(page, 'case_i_teacher_email_hacked', 1280, 620);
  await auditFonts(page, 'case_i_teacher_email_hacked', 375, 812);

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

  await auditFonts(page, 'case_ii_select_all_sim_swap', 1366, 650);
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1366, 650);
  await saveViewportScreenshot(page, 'step4d_select_all_sim_swap_1366x650.png');
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1280, 620);

  await auditFonts(page, 'case_ii_select_all_sim_swap', 375, 812);
  await page.evaluate(() => {
    const bundle = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(
      (el) => el.offsetParent !== null
    );
    if (bundle) {
      const r = bundle.getBoundingClientRect();
      window.scrollTo(0, window.scrollY + r.top - 120);
    }
  });
  await delay(350);
  await saveViewportScreenshot(page, 'step4d_mobile_375x812_sticky_bundles.png');

  await browser.close();
  console.log('Step 4d audit and evidence complete.');
}

run().catch((err) => {
  console.error('Step 4d error:', err);
  process.exit(1);
});
