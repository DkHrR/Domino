import puppeteer from 'puppeteer-core';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function dumpVisibleText(page, label, vpHeight) {
  const res = await page.evaluate((vh) => {
    const blocks = [];
    const seen = new Set();

    // 1. HTML leaf/text-bearing elements (excluding SVG internals and hidden elements)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text) return NodeFilter.FILTER_REJECT;
        const el = node.parentElement;
        if (!el) return NodeFilter.FILTER_REJECT;
        if (el.closest('svg')) return NodeFilter.FILTER_REJECT;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
          return NodeFilter.FILTER_REJECT;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let n;
    while ((n = walker.nextNode())) {
      const el = n.parentElement;
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      const text = (n.textContent || '').replace(/\s+/g, ' ').trim();
      const key = `${Math.round(rect.top)}|${Math.round(rect.left)}|${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      blocks.push({
        top: Math.round(rect.top),
        left: Math.round(rect.left),
        fontSize: style.fontSize,
        aboveFold: rect.top < vh,
        text: text.slice(0, 120),
      });
    }

    // 2. Graph's three column labels (SVG <text> outside .graph-node)
    const colLabels = [
      'What your accounts depend on',
      'Reset with your phone or email',
      'Reset through another app',
    ];
    for (const svg of document.querySelectorAll('svg:has(.graph-node)')) {
      if (svg.getBoundingClientRect().height === 0) continue;
      for (const t of svg.querySelectorAll('text')) {
        if (t.closest('.graph-node')) continue;
        const txt = (t.textContent || '').replace(/\s+/g, ' ').trim();
        if (!colLabels.includes(txt)) continue;
        const r = t.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const style = window.getComputedStyle(t);
        blocks.push({
          top: Math.round(r.top),
          left: Math.round(r.left),
          fontSize: style.fontSize,
          aboveFold: r.top < vh,
          text: txt.slice(0, 120),
        });
      }
    }

    blocks.sort((a, b) => (a.top !== b.top ? a.top - b.top : a.left - b.left));
    return blocks;
  }, vpHeight);

  console.log(`\n=== ${label} ===`);
  for (const b of res) {
    console.log(`${b.top} | ${b.fontSize} | ${b.aboveFold ? 'ABOVE_FOLD' : 'BELOW_FOLD'} | ${b.text}`);
  }
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    for (const vp of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
      await page.setViewport(vp);
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      await delay(400);
      await dumpVisibleText(page, `MOMENT 1: Fresh open @ ${vp.width}x${vp.height}`, vp.height);

      // Click Choose apps -> Teacher preset
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('Choose apps')
        );
        if (btn) btn.click();
      });
      await delay(250);
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.innerText || '').toLowerCase().includes('teacher')
        );
        if (btn) btn.click();
      });
      await delay(250);
      await dumpVisibleText(page, `MOMENT 2: After Teacher preset @ ${vp.width}x${vp.height}`, vp.height);

      // Click Proceed to simulation
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.innerText || '').toLowerCase().includes('proceed to simulation')
        );
        if (btn) btn.click();
      });
      await delay(350);
      await dumpVisibleText(page, `MOMENT 3: After Proceed to simulation @ ${vp.width}x${vp.height}`, vp.height);

      // Click Sim swap fraud and wait for animation
      await page.evaluate(() => {
        const el = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((b) => b.offsetParent !== null);
        if (el) el.click();
      });
      await delay(1200);

      const cardWidthInfo = await page.evaluate(() => {
        const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find((s) => s.getBoundingClientRect().height > 0);
        const rect = svg?.querySelector('.graph-node rect');
        return rect ? { attrWidth: rect.getAttribute('width'), renderedWidth: Math.round(rect.getBoundingClientRect().width) } : null;
      });
      console.log(`\n[CARD WIDTH @ ${vp.width}x${vp.height}] ${JSON.stringify(cardWidthInfo)}`);
      await dumpVisibleText(page, `MOMENT 4: After Sim swap fraud @ ${vp.width}x${vp.height}`, vp.height);

      // Click Emergency card
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('Emergency card')
        );
        if (btn) btn.click();
      });
      await delay(300);
      await dumpVisibleText(page, `MOMENT 5: Emergency card @ ${vp.width}x${vp.height}`, vp.height);
    }

    // ITEM 2: Full English built-in explainer for each of 4 attacks (Teacher preset, 1440x900)
    await page.setViewport({ width: 1440, height: 900 });
    for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      await delay(300);
      await page.evaluate((t) => {
        const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((b) => b.offsetParent !== null);
        if (el) el.click();
      }, atk);
      await delay(700);

      const beforeClick = await page.evaluate(() => {
        const el = document.querySelector('[data-explainer-text="true"]');
        return el ? { visible: true, top: Math.round(el.getBoundingClientRect().top) } : { visible: false };
      });

      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('Explain in simple words')
        );
        if (btn) btn.click();
      });
      await delay(500);

      const afterClick = await page.evaluate(() => {
        const el = document.querySelector('[data-explainer-text="true"]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          top: Math.round(r.top),
          left: Math.round(r.left),
          text: (el.textContent || '').trim(),
        };
      });
      console.log(`\n=== EXPLAINER ${atk} ===`);
      console.log(`Visible without extra click: ${JSON.stringify(beforeClick)}`);
      console.log(`After click @ 1440x900: top=${afterClick?.top}, left=${afterClick?.left}`);
      console.log(`Text: ${afterClick?.text}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
