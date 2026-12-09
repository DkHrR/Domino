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

async function clickAttack(page, attackType) {
  await page.evaluate((atk) => {
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${atk}"]`)).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  }, attackType);
  await delay(650);
}

async function measureDesktop(page, attackType, width, height) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await delay(250);

  const report = await page.evaluate(() => {
    const vis = (el) => el && el.offsetParent !== null;
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight && r.height > 0,
      };
    };
    const headlineEl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(vis);
    const firstBundleEl = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(vis);
    return {
      headline: box(headlineEl),
      firstBundle: box(firstBundleEl),
    };
  });

  console.log(
    `[LAYOUT attack=${attackType} | profile=Teacher,personal_gmail,wa=default @ ${width}x${height}] ${JSON.stringify(report)}`
  );
  return report;
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await delay(400);

    // Go to Simulator view (Teacher preset is default)
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Simulator')
      );
      if (btn) btn.click();
    });
    await delay(500);

    // 1. Mobile 375x812 neutral & sim_swap sticky bar
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(300);
    const neutralMobile = await page.evaluate(() => {
      const btns = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'].map((type) => {
        const b = Array.from(document.querySelectorAll(`[data-attack-button="${type}"]`)).find(
          (el) => el.offsetParent !== null
        );
        if (!b) return { type, visible: false };
        const r = b.getBoundingClientRect();
        return {
          type,
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight && r.height > 0,
        };
      });
      return {
        pageScrollW: document.documentElement.scrollWidth,
        viewportW: window.innerWidth,
        btns,
      };
    });
    console.log(
      `[MOBILE NEUTRAL attack=none | profile=Teacher,personal_gmail,wa=default @ 375x812] ${JSON.stringify(neutralMobile)}`
    );

    await clickAttack(page, 'sim_swap');
    const stickyMobile = await page.evaluate(() => {
      const bar = document.querySelector('[data-mobile-sticky-bar="true"]');
      if (!bar) return null;
      const r = bar.getBoundingClientRect();
      return {
        text: (bar.textContent || '').replace(/\s+/g, ' ').trim(),
        height: Math.round(r.height),
        overflowing: bar.scrollHeight > bar.clientHeight + 1 || bar.scrollWidth > bar.clientWidth + 1,
      };
    });
    console.log(
      `[MOBILE STICKY attack=sim_swap | profile=Teacher,personal_gmail,wa=default @ 375x812] ${JSON.stringify(stickyMobile)}`
    );

    // 2. Desktop layout re-checks (1366x650, 1920x950, 1280x620)
    for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked']) {
      await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
      await clickAttack(page, atk);
      for (const [w, h] of [
        [1366, 650],
        [1920, 950],
        [1280, 620],
      ]) {
        await measureDesktop(page, atk, w, h);
      }
    }

    // 3. Screenshot 1: Hindi explainer with unreviewed notice (1366x650, sim_swap)
    await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
    await clickAttack(page, 'sim_swap');
    await page.evaluate(() => {
      const explainBtn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.offsetParent !== null && (b.textContent || '').includes('Explain in simple words')
      );
      if (explainBtn) explainBtn.click();
    });
    await delay(500);
    await page.evaluate(() => {
      const hiBtn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.offsetParent !== null && (b.textContent || '').includes('हिंदी')
      );
      if (hiBtn) hiBtn.click();
    });
    await delay(1200);

    const hiNoticeText = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('[data-translation-unreviewed="true"]')).find(
        (n) => n.offsetParent !== null
      );
      const card = el?.closest('.coach-card');
      if (card) {
        card.scrollIntoView({ behavior: 'instant', block: 'center' });
      }
      return el ? el.textContent?.trim() : null;
    });
    console.log(`[HINDI NOTICE TEXT]: ${hiNoticeText}`);
    await delay(250);
    await saveViewportScreenshot(page, 'step10b_hindi_explainer_notice.png');

    // 4. Screenshot 2: AI panel with failure diagnosis (1366x650)
    await page.evaluate(() => {
      const aiBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('AI: Off')
      );
      if (aiBtn) aiBtn.click();
    });
    await delay(2500);

    const aiPanelDiag = await page.evaluate(() => {
      const panel = document.querySelector('[data-ai-panel="true"]');
      const diag = document.querySelector('[data-ai-diagnosis="true"]');
      return {
        panelText: panel?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
        diagText: diag?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
      };
    });
    console.log(`[AI PANEL FAILURE]: ${JSON.stringify(aiPanelDiag)}`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(200);
    await saveViewportScreenshot(page, 'step10b_ai_panel_failure.png');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
