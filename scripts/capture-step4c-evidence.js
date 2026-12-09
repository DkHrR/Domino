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
  await delay(350);

  const metrics = await page.evaluate(() => {
    const headlineEl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const doorsEl = Array.from(document.querySelectorAll('[data-doors-meter="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const bundleEl = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const graphSection = document.querySelector('section[aria-label="Account Recovery Graph Canvas"]');

    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight,
      };
    };

    const gRect = graphSection?.getBoundingClientRect();
    const visibleTop = gRect ? Math.max(0, gRect.top) : 0;
    const visibleBottom = gRect ? Math.min(window.innerHeight, gRect.bottom) : 0;
    const graphVisiblePx = gRect ? Math.max(0, Math.round(visibleBottom - visibleTop)) : 0;
    const graphHeight = gRect ? Math.round(gRect.height) : 0;

    return {
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      scrollY: window.scrollY,
      headline: box(headlineEl),
      doorsMeter: box(doorsEl),
      firstBundle: bundleEl
        ? {
            label: bundleEl.querySelector('h4')?.textContent?.trim() || 'Bundle',
            ...box(bundleEl),
          }
        : null,
      graphVisiblePx,
      graphTotalPx: graphHeight,
      graphVisiblePct: graphHeight > 0 ? Math.round((graphVisiblePx / graphHeight) * 100) : 0,
    };
  });

  console.log(`[MEASURE ${caseLabel} @ ${width}x${height}]`, JSON.stringify(metrics));
  return metrics;
}

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 780, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(500);

  // -------------------------------------------------------------------------
  // Check Teacher + sim_swap "Only Speed Can Save These Accounts" UI text
  // -------------------------------------------------------------------------
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(300);

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.innerText.trim().toLowerCase() === 'teacher'
    );
    if (btn) btn.click();
  });
  await delay(300);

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
  await delay(800);

  const speedOnlyText = await page.evaluate(() => {
    const heading = Array.from(document.querySelectorAll('h4')).find(
      (h) => h.offsetParent !== null && (h.textContent || '').includes('Only Speed Can Save These Accounts')
    );
    const card = heading?.closest('.glass-panel');
    return card ? card.innerText : null;
  });
  console.log('\n[TEACHER SIM_SWAP SPEED-ONLY UI TEXT]\n' + speedOnlyText + '\n');

  // -------------------------------------------------------------------------
  // Case (i): Teacher + email_hacked across 4 desktop viewports
  // -------------------------------------------------------------------------
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('breached email')
    );
    if (btn) btn.click();
  });
  await delay(1200);

  await measureViewport(page, 'case_i_teacher_email_hacked', 1366, 650);
  await saveViewportScreenshot(page, 'step4c_i_teacher_email_hacked_1366x650.png');

  await measureViewport(page, 'case_i_teacher_email_hacked', 1440, 780);
  await saveViewportScreenshot(page, 'step4c_i_teacher_email_hacked_1440x780.png');

  await measureViewport(page, 'case_i_teacher_email_hacked', 1920, 950);
  await measureViewport(page, 'case_i_teacher_email_hacked', 1280, 620);

  // -------------------------------------------------------------------------
  // Case (ii): Select all (30 apps) + sim_swap across 4 desktop viewports
  // -------------------------------------------------------------------------
  await page.setViewport({ width: 1440, height: 780, deviceScaleFactor: 1 });
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(300);

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('select all')
    );
    if (btn) btn.click();
  });
  await delay(300);

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(500);

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('sim swap fraud')
    );
    if (btn) btn.click();
  });
  await delay(1600);

  await measureViewport(page, 'case_ii_select_all_sim_swap', 1366, 650);
  await saveViewportScreenshot(page, 'step4c_ii_select_all_sim_swap_1366x650.png');

  await measureViewport(page, 'case_ii_select_all_sim_swap', 1440, 780);
  await saveViewportScreenshot(page, 'step4c_ii_select_all_sim_swap_1440x780.png');

  await measureViewport(page, 'case_ii_select_all_sim_swap', 1920, 950);
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1280, 620);

  // -------------------------------------------------------------------------
  // Mobile 375x812: Scroll to first bundle button, check sticky bar (<56px) & update
  // -------------------------------------------------------------------------
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 2 });
  await delay(500);

  await page.evaluate(() => {
    const bundle = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(
      (el) => el.offsetParent !== null
    );
    if (bundle) {
      const r = bundle.getBoundingClientRect();
      window.scrollTo(0, window.scrollY + r.top - 140);
    }
  });
  await delay(400);

  const mobileBefore = await page.evaluate(() => {
    const bar = document.querySelector('[data-mobile-sticky-bar="true"]');
    const r = bar?.getBoundingClientRect();
    return {
      stickyBarHeight: r ? Math.round(r.height) : null,
      stickyBarTop: r ? Math.round(r.top) : null,
      stickyText: bar?.innerText.replace(/\s+/g, ' ').trim(),
    };
  });
  console.log('[MOBILE STICKY BEFORE FIX]', JSON.stringify(mobileBefore));

  await saveViewportScreenshot(page, 'step4c_mobile_375x812_bundle_scroll.png');

  // Click first bundle button and verify sticky bar updates!
  await page.evaluate(() => {
    const bundle = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(
      (el) => el.offsetParent !== null
    );
    if (bundle) bundle.click();
  });
  await delay(400);

  const mobileAfter = await page.evaluate(() => {
    const bar = document.querySelector('[data-mobile-sticky-bar="true"]');
    return {
      stickyText: bar?.innerText.replace(/\s+/g, ' ').trim(),
    };
  });
  console.log('[MOBILE STICKY AFTER APPLYING BUNDLE]', JSON.stringify(mobileAfter));

  await browser.close();
  console.log('Step 4c evidence capture complete.');
}

run().catch((err) => {
  console.error('Step 4c capture error:', err);
  process.exit(1);
});
