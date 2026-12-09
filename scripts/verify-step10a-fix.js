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

async function measureViewport(page, metaLabel, width, height, requireBundle = true) {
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

  // 1. Teacher + Personal Gmail: desktop layouts for email_hacked, sim_swap, zero-exposed
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(300);
  await selectPreset(page, 'teacher', false);

  await clickAttack(page, 'email_hacked');
  for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
    await measureViewport(page, 'attack=email_hacked | profile=Teacher,personal_gmail,wa=default', w, h, true);
  }

  // Live hover on NOT-reached node (WhatsApp) & EXPOSED node (Instagram) under email_hacked
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await delay(200);
  const hoverNodeAndPrint = async (prefix, screenshotName) => {
    const box = await page.evaluate((p) => {
      const node = Array.from(document.querySelectorAll('svg .graph-node')).find((el) =>
        (el.getAttribute('aria-label') || '').startsWith(p)
      );
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, aria: node.getAttribute('aria-label') };
    }, prefix);
    if (box) {
      await page.mouse.move(box.x, box.y);
      await delay(200);
    }
    const tipText = await page.evaluate(() => {
      const t = document.querySelector('[role="tooltip"]');
      return t ? t.innerText.replace(/\s+/g, ' ').trim() : null;
    });
    console.log(`[LIVE TOOLTIP ${prefix}]`, JSON.stringify({ aria: box?.aria, tooltip: tipText }));
    if (screenshotName) {
      await saveViewportScreenshot(page, screenshotName);
    }
    await page.mouse.move(10, 10);
    await delay(100);
  };

  await hoverNodeAndPrint('WhatsApp:', 'step10afix_tooltip_not_reached.png');
  await hoverNodeAndPrint('Instagram:', 'step10afix_tooltip_exposed.png');

  // Teacher + sim_swap
  await clickAttack(page, 'sim_swap');
  for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
    await measureViewport(page, 'attack=sim_swap | profile=Teacher,personal_gmail,wa=default', w, h, true);
  }

  // Zero-exposed: phone_stolen + Phone Theft Basics
  await clickAttack(page, 'phone_stolen');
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
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await delay(200);
  await saveViewportScreenshot(page, 'step10afix_zero_exposed_1366x650.png');

  // Capture Share Card PNG
  await page.evaluate(() => {
    window.__capturedShareDataUrl = null;
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      if (blob && blob.type === 'image/png') {
        const reader = new FileReader();
        reader.onloadend = () => {
          window.__capturedShareDataUrl = reader.result;
        };
        reader.readAsDataURL(blob);
      }
      return orig(blob);
    };
  });
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (el) => el.offsetParent !== null && (el.textContent || '').includes('Save share image')
    );
    if (b) b.click();
  });
  await delay(500);
  const shareUrl = await page.evaluate(() => window.__capturedShareDataUrl);
  if (shareUrl) {
    const base64 = shareUrl.split(',')[1];
    const pLocal = path.join(LOCAL_DIR, 'step10afix_share_card.png');
    const pArt = path.join(ARTIFACT_DIR, 'step10afix_share_card.png');
    fs.writeFileSync(pLocal, Buffer.from(base64, 'base64'));
    fs.copyFileSync(pLocal, pArt);
    console.log(`Saved PNG: ${pLocal}`);
  }

  // Mobile 375x812: About button visible without scrolling, popover opens, fits, Close visible, textContent exact, tap outside closes
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await delay(300);
  const aboutMobileBtn = await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('[data-about-numbers-btn="true"]')).find(
      (el) => el.offsetParent !== null
    );
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return {
      text: b.innerText.trim(),
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight,
    };
  });
  console.log('[MOBILE 375x812 About button (no scroll)]', JSON.stringify(aboutMobileBtn));

  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('[data-about-numbers-btn="true"]')).find(
      (el) => el.offsetParent !== null
    );
    if (b) b.click();
  });
  await delay(250);
  const aboutPopoverInfo = await page.evaluate(() => {
    const dlg = Array.from(document.querySelectorAll('[role="dialog"][aria-label="About these numbers"]')).find(
      (el) => el.getBoundingClientRect().height > 0
    );
    if (!dlg) return null;
    const r = dlg.getBoundingClientRect();
    const closeBtn = dlg.querySelector('button[aria-label="Close about these numbers"]');
    const cr = closeBtn ? closeBtn.getBoundingClientRect() : null;
    const p = dlg.querySelector('p');
    return {
      heading: dlg.querySelector('span')?.innerText.trim(),
      fitsViewport: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight,
      closeVisible: cr ? cr.width > 0 && cr.height > 0 && cr.right <= window.innerWidth : false,
      bodyTextContent: p ? p.textContent : null,
      fullPopoverTextContent: dlg.textContent,
    };
  });
  console.log('[A1 & ITEM 4 MOBILE POPOVER 375x812]', JSON.stringify(aboutPopoverInfo));
  await saveViewportScreenshot(page, 'step10afix_about_popover_375x812.png');

  // Tap outside to close popover
  await page.mouse.click(10, 10);
  await delay(200);
  const stillOpenAfterOutsideTap = await page.evaluate(() =>
    Boolean(
      Array.from(document.querySelectorAll('[role="dialog"][aria-label="About these numbers"]')).find(
        (el) => el.getBoundingClientRect().height > 0
      )
    )
  );
  console.log('[MOBILE 375x812 popover open after outside tap]', stillOpenAfterOutsideTap);

  // Select all + sim_swap desktop measurements + Select all regression (school off & on)
  for (const schoolOn of [false, true]) {
    await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await delay(300);
    await selectPreset(page, 'select all', schoolOn);
    const prof = schoolOn ? 'Select_all,school=phone,wa=default' : 'Select_all,personal_gmail,wa=default';

    if (!schoolOn) {
      await clickAttack(page, 'sim_swap');
      for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
        await measureViewport(page, `attack=sim_swap | profile=${prof}`, w, h, true);
      }
    }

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
