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

async function saveViewportScreenshot(page, filename) {
  const localPath = path.join(LOCAL_DIR, filename);
  const artifactPath = path.join(ARTIFACT_DIR, filename);
  await page.screenshot({ path: localPath, fullPage: false });
  fs.copyFileSync(localPath, artifactPath);
  console.log(`Saved PNG: ${localPath}`);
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

async function measureMobile(page) {
  return page.evaluate(() => {
    const sy = window.scrollY;
    const top = (el) => (el ? Math.round(el.getBoundingClientRect().top + sy) : null);
    const bot = (el) => (el ? Math.round(el.getBoundingClientRect().bottom + sy) : null);

    const atkBtn = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((e) => e.offsetParent !== null);
    const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
    const block = document.querySelector('[data-plain-result-block="true"]');
    const paras = block ? Array.from(block.querySelectorAll('p')) : [];
    const fb = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find((e) => e.offsetParent !== null);
    const topStepsH = Array.from(document.querySelectorAll('h3')).find(
      (h) => h.offsetParent !== null && (h.textContent || '').includes('steps to take first')
    );
    const firstCard = Array.from(document.querySelectorAll('svg:has(.graph-node) .graph-node')).find(
      (e) => e.getBoundingClientRect().height > 0
    );

    return {
      attackBtnTop: top(atkBtn),
      headlineTop: top(hl),
      blockTop: top(block),
      blockBottom: bot(block),
      attackerLineBottom: bot(paras[0]),
      countSentenceBottom: bot(paras[1]),
      firstBundleTop: top(fb),
      topStepsTop: top(topStepsH),
      firstGraphCardTop: top(firstCard),
    };
  });
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // 1. Neutral state @ 375x812
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(300);
    const neutral375 = await page.evaluate(() => {
      const types = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'];
      const btns = types.map((t) => {
        const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((b) => b.offsetParent !== null);
        const r = el.getBoundingClientRect();
        return { type: t, top: Math.round(r.top), bottom: Math.round(r.bottom) };
      });
      return { btns, docHeight: document.documentElement.scrollHeight };
    });
    console.log('[STEP 3 NEUTRAL @ 375x812]', JSON.stringify(neutral375));

    // 2. Mobile budgets @ 375x812 and 360x740
    for (const vp of [{ width: 375, height: 812 }, { width: 360, height: 740 }]) {
      for (const preset of ['Quick demo', 'Teacher']) {
        for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
          await page.setViewport(vp);
          await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
          await delay(200);
          if (preset === 'Teacher') await selectPreset(page, 'Teacher');
          await clickAttack(page, atk);
          const m = await measureMobile(page);
          console.log(`[15h MOBILE ${preset} | ${atk} @ ${vp.width}x${vp.height}]`, JSON.stringify(m));

          if (vp.width === 375 && atk !== 'password_leaked') {
            if (!(m.blockTop <= 560)) {
              throw new Error(`FAILED ${preset} ${atk} blockTop=${m.blockTop} > 560`);
            }
            if (!(m.attackerLineBottom <= 812 && m.countSentenceBottom <= 812)) {
              throw new Error(`FAILED ${preset} ${atk} paragraphs bottom > 812: ${JSON.stringify(m)}`);
            }
            if (!(m.attackBtnTop < m.headlineTop && m.headlineTop < m.blockTop && m.blockTop < m.firstBundleTop && m.firstBundleTop < m.topStepsTop && m.topStepsTop < m.firstGraphCardTop)) {
              throw new Error(`FAILED ${preset} ${atk} order: ${JSON.stringify(m)}`);
            }
          }
        }
      }
    }

    // 3. Desktop 1440x900 Quick demo + sim_swap (HARD assertions) + 1366x650
    for (const vp of [{ width: 1440, height: 900 }, { width: 1366, height: 650 }]) {
      await page.setViewport(vp);
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      await delay(250);
      await clickAttack(page, 'sim_swap');
      const d = await page.evaluate(() => {
        const sy = window.scrollY;
        const sx = window.scrollX;
        const box = (el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { top: Math.round(r.top + sy), left: Math.round(r.left + sx), width: Math.round(r.width), height: Math.round(r.height) };
        };
        const atkSec = document.querySelector('section[aria-label="Attack Vector Selection"]');
        const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
        const fixSec = document.querySelector('section[aria-label="Fix Panel and Defense Protections"]');
        const block = document.querySelector('[data-plain-result-block="true"]');
        const firstCard = Array.from(document.querySelectorAll('svg:has(.graph-node) .graph-node')).find(
          (e) => e.getBoundingClientRect().height > 0
        );
        return {
          attackBar: box(atkSec),
          headline: box(hl),
          fixPanel: box(fixSec),
          block: box(block),
          firstGraphCard: box(firstCard),
        };
      });
      console.log(`[15h DESKTOP Quick demo | sim_swap @ ${vp.width}x${vp.height}]`, JSON.stringify(d));
      if (vp.width === 1440) {
        if (!(d.block.height <= 170)) throw new Error(`FAILED 1440x900 block height=${d.block.height} > 170`);
        if (!(d.firstGraphCard.top <= 560)) throw new Error(`FAILED 1440x900 firstGraphCard.top=${d.firstGraphCard.top} > 560`);
      }
    }

    // 4. Desktop budgets Teacher sim_swap at 1366x650, 1920x950, 1280x620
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
          firstBundleTop: fr ? Math.round(fr.top) : null,
          firstBundleBottom: fr ? Math.round(fr.bottom) : null,
          firstBundleFullyVisible: fr ? fr.bottom <= window.innerHeight : false,
        };
      });
      console.log(`[15h DESKTOP BUDGET Teacher sim_swap @ ${vp.width}x${vp.height}]`, JSON.stringify(b));
      if (!(b.headlineTop <= 170 && b.firstBundleFullyVisible)) {
        throw new Error(`FAILED desktop budget @ ${vp.width}x${vp.height}: ${JSON.stringify(b)}`);
      }
    }

    // 5. Tab order 20x @ 375x812 Quick demo + sim_swap
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    const tabs = [];
    for (let i = 1; i <= 20; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 60);
        return { top: Math.round(r.top + window.scrollY), label };
      });
      tabs.push({ step: i, ...info });
    }
    console.log('[15h TAB ORDER 20x]', JSON.stringify(tabs));

    // 6. Screenshots
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    await saveViewportScreenshot(page, 'step15h_quick_demo_sim_swap_375x812.png');

    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'email_hacked');
    await saveViewportScreenshot(page, 'step15h_quick_demo_email_hacked_375x812.png');

    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await selectPreset(page, 'Teacher');
    await clickAttack(page, 'phone_stolen');
    await saveViewportScreenshot(page, 'step15h_teacher_phone_stolen_375x812.png');

    await page.setViewport({ width: 360, height: 740 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    await saveViewportScreenshot(page, 'step15h_quick_demo_sim_swap_360x740.png');

    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickAttack(page, 'sim_swap');
    await saveViewportScreenshot(page, 'step15h_quick_demo_sim_swap_1440x900.png');

    await page.setViewport({ width: 1366, height: 650 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await selectPreset(page, 'Teacher');
    await clickAttack(page, 'sim_swap');
    await saveViewportScreenshot(page, 'step15h_teacher_sim_swap_1366x650.png');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
