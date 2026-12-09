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

async function openPicker(page) {
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Choose apps')
    );
    if (btn) btn.click();
  });
  await delay(200);
}

async function selectPreset(page, presetText) {
  await openPicker(page);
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

async function clickPasswordLeaked(page) {
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="password_leaked"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(750);
}

async function expandLeakedPanelIfCollapsed(page) {
  const clicked = await page.evaluate(() => {
    const row = document.querySelector('[data-leaked-summary-row="true"]');
    const btn = row?.querySelector('button');
    if (btn && btn.offsetParent !== null) {
      btn.click();
      return true;
    }
    return false;
  });
  if (clicked) await delay(200);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // ITEM 6 + EVIDENCE 1: Quick demo vs Teacher at 375x812 (right after tapping, no manual scroll)
    for (const preset of ['Quick demo', 'Teacher']) {
      await page.setViewport({ width: 375, height: 812 });
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      await delay(250);
      if (preset === 'Teacher') await selectPreset(page, 'Teacher');
      await clickPasswordLeaked(page);
      await expandLeakedPanelIfCollapsed(page);

      if (preset === 'Teacher') {
        await saveViewportScreenshot(page, 'step15eb_teacher_password_leaked_375x812.png');
      }

      const pos = await page.evaluate(() => {
        const panel = Array.from(document.querySelectorAll('[data-ineligible-password-note="true"]'))
          .find((e) => e.offsetParent !== null)?.closest('.coach-card');
        const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(
          (e) => e.offsetParent !== null
        );
        const firstCard = Array.from(document.querySelectorAll('svg:has(.graph-node) .graph-node')).find(
          (e) => e.getBoundingClientRect().height > 0
        );
        return {
          scrollY: Math.round(window.scrollY),
          panelTop: panel ? Math.round(panel.getBoundingClientRect().top) : null,
          headlineTop: hl ? Math.round(hl.getBoundingClientRect().top) : null,
          firstGraphCardTop: firstCard ? Math.round(firstCard.getBoundingClientRect().top) : null,
        };
      });
      console.log(`[ITEM 6 ${preset} @ 375x812]`, JSON.stringify(pos));
    }

    // EVIDENCE 2: Select all + Leaked password at 1440x900
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await selectPreset(page, 'Select all');
    await clickPasswordLeaked(page);
    await saveViewportScreenshot(page, 'step15eb_select_all_password_leaked_1440x900.png');

    // ITEM 5: Edge cases at 375x812
    // 5a: No eligible app selected (WhatsApp only)
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await openPicker(page);
    await page.evaluate(() => {
      // Deselect all checked apps except WhatsApp
      const cards = Array.from(document.querySelectorAll('[role="checkbox"]'));
      for (const c of cards) {
        const checked = c.getAttribute('aria-checked') === 'true';
        const isWa = (c.textContent || '').includes('WhatsApp');
        if (checked && !isWa) c.click();
        if (!checked && isWa) c.click();
      }
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.innerText || '').toLowerCase().includes('proceed to simulation')
      );
      if (btn) btn.click();
    });
    await delay(300);
    await clickPasswordLeaked(page);
    const zeroEligible = await page.evaluate(() => {
      const msg = Array.from(document.querySelectorAll('[data-no-eligible-password="true"]')).find((e) => e.offsetParent !== null);
      const panel = msg?.closest('.coach-card');
      const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
      return {
        panelText: (panel?.innerText || '').replace(/\s+/g, ' ').trim(),
        headline: (hl?.innerText || '').replace(/\s+/g, ' ').trim(),
      };
    });
    console.log('[ITEM 5a NO ELIGIBLE]', JSON.stringify(zeroEligible));

    // 5b: Exactly one eligible app (WhatsApp + Instagram)
    await openPicker(page);
    await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[role="checkbox"]'));
      for (const c of cards) {
        const checked = c.getAttribute('aria-checked') === 'true';
        const isIg = (c.textContent || '').includes('Instagram');
        if (!checked && isIg) c.click();
      }
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.innerText || '').toLowerCase().includes('proceed to simulation')
      );
      if (btn) btn.click();
    });
    await delay(300);
    await clickPasswordLeaked(page);
    const oneEligible = await page.evaluate(() => {
      const msg = Array.from(document.querySelectorAll('[data-single-eligible-password="true"]')).find((e) => e.offsetParent !== null);
      const panel = msg?.closest('.coach-card');
      const sel = panel?.querySelector('select');
      const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
      return {
        leakedApp: sel?.value || null,
        panelText: (panel?.innerText || '').replace(/\s+/g, ' ').trim(),
        headline: (hl?.innerText || '').replace(/\s+/g, ' ').trim(),
      };
    });
    console.log('[ITEM 5b ONE ELIGIBLE]', JSON.stringify(oneEligible));

    // 5c: Leaked app chosen (Facebook on Quick demo) then deselected
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(250);
    await clickPasswordLeaked(page);
    await expandLeakedPanelIfCollapsed(page);
    const beforeDeselect = await page.evaluate(() => {
      const sel = Array.from(document.querySelectorAll('select')).find((s) => s.offsetParent !== null);
      const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
      return {
        leakedApp: sel?.value || null,
        headline: (hl?.innerText || '').replace(/\s+/g, ' ').trim(),
      };
    });
    await openPicker(page);
    await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[role="checkbox"]'));
      const fb = cards.find((c) => c.querySelector('h3, h4')?.textContent?.trim() === 'Facebook');
      if (fb && fb.getAttribute('aria-checked') === 'true') fb.click();
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.innerText || '').toLowerCase().includes('proceed to simulation')
      );
      if (btn) btn.click();
    });
    await delay(300);
    const afterDeselect = await page.evaluate(() => {
      const sel = Array.from(document.querySelectorAll('select')).find((s) => s.offsetParent !== null);
      const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
      return {
        leakedApp: sel?.value || null,
        options: Array.from(sel?.options || []).map((o) => o.value),
        headline: (hl?.innerText || '').replace(/\s+/g, ' ').trim(),
      };
    });
    console.log('[ITEM 5c DESELECT LEAKED]', JSON.stringify({ beforeDeselect, afterDeselect }));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
