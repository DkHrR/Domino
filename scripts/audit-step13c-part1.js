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
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.innerText || '').toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(300);
}

async function clickAttack(page, atk) {
  await page.evaluate((t) => {
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((b) => b.offsetParent !== null);
    if (el) el.click();
  }, atk);
  await delay(650);
}

async function scanFonts(page, stateLabel) {
  const res = await page.evaluate(() => {
    const violations = [];
    // HTML elements with direct text
    for (const el of document.querySelectorAll('body *:not(svg):not(svg *)')) {
      if (el.offsetParent === null) continue;
      const directText = Array.from(el.childNodes)
        .filter((n) => n.nodeType === 3 && n.textContent?.trim())
        .map((n) => n.textContent?.trim())
        .join(' ');
      if (!directText) continue;
      if (
        el.closest('[data-verification-badge="true"]') ||
        /^-?\d+\s+accounts?$/.test(directText) ||
        directText === 'High priority'
      ) {
        continue;
      }
      const cs = window.getComputedStyle(el);
      const fs = parseFloat(cs.fontSize);
      if (fs < 14) {
        const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
        violations.push({
          selector: `${el.tagName.toLowerCase()}${cls}`,
          text: directText.slice(0, 40),
          fontSize: `${fs}px`,
        });
      }
    }
    // SVG text elements
    const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find((s) => s.getBoundingClientRect().height > 0);
    if (svg) {
      for (const t of svg.querySelectorAll('text')) {
        const tr = t.getBoundingClientRect();
        if (tr.width === 0 && tr.height === 0) continue;
        const txt = (t.textContent || '').trim();
        if (!txt) continue;
        const fs = parseFloat(window.getComputedStyle(t).fontSize);
        if (fs < 14) {
          violations.push({
            selector: t.closest('.graph-node') ? 'svg .graph-node text' : 'svg text',
            text: txt.slice(0, 40),
            fontSize: `${fs}px`,
            svgBoxHeight: Math.round(tr.height * 10) / 10,
          });
        }
      }
    }

    // Card sub-line font sizes & free space below last line
    const cardSubLines = [];
    if (svg) {
      for (const label of ['PIN is the last barrier', 'step from the weak link', 'Exposed', 'Not reached']) {
        const match = Array.from(svg.querySelectorAll('.graph-node text')).find((t) => (t.textContent || '').includes(label));
        if (match) {
          const card = match.closest('.graph-node');
          const rect = card.querySelector('rect')?.getBoundingClientRect();
          const allTexts = Array.from(card.querySelectorAll('text')).filter((x) => x.getBoundingClientRect().height > 0);
          const lastBottom = Math.max(...allTexts.map((x) => x.getBoundingClientRect().bottom));
          cardSubLines.push({
            sample: (match.textContent || '').trim(),
            fontSize: window.getComputedStyle(match).fontSize,
            freeSpaceBelowLastLinePx: rect ? Math.round((rect.bottom - lastBottom) * 10) / 10 : null,
          });
        }
      }
    }

    return { count: violations.length, violations, cardSubLines };
  });
  console.log(`[FONT AUDIT: ${stateLabel}] count=${res.count}`);
  console.log('  violations:', JSON.stringify(res.violations));
  if (res.cardSubLines.length > 0) {
    console.log('  cardSubLines:', JSON.stringify(res.cardSubLines));
  }
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // 1-4: Teacher + sim_swap and email_hacked at 1440x900 and 375x812
    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
      await selectPreset(page, 'Teacher', false);
      for (const atk of ['sim_swap', 'email_hacked']) {
        await clickAttack(page, atk);
        await scanFonts(page, `Teacher + ${atk} @ ${w}x${h}`);
      }
    }

    // 5: Emergency card open
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await selectPreset(page, 'Teacher', false);
    await clickAttack(page, 'sim_swap');
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('Emergency card'));
      if (b) b.click();
    });
    await delay(300);
    await scanFonts(page, 'Emergency card open @ 1440x900');
    await page.keyboard.press('Escape');
    await delay(200);

    // 6: All individual settings expanded
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => x.offsetParent !== null && (x.textContent || '').includes('All individual settings'));
      if (b) b.click();
    });
    await delay(250);
    await scanFonts(page, 'All individual settings expanded @ 1440x900');

    // 7: AI panel open
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('AI: Off'));
      if (b) b.click();
    });
    await delay(2000);
    await scanFonts(page, 'AI panel open @ 1440x900');

    // 8: Hindi explainer open
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => x.offsetParent !== null && (x.textContent || '').includes('Explain in simple words'));
      if (b) b.click();
    });
    await delay(300);
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => x.offsetParent !== null && (x.textContent || '').includes('हिंदी'));
      if (b) b.click();
    });
    await delay(500);
    await scanFonts(page, 'Hindi explainer open @ 1440x900');

    // 9: About these numbers popover open
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('[data-about-numbers-btn="true"]')).find((x) => x.offsetParent !== null);
      if (b) b.click();
    });
    await delay(250);
    await scanFonts(page, 'About these numbers popover open @ 1440x900');
    await page.keyboard.press('Escape');
    await delay(200);

    // 10: Badge popover open
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('[data-verification-badge="true"] button, button[data-verification-badge="true"]')).find((x) => x.offsetParent !== null)
        || Array.from(document.querySelectorAll('button')).find((x) => x.offsetParent !== null && (x.textContent || '').includes('Partly checked'));
      if (b) b.click();
    });
    await delay(250);
    await scanFonts(page, 'Badge popover open @ 1440x900');
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
