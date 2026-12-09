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

async function auditFontsUnder14(page, label) {
  const report = await page.evaluate(() => {
    const collect = (root) => {
      if (!root) return {};
      const out = {};
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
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
    };

    const rightCol = Array.from(document.querySelectorAll('div.hidden.lg\\:block')).find(
      (el) => el.offsetParent !== null && el.querySelector('[data-bundle-button="true"]')
    );
    const stickyBar = Array.from(document.querySelectorAll('[data-mobile-sticky-bar="true"]')).find(
      (el) => el.offsetParent !== null
    );

    return {
      rightCol: collect(rightCol),
      stickyBar: collect(stickyBar),
    };
  });
  console.log(`[FONT AUDIT ${label}]`, JSON.stringify(report));
  return report;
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
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(400);

  // Switch to Teacher preset cleanly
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

  // 1. Mobile 375x812 neutral attack buttons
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

  // 2. Click phone_stolen on 375x812 -> check sticky bar height & single-line & screenshot + Emergency card PDF
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="phone_stolen"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(1000);
  const stickyMetrics = await page.evaluate(() => {
    const bar = Array.from(document.querySelectorAll('[data-mobile-sticky-bar="true"]')).find(
      (el) => el.offsetParent !== null
    );
    if (!bar) return null;
    const r = bar.getBoundingClientRect();
    const children = Array.from(bar.children).map((c) => ({
      text: c.innerText.replace(/\s+/g, ' ').trim(),
      height: Math.round(c.getBoundingClientRect().height),
    }));
    return {
      text: bar.innerText.replace(/\s+/g, ' ').trim(),
      height: Math.round(r.height),
      scrollWidth: Math.round(bar.scrollWidth),
      clientWidth: Math.round(bar.clientWidth),
      overflowing: bar.scrollWidth > bar.clientWidth + 1,
      children,
    };
  });
  console.log('[STICKY BAR 375x812]', JSON.stringify(stickyMetrics));
  await saveViewportScreenshot(page, 'step8b_mobile_sticky_375x812.png');
  await auditFontsUnder14(page, 'Teacher_phone_stolen_375x812');

  // Open Emergency card for Teacher + phone_stolen -> export PDF + render page 1 PNG
  await page.setViewport({ width: 1366, height: 900, deviceScaleFactor: 1 });
  await delay(200);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('emergency card')
    );
    if (btn) btn.click();
  });
  await delay(300);
  const pdfPath = path.join(LOCAL_DIR, 'step8b_emergency_teacher_phone_stolen.pdf');
  const pdfArtifact = path.join(ARTIFACT_DIR, 'step8b_emergency_teacher_phone_stolen.pdf');
  await page.pdf({
    path: pdfPath,
    format: 'A4',
    printBackground: true,
    margin: { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' },
  });
  fs.copyFileSync(pdfPath, pdfArtifact);
  console.log(`Saved PDF: ${pdfPath} (${fs.statSync(pdfPath).size} bytes)`);
  await page.emulateMediaType('print');
  await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 1 });
  await delay(200);
  await saveViewportScreenshot(page, 'step8b_emergency_teacher_phone_stolen_page1.png');
  await page.emulateMediaType('screen');
  await page.keyboard.press('Escape');
  await delay(200);

  // 3. Case (i): Teacher + email_hacked @ 1366x650, 1920x950, 1280x620
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await delay(200);
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="email_hacked"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(1000);
  await measureViewport(page, 'case_i_teacher_email_hacked', 1366, 650);
  await saveViewportScreenshot(page, 'step8b_teacher_email_1366x650.png');
  await auditFontsUnder14(page, 'Teacher_email_hacked_1366x650');
  await measureViewport(page, 'case_i_teacher_email_hacked', 1920, 950);
  await measureViewport(page, 'case_i_teacher_email_hacked', 1280, 620);

  // 4. Case (ii): Select all + sim_swap @ 1366x650, 1920x950, 1280x620
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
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
  await delay(1200);
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1366, 650);
  await auditFontsUnder14(page, 'SelectAll_sim_swap_1366x650');
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1920, 950);
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1280, 620);

  // 5. Select all, all 4 attacks @ 1440x900 and 375x812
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
      await delay(1100);
      await checkGraphGeometry(page, `${w}x${h}_${type}`);
    }
  }

  await browser.close();
  console.log('Step 8b verification complete.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
