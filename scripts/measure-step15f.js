import puppeteer from 'puppeteer-core';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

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
    const vis = (el) => el && (el.offsetParent !== null || window.getComputedStyle(el).position === 'sticky' || window.getComputedStyle(el).position === 'fixed');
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
  try {
    const page = await browser.newPage();

    for (const preset of ['Quick demo', 'Teacher']) {
      for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
        await page.setViewport({ width: 375, height: 812 });
        await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
        await delay(250);
        if (preset === 'Teacher') await selectPreset(page, 'Teacher');
        await clickAttack(page, atk);
        const m = await measureMobilePageCoords(page, atk);
        console.log(`[STEP 0 ${preset} | ${atk} @ 375x812]`, JSON.stringify(m));
      }
    }

    await page.setViewport({ width: 360, height: 740 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    const m360 = await measureMobilePageCoords(page, 'sim_swap');
    console.log('[STEP 0 Quick demo | sim_swap @ 360x740]', JSON.stringify(m360));

    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    const d1440 = await measureDesktop(page);
    console.log('[STEP 0 DESKTOP Quick demo | sim_swap @ 1440x900]', JSON.stringify(d1440));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
