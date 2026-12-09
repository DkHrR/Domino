import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync, copyFileSync } from 'fs';
import path from 'path';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No Chrome/Edge binary found');

const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const LOCAL_DIR = path.resolve('screenshots');
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
mkdirSync(LOCAL_DIR, { recursive: true });
mkdirSync(ARTIFACT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
};

async function saveShot(page, name) {
  const localPath = path.join(LOCAL_DIR, name);
  const artPath = path.join(ARTIFACT_DIR, name);
  await page.screenshot({ path: localPath, fullPage: false });
  copyFileSync(localPath, artPath);
  console.log(`Saved PNG: ${localPath}`);
}

async function openApp(page, viewport, preset = 'Quick demo') {
  await page.setViewport(viewport);
  await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
  await sleep(250);
  if (preset !== 'Quick demo') {
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Choose apps')
      );
      if (btn) btn.click();
    });
    await sleep(200);
    await page.evaluate((pt) => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.innerText || '').toLowerCase().includes(pt.toLowerCase())
      );
      if (btn) btn.click();
    }, preset);
    await sleep(150);
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.innerText || '').toLowerCase().includes('proceed to simulation')
      );
      if (btn) btn.click();
    });
    await sleep(300);
  }
}

async function clickAttack(page, type) {
  await page.evaluate((t) => {
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  }, type);
  await sleep(750);
}

async function measureTabOrder(page, count) {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.mouse.click(1, 1);
  const stops = [];
  for (let i = 1; i <= count; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate((step) => {
      const el = document.activeElement;
      if (!el || el === document.body) return { step, top: -1, left: -1, label: '(body)' };
      const r = el.getBoundingClientRect();
      return {
        step,
        top: Math.round(r.top + window.scrollY),
        left: Math.round(r.left + window.scrollX),
        inGraph: Boolean(el.closest('svg')),
        label: (el.textContent || el.getAttribute('aria-label') || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 48),
      };
    }, i);
    stops.push(info);
  }
  return stops;
}

function assertNonDecreasing(stops, label) {
  for (let i = 1; i < stops.length; i++) {
    const prev = stops[i - 1];
    const curr = stops[i];
    // GraphCanvas internals are untouched by rule and tab column-0 then column-1
    if (prev.inGraph && curr.inGraph) continue;
    if (curr.top < prev.top) {
      // Allow same-row tolerance of <= 4px if left increases
      if (prev.top - curr.top <= 4 && curr.left >= prev.left) continue;
      throw new Error(
        `Tab order violation (${label}) at step ${curr.step}: "${curr.label}" (top=${curr.top}) came after "${prev.label}" (top=${prev.top})`
      );
    }
    if (curr.top === prev.top && curr.left < prev.left) {
      throw new Error(
        `Tab order same-row left violation (${label}) at step ${curr.step}: "${curr.label}" (left=${curr.left}) came after "${prev.label}" (left=${prev.left})`
      );
    }
  }
}

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // PART A: Tab order checks at 375x812
    await openApp(page, { width: 375, height: 812 }, 'Quick demo');
    const neutralStops = await measureTabOrder(page, 12);
    console.log('[15i PART A NEUTRAL 12x]', JSON.stringify(neutralStops));
    assertNonDecreasing(neutralStops, 'Neutral Quick demo');

    await clickAttack(page, 'sim_swap');
    const simStops = await measureTabOrder(page, 22);
    console.log('[15i PART A Quick demo sim_swap 22x]', JSON.stringify(simStops));
    assertNonDecreasing(simStops, 'Quick demo sim_swap');
    const emIdx = simStops.findIndex((s) => s.label.includes('Open emergency card'));
    const exIdx = simStops.findIndex((s) => s.label.includes('Explain in simple words'));
    assert(emIdx >= 0 && exIdx >= 0 && emIdx < exIdx, `Expected Open emergency card (${emIdx}) before Explain (${exIdx})`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(100);
    await saveShot(page, 'step15i_quick_demo_sim_swap_375x812.png');

    await openApp(page, { width: 375, height: 812 }, 'Teacher');
    await clickAttack(page, 'email_hacked');
    const teacherStops = await measureTabOrder(page, 22);
    console.log('[15i PART A Teacher email_hacked 22x]', JSON.stringify(teacherStops));
    assertNonDecreasing(teacherStops, 'Teacher email_hacked');
    const tEmIdx = teacherStops.findIndex((s) => s.label.includes('Open emergency card'));
    const tExIdx = teacherStops.findIndex((s) => s.label.includes('Explain in simple words'));
    assert(tEmIdx >= 0 && tExIdx >= 0 && tEmIdx < tExIdx, `Teacher: Open emergency card (${tEmIdx}) before Explain (${tExIdx})`);

    // PART B: AFTER explainer reset behavior at 375x812 and 1440x900
    for (const vp of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
      await openApp(page, vp, 'Quick demo');
      await clickAttack(page, 'sim_swap');
      await page.evaluate(() => {
        const b = Array.from(document.querySelectorAll('button')).find((el) => el.textContent?.includes('Explain in simple words'));
        b?.click();
      });
      await sleep(300);
      const readPanel = () => page.evaluate(() => {
        const h = Array.from(document.querySelectorAll('h4, h3, div, span')).find((el) => el.textContent?.trim() === 'Plain-language explanation');
        if (!h) return { open: false, text: null };
        return { open: true, text: h.closest('div.coach-card')?.querySelector('p')?.textContent?.trim() || '' };
      });
      const openSim = await readPanel();
      assert(openSim.open, `Part B ${vp.width}: expected Explain panel open on sim_swap`);

      await clickAttack(page, 'email_hacked');
      const afterEmail = await readPanel();
      assert(!afterEmail.open && afterEmail.text === null, `Part B ${vp.width}: expected Explain closed after email_hacked`);

      await clickAttack(page, 'sim_swap');
      await page.evaluate(() => {
        const b = Array.from(document.querySelectorAll('button')).find((el) => el.textContent?.includes('Explain in simple words'));
        b?.click();
      });
      await sleep(300);
      await clickAttack(page, 'password_leaked');
      const afterPwd = await readPanel();
      assert(!afterPwd.open && afterPwd.text === null, `Part B ${vp.width}: expected Explain closed after password_leaked`);

      await clickAttack(page, 'sim_swap');
      await page.evaluate(() => {
        const b = Array.from(document.querySelectorAll('button')).find((el) => el.textContent?.includes('Explain in simple words'));
        b?.click();
      });
      await sleep(300);
      const hasHindi = await page.evaluate(() => {
        const hiBtn = Array.from(document.querySelectorAll('button')).find((el) => el.textContent?.includes('हिंदी'));
        if (hiBtn) {
          hiBtn.click();
          return true;
        }
        Array.from(document.querySelectorAll('button')).find((el) => el.textContent?.trim() === 'English')?.click();
        return false;
      });
      await sleep(300);
      const afterHi = await readPanel();
      if (hasHindi) {
        assert(afterHi.open && afterHi.text?.includes('सिम स्वैप'), `Part B ${vp.width}: expected Hindi text`);
      } else {
        assert(afterHi.open, `Part B ${vp.width}: expected English language button to keep panel open`);
      }
      console.log(`[15i PART B AFTER ${vp.width}x${vp.height}]`, JSON.stringify({ openSim: openSim.open, afterEmail, afterPwd, langOpen: afterHi.open, hiSkipped: !hasHindi }));
    }

    // PART C: phone leaked-password collapsed & expanded budgets at 375x812
    for (const preset of ['Quick demo', 'Teacher']) {
      await openApp(page, { width: 375, height: 812 }, preset);
      await clickAttack(page, 'password_leaked');
      const collapsed = await page.evaluate(() => {
        const row = document.querySelector('[data-leaked-summary-row="true"]');
        const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
        const block = document.querySelector('[data-plain-result-block="true"]');
        const att = block?.querySelector('p');
        return {
          summaryText: row?.querySelector('span')?.textContent?.trim() || null,
          headlineBottom: hl ? Math.round(hl.getBoundingClientRect().bottom) : null,
          blockTop: block ? Math.round(block.getBoundingClientRect().top) : null,
          attackerLineBottom: att ? Math.round(att.getBoundingClientRect().bottom) : null,
        };
      });
      console.log(`[15i PART C COLLAPSED ${preset} @ 375x812]`, JSON.stringify(collapsed));
      assert(collapsed.summaryText && /leaked, reused on \d+ apps?/.test(collapsed.summaryText), `${preset}: missing summaryText`);
      assert(collapsed.headlineBottom !== null && collapsed.headlineBottom <= 812, `${preset}: headlineBottom ${collapsed.headlineBottom} > 812`);
      assert(collapsed.blockTop !== null && collapsed.blockTop <= 700, `${preset}: blockTop ${collapsed.blockTop} > 700`);
      assert(collapsed.attackerLineBottom !== null && collapsed.attackerLineBottom <= 812, `${preset}: attackerLineBottom ${collapsed.attackerLineBottom} > 812`);

      if (preset === 'Quick demo') {
        await saveShot(page, 'step15i_quick_demo_password_leaked_collapsed_375x812.png');
      } else {
        await saveShot(page, 'step15i_teacher_password_leaked_collapsed_375x812.png');
      }

      // Expand via "Change"
      await page.evaluate(() => {
        const btn = document.querySelector('[data-leaked-summary-row="true"] button');
        btn?.click();
      });
      await sleep(250);
      const expanded = await page.evaluate(() => {
        const row = document.querySelector('[data-leaked-summary-row="true"]');
        const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
        const block = document.querySelector('[data-plain-result-block="true"]');
        const att = block?.querySelector('p');
        const doneBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Done' && b.offsetParent !== null);
        return {
          summaryRowGone: !row,
          hasDone: Boolean(doneBtn),
          headlineBottom: hl ? Math.round(hl.getBoundingClientRect().bottom) : null,
          blockTop: block ? Math.round(block.getBoundingClientRect().top) : null,
          attackerLineBottom: att ? Math.round(att.getBoundingClientRect().bottom) : null,
        };
      });
      console.log(`[15i PART C EXPANDED ${preset} @ 375x812]`, JSON.stringify(expanded));
      assert(expanded.summaryRowGone && expanded.hasDone, `${preset}: expected expanded panel with Done button`);
      if (preset === 'Quick demo') {
        await saveShot(page, 'step15i_quick_demo_password_leaked_expanded_375x812.png');
      }

      // Click Done -> collapses again
      await page.evaluate(() => {
        const doneBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Done' && b.offsetParent !== null);
        doneBtn?.click();
      });
      await sleep(200);
      const afterDone = await page.evaluate(() => Boolean(document.querySelector('[data-leaked-summary-row="true"]')));
      assert(afterDone, `${preset}: expected collapsed after Done`);

      // Expand again, then re-select password_leaked -> collapses again
      await page.evaluate(() => {
        document.querySelector('[data-leaked-summary-row="true"] button')?.click();
      });
      await sleep(200);
      await clickAttack(page, 'password_leaked');
      const afterReselect = await page.evaluate(() => Boolean(document.querySelector('[data-leaked-summary-row="true"]')));
      assert(afterReselect, `${preset}: expected collapsed after re-selecting password_leaked`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
