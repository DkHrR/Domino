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

    // 1. Quick demo + sim_swap @ 375x812: Item 5c measurements + explainer PNG
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(300);
    await clickAttack(page, 'sim_swap');

    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(200);
    const item5c = await page.evaluate(() => {
      const types = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'];
      const attackButtons = types.map((t) => {
        const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((b) => b.offsetParent !== null);
        return { type: t, top: Math.round(el.getBoundingClientRect().top) };
      });
      const topStepsHeading = Array.from(document.querySelectorAll('h3')).find((h) =>
        (h.textContent || '').includes('steps to take first')
      );
      const firstBundle = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(
        (e) => e.offsetParent !== null
      );
      const topStepsTop = topStepsHeading ? Math.round(topStepsHeading.getBoundingClientRect().top) : null;
      return {
        scrollY: window.scrollY,
        viewportH: window.innerHeight,
        attackButtons,
        firstBundleTop: firstBundle ? Math.round(firstBundle.getBoundingClientRect().top) : null,
        topStepsHeadingTop: topStepsTop,
        screensToTopSteps: topStepsTop !== null ? Math.round((topStepsTop / window.innerHeight) * 100) / 100 : null,
      };
    });
    console.log('[ITEM 5c @ 375x812 scrollY=0]', JSON.stringify(item5c));

    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.offsetParent !== null && (b.textContent || '').includes('Explain in simple words')
      );
      if (btn) btn.click();
    });
    await delay(400);
    await page.evaluate(() => {
      const el = document.querySelector('[data-explainer-text="true"]');
      if (el) el.scrollIntoView({ block: 'center' });
    });
    await delay(200);
    await saveViewportScreenshot(page, 'step15c_quick_demo_sim_swap_explainer_375x812.png');

    // 2. Teacher + password_leaked explainer @ 375x812
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await selectPreset(page, 'Teacher');
    await clickAttack(page, 'password_leaked');
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.offsetParent !== null && (b.textContent || '').includes('Explain in simple words')
      );
      if (btn) btn.click();
    });
    await delay(400);
    await page.evaluate(() => {
      const el = document.querySelector('[data-explainer-text="true"]');
      if (el) el.scrollIntoView({ block: 'center' });
    });
    await delay(200);
    await saveViewportScreenshot(page, 'step15c_teacher_password_leaked_explainer_375x812.png');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
