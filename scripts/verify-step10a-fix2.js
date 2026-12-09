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

async function measureElements1366(page, attackName) {
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await delay(250);

  const report = await page.evaluate(() => {
    const vis = (el) => el && el.getBoundingClientRect().height > 0 && window.getComputedStyle(el).display !== 'none';
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        visible: r.top >= 0 && r.bottom <= window.innerHeight && r.height > 0,
      };
    };

    const headlineEl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(vis);
    const chipsRowEl = headlineEl?.closest('.coach-card')?.querySelector('.flex.flex-wrap.items-center.justify-between');
    const doorsEl = Array.from(document.querySelectorAll('[data-doors-meter="true"]')).find(vis);
    const attackRowEl = Array.from(document.querySelectorAll('section[aria-label="Attack Vector Selection"] .grid')).find(vis);
    const aboutBtnEl = Array.from(document.querySelectorAll('[data-about-numbers-btn="true"]')).find(vis);
    const previewsNoteEl = Array.from(document.querySelectorAll('[data-phone-previews-note="true"]')).find(vis);
    const fixFirstEl = Array.from(document.querySelectorAll('.coach-card')).find(
      (c) => vis(c) && (c.textContent || '').includes('steps to take first')
    );
    const bundleEl = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(vis);

    return {
      headline: box(headlineEl),
      countsChipsRow: box(chipsRowEl),
      doorsMeter: box(doorsEl),
      attackSourceRow: box(attackRowEl),
      aboutButton: box(aboutBtnEl),
      previewsNote: box(previewsNoteEl),
      fixTheseFirstBlock: box(fixFirstEl),
      firstBundle: box(bundleEl),
    };
  });
  console.log(`[ITEM 1 ELEMENTS Teacher+${attackName} @ 1366x650]`, JSON.stringify(report));
}

async function measureViewport(page, metaLabel, width, height, requireBundle = true) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await delay(250);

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
  console.log(`[MEASURE ${metaLabel} @ ${width}x${height}]`, JSON.stringify(metrics));
  if (!metrics.headline || metrics.headline.top > 170) {
    throw new Error(`Headline top > 170 in ${metaLabel} @ ${width}x${height}: ${JSON.stringify(metrics)}`);
  }
  if (requireBundle && (!metrics.firstBundle || !metrics.firstBundle.fullyVisible)) {
    throw new Error(`First bundle not fully visible in ${metaLabel} @ ${width}x${height}: ${JSON.stringify(metrics)}`);
  }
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
      return { x: box.left, y: box.top, w: box.width, h: box.height, attrW, titleText, titleWidth: titleBox.width };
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

async function selectPreset(page, presetText, useSchoolAccount = false) {
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(200);
  await page.evaluate((pt) => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes(pt.toLowerCase())
    );
    if (btn) btn.click();
  }, presetText);
  await delay(150);
  if (useSchoolAccount) {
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
    });
    await delay(150);
  }
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(300);
}

async function clickAttack(page, type) {
  await page.evaluate((t) => {
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  }, type);
  await delay(950);
}

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  const page = await browser.newPage();

  // Teacher + Personal Gmail
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(300);
  await selectPreset(page, 'teacher', false);

  // Mobile 375x812 neutral & sticky bar
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
  await delay(200);
  const mobileNeutral = await page.evaluate(() => {
    const btns = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'].map((type) => {
      const el = Array.from(document.querySelectorAll(`[data-attack-button="${type}"]`)).find(
        (b) => b.offsetParent !== null
      );
      if (!el) return { type, missing: true };
      const r = el.getBoundingClientRect();
      return { type, top: Math.round(r.top), bottom: Math.round(r.bottom), fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight };
    });
    return { pageScrollW: document.documentElement.scrollWidth, viewportW: window.innerWidth, btns };
  });
  console.log('[ITEM 5 attack=none | profile=Teacher,personal_gmail,wa=default @ 375x812 neutral]', JSON.stringify(mobileNeutral));

  await clickAttack(page, 'sim_swap');
  const stickySimSwap = await page.evaluate(() => {
    const bar = Array.from(document.querySelectorAll('[data-mobile-sticky-bar="true"]')).find(
      (el) => el.offsetParent !== null
    );
    if (!bar) return null;
    const r = bar.getBoundingClientRect();
    return { text: bar.innerText.replace(/\s+/g, ' ').trim(), height: Math.round(r.height), overflowing: bar.scrollWidth > bar.clientWidth + 1 };
  });
  console.log('[ITEM 5 attack=sim_swap | profile=Teacher,personal_gmail,wa=default @ 375x812 sticky]', JSON.stringify(stickySimSwap));

  // Desktop Item 1 + Item 5: email_hacked, sim_swap, phone_stolen, zero-exposed
  await clickAttack(page, 'email_hacked');
  await measureElements1366(page, 'email_hacked');
  await saveViewportScreenshot(page, 'step10afix2_teacher_email_hacked_1366x650.png');
  for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
    await measureViewport(page, 'attack=email_hacked | profile=Teacher,personal_gmail,wa=default', w, h, true);
  }

  await clickAttack(page, 'sim_swap');
  await measureElements1366(page, 'sim_swap');
  for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
    await measureViewport(page, 'attack=sim_swap | profile=Teacher,personal_gmail,wa=default', w, h, true);
  }

  await clickAttack(page, 'phone_stolen');
  await measureElements1366(page, 'phone_stolen');
  await saveViewportScreenshot(page, 'step10afix2_teacher_phone_stolen_1366x650.png');
  for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
    await measureViewport(page, 'attack=phone_stolen | profile=Teacher,personal_gmail,wa=default', w, h, true);
  }

  // Zero-exposed
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(
      (el) => el.offsetParent !== null && (el.textContent || '').includes('Phone Theft Basics')
    );
    if (b) b.click();
  });
  await delay(600);
  for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
    await measureViewport(page, 'attack=phone_stolen(0_exposed) | profile=Teacher,personal_gmail,wa=default', w, h, false);
  }

  // Select all regression (school account off and on)
  for (const schoolOn of [false, true]) {
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await delay(300);
    await selectPreset(page, 'select all', schoolOn);
    const prof = schoolOn ? 'Select_all,school=phone,wa=default' : 'Select_all,personal_gmail,wa=default';
    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      await delay(200);
      for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
        await clickAttack(page, atk);
        await checkGraphGeometry(page, `attack=${atk} | profile=${prof} @ ${w}x${h}`);
      }
    }
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
