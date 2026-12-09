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

async function measureViewport(page, metaLabel, width, height) {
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
  return metrics;
}

async function setupTeacher(page, useSchoolAccount) {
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

async function openIndividualSettings(page) {
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.offsetParent !== null && (btn.textContent || '').includes('All individual settings')
    );
    if (b && (b.textContent || '').includes('Show all')) b.click();
  });
  await delay(250);
}

async function toggleSettingInPanel(page, appName, helperSubstr, expectedCurrentBtn) {
  const res = await page.evaluate((app, helper, expectedBtn) => {
    const allCards = Array.from(document.querySelectorAll('.coach-card'));
    const individualCard = allCards.find(
      (card) => card.offsetParent !== null && (card.textContent || '').includes('All individual settings')
    );
    const group = individualCard?.querySelector(`[data-setting-group="${app}"]`) || individualCard;
    const rows = group ? Array.from(group.querySelectorAll('[data-setting-row="true"]')) : [];
    const targetRow = rows.find((r) => {
      const txt = r.textContent || '';
      const btnTxt = (r.querySelector('button')?.textContent || '').trim();
      return txt.includes(helper) && btnTxt === expectedBtn;
    });
    const btn = targetRow ? targetRow.querySelector('button') : null;
    const clickedText = targetRow ? targetRow.textContent.replace(/\s+/g, ' ').trim() : null;
    if (btn) btn.click();
    return { found: Boolean(targetRow), clicked: Boolean(btn), clickedText };
  }, appName, helperSubstr, expectedCurrentBtn);
  console.log(`[9d CLICK ${appName} | ${helperSubstr}]`, JSON.stringify(res));
  if (!res.found || !res.clicked) {
    throw new Error(`verify-step9d failed to click ${appName} (${helperSubstr}, expected ${expectedCurrentBtn}): ${JSON.stringify(res)}`);
  }
  await delay(250);
}

async function selectWhatsappAnswer(page, answerText) {
  const clicked = await page.evaluate((ans) => {
    const waQ = Array.from(document.querySelectorAll('[data-whatsapp-recovery-question="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const btn = waQ
      ? Array.from(waQ.querySelectorAll('button')).find((b) => (b.textContent || '').includes(ans))
      : null;
    if (btn) btn.click();
    return Boolean(btn);
  }, answerText);
  if (!clicked) {
    throw new Error(`verify-step9d failed to click WhatsApp answer: ${answerText}`);
  }
  await delay(200);
}

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();

  // UI Check 1: Top N steps heading & item count on Teacher + email_hacked (default)
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(300);
  await setupTeacher(page, false);
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="email_hacked"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(900);

  const topStepsInfo = await page.evaluate(() => {
    const allCards = Array.from(document.querySelectorAll('.coach-card'));
    const card = allCards.find(
      (c) => c.offsetParent !== null && (c.textContent || '').includes('steps to take first')
    );
    if (!card) return null;
    const h3 = card.querySelector('h3');
    const items = card.querySelectorAll('div.rounded-2xl');
    return {
      heading: h3 ? h3.innerText.trim() : null,
      itemCount: items.length,
      itemTitles: Array.from(items).map((el) => el.querySelector('h4')?.innerText.trim()),
    };
  });
  console.log('[UI CHECK Top N steps (Teacher + email_hacked default)]', JSON.stringify(topStepsInfo));

  // UI Check 2: Switch to sim_swap, enable strong_2fa:whatsapp -> main_email -> separate_recovery_email:whatsapp ON, report what screen shows
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(900);
  await openIndividualSettings(page);
  await toggleSettingInPanel(page, 'WhatsApp', 'Two-step verification PIN', 'Off');
  await selectWhatsappAnswer(page, 'My main email');

  // Screenshot of WhatsApp question with new 14px line
  await page.evaluate(() => {
    const waQ = Array.from(document.querySelectorAll('[data-whatsapp-recovery-question="true"]')).find(
      (el) => el.offsetParent !== null
    );
    if (waQ) waQ.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await delay(200);
  const waNewLineFontSize = await page.evaluate(() => {
    const waQ = Array.from(document.querySelectorAll('[data-whatsapp-recovery-question="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const lineEl = waQ
      ? Array.from(waQ.querySelectorAll('p')).find((p) =>
          (p.textContent || '').includes('both your SIM and your main email')
        )
      : null;
    return {
      text: lineEl ? lineEl.innerText.trim() : null,
      fontSize: lineEl ? window.getComputedStyle(lineEl).fontSize : null,
    };
  });
  console.log('[UI CHECK WhatsApp new line]', JSON.stringify(waNewLineFontSize));
  await saveViewportScreenshot(page, 'step9d_whatsapp_question_new_line.png');

  // Now turn ON separate_recovery_email:whatsapp as well and report what screen shows
  await toggleSettingInPanel(page, 'WhatsApp', 'Separate recovery email', 'Off');
  const mainPlusSepScreen = await page.evaluate(() => {
    const headlineEl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const waNodeBtn = Array.from(document.querySelectorAll('svg .graph-node')).find((el) =>
      (el.getAttribute('aria-label') || '').startsWith('WhatsApp:')
    );
    const waQ = Array.from(document.querySelectorAll('[data-whatsapp-recovery-question="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const allCards = Array.from(document.querySelectorAll('.coach-card'));
    const individualCard = allCards.find(
      (card) => card.offsetParent !== null && (card.textContent || '').includes('All individual settings')
    );
    const waGroup = individualCard?.querySelector('[data-setting-group="WhatsApp"]');
    const waToggles = waGroup
      ? Array.from(
          waGroup.querySelectorAll('[data-setting-row="true"], [data-whatsapp-separate-active="true"], [data-whatsapp-recovery-question="true"]')
        ).map((c) => c.innerText.replace(/\s+/g, ' ').trim())
      : [];
    return {
      headline: headlineEl ? headlineEl.innerText.replace(/\s+/g, ' ').trim() : null,
      waGraphAriaLabel: waNodeBtn ? waNodeBtn.getAttribute('aria-label') : null,
      waQuestionText: waQ ? waQ.innerText.replace(/\s+/g, ' ').trim() : null,
      waSettingCards: waToggles,
    };
  });
  console.log('[UI CHECK main_email + separate_recovery_email:whatsapp ON]', JSON.stringify(mainPlusSepScreen));
  if (!mainPlusSepScreen.waSettingCards.some((t) => t.includes('Separate recovery email') && t.endsWith('On'))) {
    throw new Error(`Expected WhatsApp Separate recovery email to be On: ${JSON.stringify(mainPlusSepScreen.waSettingCards)}`);
  }

  // Layout measurements: Teacher + school account (phone) + two-step ON (main_email, question open)
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(300);
  await setupTeacher(page, true);

  // Mobile neutral (attack=null, school=phone, wa question not open until attack chosen / individual settings opened)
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
  console.log('[LAYOUT attack=none | school=phone | wa=default @ 375x812 neutral]', JSON.stringify(mobileNeutral));

  // Choose sim_swap, enable WhatsApp two-step ON (main_email, question open), measure mobile sticky bar & desktop sizes
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(900);
  await openIndividualSettings(page);
  await toggleSettingInPanel(page, 'WhatsApp', 'Two-step verification PIN', 'Off');
  await selectWhatsappAnswer(page, 'My main email');

  await page.evaluate(() => window.scrollTo(0, 0));
  await delay(200);
  const mobileStickySimSwap = await page.evaluate(() => {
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
  console.log('[LAYOUT attack=sim_swap | school=phone | wa=main_email (2FA ON) @ 375x812 sticky]', JSON.stringify(mobileStickySimSwap));

  // Measure sim_swap desktop (headline <= 170, firstBundle fullyVisible) with WhatsApp 2FA ON (question open)
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await delay(250);
  await openIndividualSettings(page);
  await selectWhatsappAnswer(page, 'My main email');
  for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
    await measureViewport(page, 'attack=sim_swap | school=phone | wa=main_email (2FA ON)', w, h);
  }

  // Switch to email_hacked (WhatsApp 2FA ON & question stays open) and measure desktop
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="email_hacked"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(900);
  for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
    await measureViewport(page, 'attack=email_hacked | school=phone | wa=main_email (2FA ON)', w, h);
  }

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
