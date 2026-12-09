import puppeteer from 'puppeteer-core';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // Part A: Item 4 password_leaked inspection on Teacher & Select all (school off/on)
    console.log('=== ITEM 4 password_leaked INSPECTION ===');
    for (const cfg of [
      { preset: 'Teacher', school: false, label: 'Teacher,personal_gmail' },
      { preset: 'Select all', school: false, label: 'Select_all,personal_gmail' },
      { preset: 'Select all', school: true, label: 'Select_all,school=phone' },
    ]) {
      await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
      await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
      await selectPreset(page, cfg.preset, cfg.school);
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.innerText || '').toLowerCase().includes('proceed to simulation')
        );
        if (btn) btn.click();
      });
      await delay(300);
      await page.evaluate(() => {
        const el = Array.from(document.querySelectorAll('[data-attack-button="password_leaked"]')).find((b) => b.offsetParent !== null);
        if (el) el.click();
      });
      await delay(650);

      const info = await page.evaluate(() => {
        const sel = document.querySelector('select');
        const leakedService = sel ? sel.value : null;
        const reusedChecks = Array.from(document.querySelectorAll('input[type="checkbox"]:checked'))
          .map((c) => c.closest('label')?.textContent?.trim())
          .filter(Boolean);
        const headline = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null)?.textContent?.replace(/\s+/g, ' ').trim();
        const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find((s) => s.getBoundingClientRect().height > 0);
        const cards = Array.from(svg.querySelectorAll('.graph-node'));
        const fallen = [];
        let stepLineCount = 0;
        let notExposedWithStepLine = [];
        let totalTexts = 0;
        for (const c of cards) {
          const aria = c.getAttribute('aria-label') || '';
          const texts = Array.from(c.querySelectorAll('text')).filter((t) => t.getBoundingClientRect().height > 0);
          totalTexts += texts.length;
          const hasStep = texts.some((t) => (t.textContent || '').includes('step') || (t.textContent || '').includes('Weak link'));
          if (hasStep) stepLineCount++;
          const isExposed = aria.includes('Exposed') || aria.includes('Attack source') || aria.includes('PIN is the last barrier');
          if (isExposed) fallen.push(aria.split(':')[0]);
          if (!isExposed && hasStep) notExposedWithStepLine.push(aria);
        }
        return { leakedService, reusedChecks, headline, fallen, stepLineCount, notExposedWithStepLine, nodeCount: cards.length, totalTexts };
      });
      console.log(`[PW_LEAKED ${cfg.label}]`, JSON.stringify(info));
    }

    // Part B: Item 3 BEFORE fix (W*40, M*40, क*40)
    console.log('=== ITEM 3 LONG NAMES BEFORE FIX ===');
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
    await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((b) => b.offsetParent !== null);
      if (el) el.click();
    });
    await delay(650);

    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      await delay(200);
      const res = await page.evaluate(() => {
        const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find((s) => s.getBoundingClientRect().height > 0);
        const cards = Array.from(svg.querySelectorAll('.graph-node'));
        const violations = [];
        for (const c of cards) {
          const cb = c.querySelector('rect').getBoundingClientRect();
          for (const t of c.querySelectorAll('text')) {
            const tr = t.getBoundingClientRect();
            if (tr.right > cb.right + 1 || tr.left < cb.left - 1) {
              violations.push({
                aria: c.getAttribute('aria-label'),
                text: (t.textContent || '').trim(),
                cardBox: { l: Math.round(cb.left), r: Math.round(cb.right), w: Math.round(cb.width) },
                textBox: { l: Math.round(tr.left), r: Math.round(tr.right), w: Math.round(tr.width) },
              });
            }
          }
        }
        return { nodeCount: cards.length, violationCount: violations.length, violations };
      });
      console.log(`[LONG NAMES BEFORE @ ${w}x${h}]`, JSON.stringify(res));
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
