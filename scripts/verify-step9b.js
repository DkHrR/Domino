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
    const svg = Array.from(document.querySelectorAll('svg')).find((el) => {
      if (!el.querySelector('.graph-node')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (!svg) return { error: 'No visible Graph SVG found' };
    const nodes = Array.from(svg.querySelectorAll('.graph-node'));
    const rects = nodes.map((g) => {
      const rectEl = g.querySelector('rect');
      const titleEl = g.querySelector('text');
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
      .filter((r) => r.titleText.includes('…') || r.titleWidth > r.attrW - 50)
      .map((r) => `${r.titleText} (${Math.round(r.titleWidth)}/${r.attrW - 50})`);

    return {
      nodeCount: rects.length,
      overlaps,
      clipped,
      pageScrollW: document.documentElement.scrollWidth,
      viewportW: window.innerWidth,
    };
  });
  console.log(`[REGRESSION ${label}]`, JSON.stringify(report));
  return report;
}

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();

  // 1. Mobile 375x812 neutral & sticky bar (Teacher preset)
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(400);

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(200);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.innerText.trim().toLowerCase() === 'teacher'
    );
    if (btn) btn.click();
  });
  await delay(150);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(300);

  const mobileNeutral = await page.evaluate(() => {
    const btns = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'].map((type) => {
      const el = Array.from(document.querySelectorAll(`[data-attack-button="${type}"]`)).find(
        (b) => b.offsetParent !== null
      );
      if (!el) return { type, missing: true };
      const r = el.getBoundingClientRect();
      return {
        type,
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight,
      };
    });
    return { pageScrollW: document.documentElement.scrollWidth, viewportW: window.innerWidth, btns };
  });
  console.log('[MOBILE NEUTRAL 375x812]', JSON.stringify(mobileNeutral));

  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="phone_stolen"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(900);
  const stickyMetrics = await page.evaluate(() => {
    const bar = Array.from(document.querySelectorAll('[data-mobile-sticky-bar="true"]')).find(
      (el) => el.offsetParent !== null
    );
    if (!bar) return null;
    const r = bar.getBoundingClientRect();
    return {
      text: bar.innerText.replace(/\s+/g, ' ').trim(),
      height: Math.round(r.height),
      overflowing: bar.scrollWidth > bar.clientWidth + 1,
    };
  });
  console.log('[STICKY BAR 375x812]', JSON.stringify(stickyMetrics));

  // 2. Desktop 1366x650: Teacher + email_hacked measurements
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await delay(200);
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="email_hacked"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(900);
  await measureViewport(page, 'case_i_teacher_email_hacked', 1366, 650);
  await measureViewport(page, 'case_i_teacher_email_hacked', 1920, 950);
  await measureViewport(page, 'case_i_teacher_email_hacked', 1280, 620);

  // Screenshot A: Classroom/Meet question open in AppPicker (1366x650)
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(250);
  await page.evaluate(() => {
    const q = document.querySelector('[data-school-google-question="true"]');
    const schoolBtn = q
      ? Array.from(q.querySelectorAll('button')).find((b) => b.innerText.includes('A school account'))
      : null;
    if (schoolBtn) schoolBtn.click();
  });
  await delay(150);
  await page.evaluate(() => {
    const q = document.querySelector('[data-school-google-question="true"]');
    const phoneBtn = q
      ? Array.from(q.querySelectorAll('button')).find((b) => b.innerText.includes('My phone'))
      : null;
    if (phoneBtn) phoneBtn.click();
    if (q) q.scrollIntoView({ block: 'center' });
  });
  await delay(200);
  await saveViewportScreenshot(page, 'step9b_classroom_meet_question.png');

  // Proceed to simulation -> capture graph with School Google Account node + sim_swap
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(300);
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(1000);
  await saveViewportScreenshot(page, 'step9b_graph_school_account_node.png');

  // Expand "All individual settings", enable strong_2fa:whatsapp, capture WhatsApp question under its toggle
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) =>
        btn.offsetParent !== null &&
        btn.innerText.includes('All individual settings')
    );
    if (b) {
      b.scrollIntoView({ block: 'center' });
      b.click();
    }
  });
  await delay(300);
  const toggleRes = await page.evaluate(() => {
    const allCards = Array.from(document.querySelectorAll('.coach-card'));
    const individualCard = allCards.find(
      (card) => card.offsetParent !== null && (card.textContent || '').includes('All individual settings')
    );
    const waGroup = individualCard?.querySelector('[data-setting-group="WhatsApp"]');
    const rows = waGroup ? Array.from(waGroup.querySelectorAll('[data-setting-row="true"]')) : [];
    const waRow = rows.find((r) => {
      const txt = r.textContent || '';
      const btnTxt = (r.querySelector('button')?.textContent || '').trim();
      return txt.includes('Two-step verification PIN') && btnTxt === 'Off';
    });
    const btn = waRow ? waRow.querySelector('button') : null;
    const clickedText = waRow ? waRow.textContent.replace(/\s+/g, ' ').trim() : null;
    if (btn) btn.click();
    return { rowsLen: rows.length, foundWa: Boolean(waRow), clickedBtn: Boolean(btn), clickedText };
  });
  console.log('[WA TOGGLE STEP]', JSON.stringify(toggleRes));
  if (!toggleRes.foundWa || !toggleRes.clickedBtn) {
    throw new Error(`verify-step9b failed to click WhatsApp Two-step verification PIN toggle: ${JSON.stringify(toggleRes)}`);
  }
  await delay(300);
  const waQRes = await page.evaluate(() => {
    const waQ = Array.from(document.querySelectorAll('[data-whatsapp-recovery-question="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const notSureBtn = waQ
      ? Array.from(waQ.querySelectorAll('button')).find((b) => (b.textContent || '').includes('Not sure'))
      : null;
    if (notSureBtn) notSureBtn.click();
    if (waQ) waQ.scrollIntoView({ block: 'center', behavior: 'instant' });
    return { foundWaQ: Boolean(waQ), clickedNotSure: Boolean(notSureBtn) };
  });
  console.log('[WA QUESTION STEP]', JSON.stringify(waQRes));
  if (!waQRes.foundWaQ || !waQRes.clickedNotSure) {
    throw new Error(`verify-step9b failed to click WhatsApp Not sure button: ${JSON.stringify(waQRes)}`);
  }
  await delay(250);
  await saveViewportScreenshot(page, 'step9b_whatsapp_question_under_toggle.png');

  // 3. Reset to Select all + Personal Gmail -> measurements + 1440x900 / 375x812 geometry regression
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(300);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(200);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('select all')
    );
    if (btn) btn.click();
  });
  await delay(150);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(300);
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(1100);
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1366, 650);
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1920, 950);
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1280, 620);

  for (const [w, h] of [[1440, 900], [375, 812]]) {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await delay(250);
    for (const type of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
      await page.evaluate((t) => {
        const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find(
          (b) => b.offsetParent !== null
        );
        if (el) el.click();
      }, type);
      await delay(1000);
      await checkGraphGeometry(page, `${w}x${h}_${type}`);
    }
  }

  await browser.close();
  console.log('Step 9b verification complete.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
