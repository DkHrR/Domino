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

async function selectPresetAndSchoolAccount(page, presetButtonText, recoveryButtonText = 'My phone') {
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(200);
  await page.evaluate((presetText) => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes(presetText.toLowerCase())
    );
    if (btn) btn.click();
  }, presetButtonText);
  await delay(150);
  await page.evaluate(() => {
    const q = document.querySelector('[data-school-google-question="true"]');
    const schoolBtn = q
      ? Array.from(q.querySelectorAll('button')).find((b) => b.innerText.includes('A school account'))
      : null;
    if (schoolBtn) schoolBtn.click();
  });
  await delay(150);
  await page.evaluate((recText) => {
    const q = document.querySelector('[data-school-google-question="true"]');
    const recBtn = q
      ? Array.from(q.querySelectorAll('button')).find((b) => b.innerText.includes(recText))
      : null;
    if (recBtn) recBtn.click();
  }, recoveryButtonText);
  await delay(150);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(300);
}

async function expandAndEnableWhatsApp2FA(page, recoveryBtnText = 'My main email') {
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.offsetParent !== null && (btn.textContent || '').includes('All individual settings')
    );
    if (b) b.click();
  });
  await delay(250);
  await page.evaluate(() => {
    const allCards = Array.from(document.querySelectorAll('.coach-card'));
    const individualCard = allCards.find(
      (card) => card.offsetParent !== null && (card.textContent || '').includes('All individual settings')
    );
    const cards = individualCard ? Array.from(individualCard.querySelectorAll('div.rounded-2xl')) : [];
    const waCard = cards.find((c) => {
      const txt = c.textContent || '';
      const btnTxt = (c.querySelector('button')?.textContent || '').trim();
      return (
        txt.includes('WhatsApp') &&
        txt.includes('Two-step verification PIN') &&
        !c.getAttribute('data-whatsapp-recovery-question') &&
        btnTxt === 'Off'
      );
    });
    const btn = waCard ? waCard.querySelector('button') : null;
    if (btn) btn.click();
  });
  await delay(250);
  await page.evaluate((recText) => {
    const waQ = Array.from(document.querySelectorAll('[data-whatsapp-recovery-question="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const recBtn = waQ
      ? Array.from(waQ.querySelectorAll('button')).find((b) => (b.textContent || '').includes(recText))
      : null;
    if (recBtn) recBtn.click();
  }, recoveryBtnText);
  await delay(200);
}

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();

  // 1. Mobile 375x812: Teacher + school account (neutral + after sim_swap with WhatsApp 2FA ON & question open)
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(300);
  await selectPresetAndSchoolAccount(page, 'teacher', 'My phone');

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
  console.log('[MOBILE NEUTRAL Teacher+School 375x812]', JSON.stringify(mobileNeutral));
  await saveViewportScreenshot(page, 'step9c_teacher_school_wa_neutral_375x812.png');

  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(900);
  await expandAndEnableWhatsApp2FA(page, 'My main email');

  await page.evaluate(() => window.scrollTo(0, 0));
  await delay(250);
  const stickyMetrics = await page.evaluate(() => {
    const bar = Array.from(document.querySelectorAll('[data-mobile-sticky-bar="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const waQ = Array.from(document.querySelectorAll('[data-whatsapp-recovery-question="true"]')).find(
      (el) => el.offsetParent !== null
    );
    if (!bar) return null;
    const r = bar.getBoundingClientRect();
    return {
      text: bar.innerText.replace(/\s+/g, ' ').trim(),
      height: Math.round(r.height),
      overflowing: bar.scrollWidth > bar.clientWidth + 1,
      waQuestionOpen: Boolean(waQ),
    };
  });
  console.log('[MOBILE SIM_SWAP STICKY Teacher+School+WA_ON 375x812]', JSON.stringify(stickyMetrics));
  await saveViewportScreenshot(page, 'step9c_teacher_school_wa_sim_swap_375x812.png');

  // 2. Desktop measurements: Teacher + school account + WhatsApp two-step ON with question open (sim_swap so bundles show)
  await measureViewport(page, 'teacher_school_wa_open', 1366, 650);
  await measureViewport(page, 'teacher_school_wa_open', 1920, 950);
  await measureViewport(page, 'teacher_school_wa_open', 1280, 620);

  // 3. Item 4: What FixPanel shows for strong_2fa:whatsapp in email_hacked with main_email recovery
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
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
      b.innerText.trim().toLowerCase() === 'teacher'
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
    const el = Array.from(document.querySelectorAll('[data-attack-button="email_hacked"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(900);
  // First turn ON strong_2fa:whatsapp, set main_email, then turn it OFF again or keep it ON to inspect FixPanel
  await expandAndEnableWhatsApp2FA(page, 'My main email');
  // Toggle it back OFF so we see what FixPanel shows before toggling, while main_email recovery is saved
  await page.evaluate(() => {
    const allCards = Array.from(document.querySelectorAll('.coach-card'));
    const individualCard = allCards.find(
      (card) => card.offsetParent !== null && (card.textContent || '').includes('All individual settings')
    );
    const cards = individualCard ? Array.from(individualCard.querySelectorAll('div.rounded-2xl')) : [];
    const waCard = cards.find((c) => {
      const txt = c.textContent || '';
      const btnTxt = (c.querySelector('button')?.textContent || '').trim();
      return (
        txt.includes('WhatsApp') &&
        txt.includes('Two-step verification PIN') &&
        !c.getAttribute('data-whatsapp-recovery-question') &&
        btnTxt === 'On'
      );
    });
    const btn = waCard ? waCard.querySelector('button') : null;
    if (btn) btn.click();
  });
  await delay(250);
  const fixPanelInfo = await page.evaluate(() => {
    const allCards = Array.from(document.querySelectorAll('.coach-card'));
    const top3Card = allCards.find(
      (card) => card.offsetParent !== null && (card.textContent || '').includes('Top 3 steps to take first')
    );
    const individualCard = allCards.find(
      (card) => card.offsetParent !== null && (card.textContent || '').includes('All individual settings')
    );
    const cards = individualCard ? Array.from(individualCard.querySelectorAll('div.rounded-2xl')) : [];
    const waCard = cards.find((c) => {
      const txt = c.textContent || '';
      return txt.includes('WhatsApp') && txt.includes('Two-step verification PIN');
    });
    if (waCard) waCard.scrollIntoView({ block: 'center', behavior: 'instant' });
    return {
      top3Text: top3Card ? top3Card.innerText.replace(/\s+/g, ' ').trim() : null,
      waCardText: waCard ? waCard.innerText.replace(/\s+/g, ' ').trim() : null,
    };
  });
  console.log('[FIXPANEL ITEM 4 email_hacked + main_email]', JSON.stringify(fixPanelInfo));
  await delay(200);
  await saveViewportScreenshot(page, 'step9c_fixpanel_whatsapp_email_hacked.png');

  // 4. Select all + school account (phone mode), all 4 attacks, 1440x900 & 375x812
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(300);
  await selectPresetAndSchoolAccount(page, 'select all', 'My phone');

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
      await checkGraphGeometry(page, `select_all_school_${w}x${h}_${type}`);
      if (w === 1440 && type === 'sim_swap') {
        await page.evaluate(() => window.scrollTo(0, 0));
        await delay(200);
        await saveViewportScreenshot(page, 'step9c_select_all_school_1440x900.png');
      }
    }
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
