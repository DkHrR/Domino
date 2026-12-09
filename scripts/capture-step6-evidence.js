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

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function relativeLuminance({ r, g, b }) {
  const linear = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(hexToRgb(fgHex));
  const l2 = relativeLuminance(hexToRgb(bgHex));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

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
    const canvasEl = Array.from(
      document.querySelectorAll('section[aria-label="Account Recovery Graph Canvas"]')
    ).find((el) => el.offsetParent !== null);
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight,
      };
    };
    const canvasRect = canvasEl ? canvasEl.getBoundingClientRect() : null;
    return {
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      headline: box(headlineEl),
      firstBundle: box(bundleEl),
      graphVisibleHeight: canvasRect
        ? Math.max(0, Math.round(Math.min(canvasRect.bottom, window.innerHeight) - Math.max(canvasRect.top, 0)))
        : 0,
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
    const stickyBar = Array.from(document.querySelectorAll('div.lg\\:hidden')).find(
      (el) => el.offsetParent !== null && el.querySelector('[data-cascade-headline="true"]')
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

async function checkTagline(page, width, height) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await delay(200);
  const info = await page.evaluate(() => {
    const p = document.querySelector('header p');
    if (!p) return null;
    const style = getComputedStyle(p);
    return {
      text: p.innerText,
      scrollWidth: Math.round(p.scrollWidth),
      clientWidth: Math.round(p.clientWidth),
      height: Math.round(p.getBoundingClientRect().height),
      textOverflow: style.textOverflow,
      whiteSpace: style.whiteSpace,
      truncated: p.scrollWidth > p.clientWidth + 1,
    };
  });
  console.log(`[TAGLINE @ ${width}x${height}]`, JSON.stringify(info));
}

async function run() {
  console.log('=== WCAG CONTRAST RATIOS ===');
  console.log('Exposed chip (#9E2118 on #FEF0EE):', contrastRatio('#9E2118', '#FEF0EE'));
  console.log('PIN stands chip (#7A4B00 on #FEF6E6):', contrastRatio('#7A4B00', '#FEF6E6'));
  console.log('Safer chip (#14633E on #EAF7F0):', contrastRatio('#14633E', '#EAF7F0'));
  console.log('Primary button (#FFFFFF on #0F6E8C):', contrastRatio('#FFFFFF', '#0F6E8C'));
  console.log('Primary text on page (#1B2540 on #FAF7F2):', contrastRatio('#1B2540', '#FAF7F2'));
  console.log('Primary text on card (#1B2540 on #FFFFFF):', contrastRatio('#1B2540', '#FFFFFF'));

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const externalRequests = [];
  const page = await browser.newPage();
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(BASE_URL) && !url.startsWith('data:') && !url.startsWith('blob:')) {
      externalRequests.push(url);
    }
  });

  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(500);

  // Verify self-hosted fonts & zero external requests
  const fontCheck = await page.evaluate(async () => {
    await document.fonts.ready;
    const loaded = Array.from(document.fonts)
      .filter((f) => f.status === 'loaded')
      .map((f) => `${f.family} (${f.weight})`);
    return {
      loadedFonts: Array.from(new Set(loaded)),
      bodyBg: getComputedStyle(document.body).backgroundColor,
      bodyFont: getComputedStyle(document.body).fontFamily,
    };
  });
  console.log('[FONTS & THEME]', JSON.stringify(fontCheck));
  console.log('[EXTERNAL REQUESTS]', JSON.stringify(externalRequests));

  // Switch to Teacher preset cleanly first so we measure Teacher neutral start as well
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

  // Check tagline wrapping at 1366x650 and 375x812
  await checkTagline(page, 1366, 650);
  // Capture (a) 1366x650 neutral start
  await saveViewportScreenshot(page, 'step6_a_neutral_1366x650.png');

  // Check mobile 375x812 neutral start
  await checkTagline(page, 375, 812);
  await delay(300);
  const mobileNeutral = await page.evaluate(() => {
    const btns = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'].map((type) => {
      const el = document.querySelector(`[data-attack-button="${type}"]`);
      if (!el) return { type, missing: true };
      const r = el.getBoundingClientRect();
      return {
        type,
        label: el.innerText.trim(),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        left: Math.round(r.left),
        right: Math.round(r.right),
        fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth,
      };
    });
    const summaryRow = Array.from(document.querySelectorAll('div, button')).find((el) =>
      el.innerText.includes('apps selected')
    );
    return {
      summaryText: summaryRow ? summaryRow.innerText.replace(/\s+/g, ' ').trim() : null,
      pageScrollW: document.documentElement.scrollWidth,
      viewportW: window.innerWidth,
      attackButtons: btns,
    };
  });
  console.log('[MOBILE NEUTRAL @ 375x812]', JSON.stringify(mobileNeutral));
  // Capture (d) 375x812 neutral start
  await saveViewportScreenshot(page, 'step6_d_mobile_neutral_375x812.png');

  // Click breached email on 375x812 for (e) mobile after attack + font audit
  await page.evaluate(() => {
    const el = document.querySelector('[data-attack-button="email_hacked"]');
    if (el) el.click();
  });
  await delay(1200);
  await saveViewportScreenshot(page, 'step6_e_mobile_after_attack_375x812.png');
  await auditFontsUnder14(page, 'Teacher_email_hacked_375x812');

  // Now test 1366x650 sim_swap mid-cascade (b): reload fresh page at 1366x650, select Teacher, click sim_swap and screenshot ~300ms later
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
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
  await delay(200);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(300);
  await page.evaluate(() => {
    const el = document.querySelector('[data-attack-button="sim_swap"]');
    if (el) el.click();
  });
  await delay(280);
  await saveViewportScreenshot(page, 'step6_b_sim_swap_mid_1366x650.png');
  await delay(1100);

  // Case (i): Teacher + email_hacked
  await page.evaluate(() => {
    const el = document.querySelector('[data-attack-button="email_hacked"]');
    if (el) el.click();
  });
  await delay(1200);
  await measureViewport(page, 'case_i_teacher_email_hacked', 1366, 650);
  await measureViewport(page, 'case_i_teacher_email_hacked', 1920, 950);
  await measureViewport(page, 'case_i_teacher_email_hacked', 1280, 620);

  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await delay(250);
  await auditFontsUnder14(page, 'Teacher_email_hacked_1366x650');

  // Click separate_email_everywhere bundle button
  const clickedBundle = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('[data-bundle-button="true"]'));
    const target = btns.find((b) => b.innerText.toLowerCase().includes('separate recovery email'));
    if (target) {
      target.click();
      return target.innerText.replace(/\s+/g, ' ').trim();
    }
    return null;
  });
  console.log('[CLICKED BUNDLE]', JSON.stringify(clickedBundle));
  await delay(1200);
  // Capture (c) 1366x650 email_hacked after separate_email_everywhere bundle
  await saveViewportScreenshot(page, 'step6_c_email_after_bundle_1366x650.png');

  // Check for banned words ("hacked", "100% safe") in visible UI text
  const copyAudit = await page.evaluate(() => {
    const txt = document.body.innerText;
    return {
      hasHacked: /\bhacked\b/i.test(txt),
      has100Safe: /100%\s*safe/i.test(txt),
      hasOnlySpeed: /only speed can save these/i.test(txt),
      hasModelEstimate: /model estimate/i.test(txt),
    };
  });
  console.log('[COPY AUDIT]', JSON.stringify(copyAudit));

  // Case (ii): Select all + sim_swap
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
    const el = document.querySelector('[data-attack-button="sim_swap"]');
    if (el) el.click();
  });
  await delay(1400);

  const simCopyAudit = await page.evaluate(() => {
    const txt = document.body.innerText;
    return {
      hasHacked: /\bhacked\b/i.test(txt),
      has100Safe: /100%\s*safe/i.test(txt),
      hasOnlySpeed: /only speed can save these/i.test(txt),
      hasModelEstimate: /model estimate/i.test(txt),
    };
  });
  console.log('[SIM_SWAP COPY AUDIT]', JSON.stringify(simCopyAudit));

  await measureViewport(page, 'case_ii_select_all_sim_swap', 1366, 650);
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1920, 950);
  await measureViewport(page, 'case_ii_select_all_sim_swap', 1280, 620);

  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await delay(250);
  await auditFontsUnder14(page, 'SelectAll_sim_swap_1366x650');

  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
  await delay(250);
  await auditFontsUnder14(page, 'SelectAll_sim_swap_375x812');

  // Step 4 geometry regression across all 4 attacks at 1440x900 and 375x812
  for (const [w, h] of [[1440, 900], [375, 812]]) {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await delay(300);
    for (const type of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
      await page.evaluate((t) => {
        const el = document.querySelector(`[data-attack-button="${t}"]`);
        if (el) el.click();
      }, type);
      await delay(1200);
      await checkGraphGeometry(page, `${w}x${h}_${type}`);
    }
  }

  // (f) Emergency card exported to PDF, first page rendered as an image
  await page.setViewport({ width: 1366, height: 900, deviceScaleFactor: 1 });
  await page.evaluate(() => {
    const el = document.querySelector('[data-attack-button="sim_swap"]');
    if (el) el.click();
  });
  await delay(1100);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('emergency card')
    );
    if (btn) btn.click();
  });
  await delay(400);

  const pdfPath = path.join(LOCAL_DIR, 'step6_f_emergency_card.pdf');
  const pdfArtifactPath = path.join(ARTIFACT_DIR, 'step6_f_emergency_card.pdf');
  await page.pdf({
    path: pdfPath,
    format: 'A4',
    printBackground: true,
    margin: { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' },
  });
  fs.copyFileSync(pdfPath, pdfArtifactPath);
  const pdfBytes = fs.statSync(pdfPath).size;
  console.log(`Saved Emergency PDF: ${pdfPath} (${pdfBytes} bytes)`);

  // Render first page of print card cleanly at A4 aspect (794x1123 px) in print media mode
  await page.emulateMediaType('print');
  await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 1 });
  await delay(300);
  await saveViewportScreenshot(page, 'step6_f_emergency_card_page1.png');

  await browser.close();
  console.log('Step 6 verification and evidence capture complete.');
}

run().catch((err) => {
  console.error('Step 6 error:', err);
  process.exit(1);
});
