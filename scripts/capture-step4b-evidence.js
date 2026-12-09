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

async function measureBundleButtons(page, caseLabel, width, height) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await delay(400);

  const metrics = await page.evaluate(() => {
    const headerSection = Array.from(
      document.querySelectorAll('section[aria-label="Cascade Blast Radius Status"], div.lg\\:hidden')
    ).find((el) => el.offsetParent !== null);
    const summaryPanel = headerSection?.querySelector('.glass-panel');
    const summaryRect = summaryPanel?.getBoundingClientRect();

    const buttons = Array.from(document.querySelectorAll('[data-bundle-button="true"]'))
      .filter((el) => el.offsetParent !== null)
      .map((btn) => {
        const r = btn.getBoundingClientRect();
        const title = btn.querySelector('h4')?.textContent?.trim() || 'Bundle';
        return {
          label: title,
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          left: Math.round(r.left),
          right: Math.round(r.right),
          fullyVisibleInViewport: r.top >= 0 && r.bottom <= window.innerHeight,
        };
      });

    return {
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      scrollY: window.scrollY,
      cascadeHeaderHeight: summaryRect ? Math.round(summaryRect.height) : null,
      bundles: buttons,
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
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });

  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(500);

  // -------------------------------------------------------------------------
  // Case (i): Teacher preset + email_hacked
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
  await delay(500);

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('breached email')
    );
    if (btn) btn.click();
  });
  await delay(1400);

  await measureBundleButtons(page, 'case_i_teacher_email_hacked', 1440, 900);
  await saveViewportScreenshot(page, 'step4b_i_teacher_email_hacked_1440x900.png');
  await measureBundleButtons(page, 'case_i_teacher_email_hacked', 1280, 720);
  await measureBundleButtons(page, 'case_i_teacher_email_hacked', 375, 812);

  // -------------------------------------------------------------------------
  // Case (ii): Select all (30 apps) + sim_swap
  // -------------------------------------------------------------------------
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await delay(300);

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
  await delay(1800);

  await measureBundleButtons(page, 'case_ii_select_all_sim_swap', 1440, 900);
  await saveViewportScreenshot(page, 'step4b_ii_select_all_sim_swap_1440x900.png');
  await measureBundleButtons(page, 'case_ii_select_all_sim_swap', 1280, 720);
  await measureBundleButtons(page, 'case_ii_select_all_sim_swap', 375, 812);

  await browser.close();
  console.log('Step 4b measurements and screenshots completed.');
}

run().catch((err) => {
  console.error('Step 4b capture error:', err);
  process.exit(1);
});
