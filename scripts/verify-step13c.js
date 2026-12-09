import puppeteer from 'puppeteer-core';
import crypto from 'crypto';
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

async function selectPreset(page, presetText, useSchool = false) {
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
  if (useSchool) {
    await page.evaluate(() => {
      const q = document.querySelector('[data-school-google-question="true"]');
      const b = q && Array.from(q.querySelectorAll('button')).find((x) => (x.innerText || '').includes('A school account'));
      if (b) b.click();
    });
    await delay(150);
  }
}

async function addCustomAppManual(page, name) {
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Add an app I use')
    );
    if (btn && !document.querySelector('input[placeholder*="Zerodha"]')) btn.click();
  });
  await delay(150);
  const input = await page.$('input[placeholder*="Zerodha"]');
  await input.click({ clickCount: 3 });
  await input.type(name);
  await delay(100);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'Draft app');
    if (btn) btn.click();
  });
  await delay(400);
  await page.evaluate(() => {
    const chk = Array.from(document.querySelectorAll('input[type="checkbox"]')).find((c) => {
      const lbl = c.closest('label')?.textContent || '';
      return lbl.includes('SMS') || lbl.includes('OTP') || lbl.includes('Phone');
    });
    if (chk && !chk.checked) chk.click();
  });
  await delay(100);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Confirm & add')
    );
    if (btn) btn.click();
  });
  await delay(250);
}

async function clickAttack(page, atk) {
  await page.evaluate((t) => {
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((b) => b.offsetParent !== null);
    if (el) el.click();
  }, atk);
  await delay(650);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // 1. Item 2: 12 Hindi / Marathi runs with 14px notice + Teacher layout re-measure
    console.log('=== ITEM 2 HINDI / MARATHI (12 runs, 14px notice) ===');
    const runs = [];
    for (const preset of ['Teacher', 'Select all']) {
      for (const [w, h] of [[375, 812], [360, 740]]) {
        for (const lang of [{ code: 'hi', label: 'हिंदी' }, { code: 'mr', label: 'मराठी' }]) {
          runs.push({ preset, w, h, lang, atk: 'sim_swap' });
        }
      }
    }
    for (const [w, h] of [[375, 812], [360, 740]]) {
      for (const lang of [{ code: 'hi', label: 'हिंदी' }, { code: 'mr', label: 'मराठी' }]) {
        runs.push({ preset: 'Teacher', w, h, lang, atk: 'email_hacked' });
      }
    }

    for (const run of runs) {
      await page.setViewport({ width: run.w, height: run.h, deviceScaleFactor: 1 });
      await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
      await selectPreset(page, run.preset, false);
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.innerText || '').toLowerCase().includes('proceed to simulation')
        );
        if (btn) btn.click();
      });
      await delay(300);
      await clickAttack(page, run.atk);
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find(
          (b) => b.offsetParent !== null && (b.textContent || '').includes('Explain in simple words')
        );
        if (btn) btn.click();
      });
      await delay(350);
      await page.evaluate((lbl) => {
        const b = Array.from(document.querySelectorAll('button')).find(
          (el) => el.offsetParent !== null && (el.textContent || '').includes(lbl)
        );
        if (b) b.click();
      }, run.lang.label);
      await delay(650);

      const m = await page.evaluate(() => {
        const p = Array.from(document.querySelectorAll('[data-explainer-text="true"]')).find((el) => el.offsetParent !== null);
        const notice = Array.from(document.querySelectorAll('[data-translation-unreviewed="true"]')).find((el) => el.offsetParent !== null);
        if (p) p.closest('.coach-card')?.scrollIntoView({ behavior: 'instant', block: 'center' });
        const box = (el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          const cs = window.getComputedStyle(el);
          return { h: Math.round(r.height), scrollH: el.scrollHeight, clientH: el.clientHeight, fontSize: cs.fontSize };
        };
        return {
          scrollW: document.documentElement.scrollWidth,
          viewportW: window.innerWidth,
          explainer: box(p),
          notice: box(notice),
        };
      });
      console.log(`[I18N-14px lang=${run.lang.code} preset="${run.preset}" viewport=${run.w}x${run.h} attack=${run.atk}] ${JSON.stringify(m)}`);
      if (run.preset === 'Teacher' && run.w === 375 && run.lang.code === 'hi' && run.atk === 'sim_swap') {
        await delay(150);
        await saveViewportScreenshot(page, 'step13c_hindi_notice_375x812.png');
      }
    }

    // Teacher desktop + mobile budgets after Item 2
    console.log('=== ITEM 2 LAYOUT RE-MEASURE ===');
    await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await selectPreset(page, 'Teacher', false);
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.innerText || '').toLowerCase().includes('proceed to simulation')
      );
      if (btn) btn.click();
    });
    await delay(300);
    for (const atk of ['email_hacked', 'sim_swap', 'phone_stolen']) {
      await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
      await clickAttack(page, atk);
      for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
        await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
        await page.evaluate(() => window.scrollTo(0, 0));
        await delay(200);
        const m = await page.evaluate(() => {
          const vis = (el) => el && el.offsetParent !== null;
          const box = (el) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { top: Math.round(r.top), bottom: Math.round(r.bottom), fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight };
          };
          return {
            headline: box(Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(vis)),
            firstBundle: box(Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(vis)),
          };
        });
        console.log(`[BUDGET attack=${atk} | Teacher @ ${w}x${h}] ${JSON.stringify(m)}`);
      }
    }
    for (const [w, h] of [[375, 812], [360, 740]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
      await selectPreset(page, 'Teacher', false);
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.innerText || '').toLowerCase().includes('proceed to simulation')
        );
        if (btn) btn.click();
      });
      await delay(250);
      const btns = await page.evaluate(() =>
        ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'].map((type) => {
          const b = Array.from(document.querySelectorAll(`[data-attack-button="${type}"]`)).find((el) => el.offsetParent !== null);
          const r = b.getBoundingClientRect();
          return { type, top: Math.round(r.top), bottom: Math.round(r.bottom), fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight };
        })
      );
      console.log(`[BUDGET MOBILE ROWS Teacher @ ${w}x${h}] ${JSON.stringify(btns)}`);
    }

    // 2. Item 3: LONG CUSTOM APP NAMES AFTER FIX
    console.log('=== ITEM 3 LONG NAMES AFTER FIX ===');
    const names = ['W'.repeat(40), 'M'.repeat(40), 'क'.repeat(40)];
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await selectPreset(page, 'Select all', false);
    for (const nm of names) {
      await addCustomAppManual(page, nm);
    }
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.innerText || '').toLowerCase().includes('proceed to simulation')
      );
      if (btn) btn.click();
    });
    await delay(300);
    await clickAttack(page, 'sim_swap');

    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      await delay(200);
      const res = await page.evaluate(() => {
        const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find((s) => s.getBoundingClientRect().height > 0);
        const cards = Array.from(svg.querySelectorAll('.graph-node'));
        const violations = [];
        const customBoxes = [];
        for (const c of cards) {
          const cb = c.querySelector('rect').getBoundingClientRect();
          const aria = c.getAttribute('aria-label') || '';
          const isCustom = aria.startsWith('WWWW') || aria.startsWith('MMMM') || aria.startsWith('कककक');
          const tBoxes = [];
          for (const t of c.querySelectorAll('text')) {
            const tr = t.getBoundingClientRect();
            tBoxes.push({ text: (t.textContent || '').trim(), l: Math.round(tr.left), r: Math.round(tr.right), w: Math.round(tr.width) });
            if (tr.right > cb.right + 1 || tr.left < cb.left - 1) {
              violations.push({ aria, text: (t.textContent || '').trim(), cardBox: { l: Math.round(cb.left), r: Math.round(cb.right) }, textBox: { l: Math.round(tr.left), r: Math.round(tr.right) } });
            }
          }
          if (isCustom) {
            customBoxes.push({ aria, cardBox: { l: Math.round(cb.left), r: Math.round(cb.right), w: Math.round(cb.width) }, textBoxes: tBoxes });
          }
        }
        return { nodeCount: cards.length, violationCount: violations.length, violations, customBoxes };
      });
      console.log(`[LONG NAMES AFTER @ ${w}x${h}]`, JSON.stringify(res));
      if (res.violationCount > 0) throw new Error(`Text clipping violations remain: ${JSON.stringify(res.violations)}`);
      if (w === 1440) {
        await page.evaluate(() => {
          const card = Array.from(document.querySelectorAll('svg:has(.graph-node) .graph-node')).find((c) =>
            (c.getAttribute('aria-label') || '').startsWith('WWWW')
          );
          if (card) card.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
        });
        await delay(200);
        await saveViewportScreenshot(page, 'step13c_longest_custom_name_1440x900.png');
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
