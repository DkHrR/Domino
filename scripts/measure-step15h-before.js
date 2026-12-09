import puppeteer from 'puppeteer-core';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // 0b: Neutral state @ 375x812
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(300);
    const neutral = await page.evaluate(() => {
      const types = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'];
      const btns = types.map((t) => {
        const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((b) => b.offsetParent !== null);
        const r = el.getBoundingClientRect();
        return { type: t, top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
      });
      return { btns, docHeight: document.documentElement.scrollHeight };
    });
    console.log('[STEP 0b NEUTRAL @ 375x812]', JSON.stringify(neutral));

    // 0a: Quick demo + sim_swap @ 375x812
    await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((b) => b.offsetParent !== null);
      if (el) el.click();
    });
    await delay(750);

    const active0a = await page.evaluate(() => {
      const sy = window.scrollY;
      const box = (el, name) => {
        if (!el) return { name, found: false };
        const r = el.getBoundingClientRect();
        return {
          name,
          top: Math.round(r.top + sy),
          bottom: Math.round(r.bottom + sy),
          height: Math.round(r.height),
        };
      };

      const chSection = document.querySelector('section[aria-label="Cascade Blast Radius Status"]');
      const chCard = chSection?.querySelector('.coach-card');
      const hl = chCard?.querySelector('[data-cascade-headline="true"]');
      const badge = chCard?.querySelector('[data-cascade-headline="true"] + div span, [data-cascade-headline="true"] ~ div');
      const aboutBtn = chCard?.querySelector('[data-about-numbers-btn="true"]');
      const chips = Array.from(chCard?.querySelectorAll('span') || []).filter((s) =>
        /^(Exposed|PIN is the last barrier|Not reached)\s+\d+$/.test((s.textContent || '').replace(/\s+/g, ' ').trim())
      );
      const doors = chCard?.querySelector('[data-doors-meter="true"]');
      const explainBtn = Array.from(chCard?.querySelectorAll('button') || []).find((b) =>
        (b.textContent || '').includes('Explain in simple words')
      );
      const shareBtn = Array.from(chCard?.querySelectorAll('button') || []).find((b) =>
        (b.textContent || '').includes('Save share image')
      );
      const sticky = document.querySelector('[data-mobile-sticky-bar="true"]');

      const block = document.querySelector('[data-plain-result-block="true"]');
      const blockChildren = Array.from(block?.children || []).map((c) => {
        const txt = (c.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
        return box(c, `${c.tagName}: ${txt}`);
      });

      return {
        sticky: box(sticky, 'stickyBar'),
        cascadeHeaderCard: box(chCard, 'CascadeHeader.coach-card'),
        cascadeChildren: [
          box(hl, 'headline'),
          box(badge, 'rightBadgesContainer'),
          box(aboutBtn, 'About these numbers'),
          ...chips.map((c) => box(c, `chip: ${(c.textContent || '').replace(/\s+/g, ' ').trim()}`)),
          box(doors, 'doorsMeter'),
          box(explainBtn, 'Explain in simple words'),
          box(shareBtn, 'Save share image'),
        ],
        plainResultBlock: box(block, 'PlainResultBlock'),
        plainResultChildren: blockChildren,
      };
    });
    console.log('[STEP 0a @ 375x812]', JSON.stringify(active0a));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
