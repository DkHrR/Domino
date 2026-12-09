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

async function savePair(page, baseName) {
  for (const [suffix, fullPage] of [['viewport', false], ['full', true]]) {
    const filename = `${baseName}_${suffix}.png`;
    const localPath = path.join(LOCAL_DIR, filename);
    const artifactPath = path.join(ARTIFACT_DIR, filename);
    await page.screenshot({ path: localPath, fullPage });
    fs.copyFileSync(localPath, artifactPath);
    console.log(`Saved PNG: ${localPath}`);
  }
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
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find(
      (b) => b.offsetParent !== null
    );
    if (!el) throw new Error(`Attack button not found: ${t}`);
    el.click();
  }, atk);
  await delay(750);
}

async function measureMobilePageCoords(page, atk) {
  return page.evaluate((attackType) => {
    const sy = window.scrollY;
    const sticky = Array.from(document.querySelectorAll('[data-mobile-sticky-bar="true"]')).find((e) => e.getBoundingClientRect().height > 0);
    const atkBtn = Array.from(document.querySelectorAll(`[data-attack-button="sim_swap"]`)).find((e) => e.offsetParent !== null);
    const lpPanel = attackType === 'password_leaked'
      ? Array.from(document.querySelectorAll('[data-ineligible-password-note="true"]')).find((e) => e.offsetParent !== null)?.closest('.coach-card')
      : null;
    const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
    const firstCard = Array.from(document.querySelectorAll('svg:has(.graph-node) .graph-node')).find(
      (e) => e.getBoundingClientRect().height > 0
    );
    const bundlesH = Array.from(document.querySelectorAll('h3')).find(
      (h) => h.offsetParent !== null && (h.textContent || '').includes('Quick protection bundles')
    );
    const topStepsH = Array.from(document.querySelectorAll('h3')).find(
      (h) => h.offsetParent !== null && (h.textContent || '').includes('steps to take first')
    );

    const pageTop = (el) => (el ? Math.round(el.getBoundingClientRect().top + sy) : null);
    const pageBottom = (el) => (el ? Math.round(el.getBoundingClientRect().bottom + sy) : null);

    return {
      scrollY: Math.round(sy),
      stickyTop: pageTop(sticky),
      firstAttackBtnTop: pageTop(atkBtn),
      leakedPanelTop: attackType === 'password_leaked' ? pageTop(lpPanel) : 'n/a',
      headlineTop: pageTop(hl),
      headlineBottom: pageBottom(hl),
      firstGraphCardTop: pageTop(firstCard),
      bundlesTop: pageTop(bundlesH),
      topStepsTop: pageTop(topStepsH),
      docHeight: document.documentElement.scrollHeight,
    };
  }, atk);
}

async function measureDesktop(page) {
  return page.evaluate(() => {
    const sy = window.scrollY;
    const sx = window.scrollX;
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        top: Math.round(r.top + sy),
        left: Math.round(r.left + sx),
        width: Math.round(r.width),
      };
    };
    const atkBar = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((e) => e.offsetParent !== null)?.closest('section, .coach-card, div.space-y-3')?.parentElement || Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((e) => e.offsetParent !== null)?.closest('.coach-card');
    const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
    const bundlesH = Array.from(document.querySelectorAll('h3')).find(
      (h) => h.offsetParent !== null && (h.textContent || '').includes('Quick protection bundles')
    );
    const fixPanel = bundlesH?.closest('section') || bundlesH?.closest('.space-y-3');
    const firstCard = Array.from(document.querySelectorAll('svg:has(.graph-node) .graph-node')).find(
      (e) => e.getBoundingClientRect().height > 0
    );
    return {
      attackBar: box(atkBar),
      headline: box(hl),
      fixPanel: box(fixPanel),
      firstGraphCard: box(firstCard),
    };
  });
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  const budgetWarnings = [];
  try {
    const page = await browser.newPage();

    // 1. Mobile AFTER measurements & assertions
    for (const preset of ['Quick demo', 'Teacher']) {
      for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
        await page.setViewport({ width: 375, height: 812 });
        await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
        await delay(250);
        if (preset === 'Teacher') await selectPreset(page, 'Teacher');
        await clickAttack(page, atk);
        const m = await measureMobilePageCoords(page, atk);
        console.log(`[STEP 2 AFTER ${preset} | ${atk} @ 375x812]`, JSON.stringify(m));

        if (atk === 'password_leaked') {
          if (!(m.leakedPanelTop < m.headlineTop)) {
            throw new Error(`password_leaked panelTop (${m.leakedPanelTop}) >= headlineTop (${m.headlineTop})`);
          }
        } else {
          if (!(m.firstAttackBtnTop < m.headlineTop && m.headlineTop < m.topStepsTop && m.topStepsTop < m.firstGraphCardTop)) {
            throw new Error(`Order failed for ${preset} ${atk}: ${JSON.stringify(m)}`);
          }
          if (!(m.headlineBottom <= 812)) {
            budgetWarnings.push(`${preset} ${atk} headlineBottom=${m.headlineBottom} > 812`);
          }
          if (!(m.topStepsTop <= 1218)) {
            budgetWarnings.push(`${preset} ${atk} topStepsTop=${m.topStepsTop} > 1218`);
          }
        }
      }
    }

    await page.setViewport({ width: 360, height: 740 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    const m360 = await measureMobilePageCoords(page, 'sim_swap');
    console.log('[STEP 2 AFTER Quick demo | sim_swap @ 360x740]', JSON.stringify(m360));

    // 2. Desktop 1440x900 AFTER
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    const d1440 = await measureDesktop(page);
    console.log('[STEP 2 DESKTOP AFTER Quick demo | sim_swap @ 1440x900]', JSON.stringify(d1440));

    // 3. Desktop budgets (Teacher headline <= 170 and first bundle fully visible at 1366x650, 1920x950, 1280x620)
    for (const vp of [{ width: 1366, height: 650 }, { width: 1920, height: 950 }, { width: 1280, height: 620 }]) {
      await page.setViewport(vp);
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      await delay(250);
      await selectPreset(page, 'Teacher');
      await clickAttack(page, 'sim_swap');
      const b = await page.evaluate(() => {
        const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
        const fb = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find((e) => e.offsetParent !== null);
        const hr = hl?.getBoundingClientRect();
        const fr = fb?.getBoundingClientRect();
        return {
          headlineTop: hr ? Math.round(hr.top) : null,
          headlineBottom: hr ? Math.round(hr.bottom) : null,
          firstBundleTop: fr ? Math.round(fr.top) : null,
          firstBundleBottom: fr ? Math.round(fr.bottom) : null,
          firstBundleFullyVisible: fr ? fr.bottom <= window.innerHeight : false,
        };
      });
      console.log(`[STEP 2 DESKTOP BUDGET Teacher sim_swap @ ${vp.width}x${vp.height}]`, JSON.stringify(b));
    }

    // 4. Tab order: at 375x812, Quick demo + sim_swap, press Tab 15 times
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    const tabSequence = [];
    for (let i = 1; i <= 15; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 60);
        return { tag: el.tagName, top: Math.round(r.top + window.scrollY), label };
      });
      tabSequence.push({ step: i, ...info });
    }
    console.log('[STEP 2 TAB ORDER 15x]', JSON.stringify(tabSequence));

    // 5. STEP 4 Screenshots at 375x812 (viewport + full page)
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    await savePair(page, 'step15f_quick_demo_sim_swap');

    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'password_leaked');
    await savePair(page, 'step15f_quick_demo_password_leaked');

    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await selectPreset(page, 'Teacher');
    await clickAttack(page, 'email_hacked');
    await savePair(page, 'step15f_teacher_email_hacked');

    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await selectPreset(page, 'Select all');
    await clickAttack(page, 'phone_stolen');
    await savePair(page, 'step15f_select_all_phone_stolen');

    if (budgetWarnings.length > 0) {
      console.log('[STEP 2 BUDGET WARNINGS]', JSON.stringify(budgetWarnings));
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
