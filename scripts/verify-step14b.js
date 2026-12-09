import puppeteer from 'puppeteer-core';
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
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((b) => b.offsetParent !== null);
    if (el) el.click();
  }, atk);
  await delay(650);
}

async function checkGraphNeutral(page, expectedNodes) {
  const res = await page.evaluate(() => {
    const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find((s) => s.getBoundingClientRect().height > 0);
    const svgBox = svg.getBoundingClientRect();
    const cards = Array.from(svg.querySelectorAll('.graph-node'));
    const overlaps = [];
    const clipped = [];
    const textViolations = [];
    let textElementsChecked = 0;

    const boxes = cards.map((c) => {
      const r = c.getBoundingClientRect();
      return { id: c.getAttribute('aria-label') || '', l: r.left, t: r.top, r: r.right, b: r.bottom };
    });

    for (let i = 0; i < cards.length; i++) {
      const a = boxes[i];
      if (a.l < svgBox.left - 1 || a.r > svgBox.right + 1 || a.t < svgBox.top - 1 || a.b > svgBox.bottom + 1) {
        clipped.push(a.id);
      }
      for (let j = i + 1; j < cards.length; j++) {
        const b = boxes[j];
        if (a.l < b.r - 2 && a.r > b.l + 2 && a.t < b.b - 2 && a.b > b.t + 2) {
          overlaps.push([a.id, b.id]);
        }
      }
      const cb = cards[i].querySelector('rect').getBoundingClientRect();
      for (const t of cards[i].querySelectorAll('text')) {
        const tr = t.getBoundingClientRect();
        if (tr.width === 0 && tr.height === 0) continue;
        textElementsChecked++;
        if (tr.left < cb.left - 1 || tr.right > cb.right + 1 || tr.top < cb.top - 1 || tr.bottom > cb.bottom + 1) {
          textViolations.push({ nodeId: boxes[i].id, text: (t.textContent || '').trim() });
        }
      }
    }

    return {
      nodeCount: cards.length,
      textElementsChecked,
      overlaps,
      clipped,
      textViolations: textViolations.length,
      pageScrollW: document.documentElement.scrollWidth,
      viewportW: window.innerWidth,
    };
  });
  if (res.nodeCount !== expectedNodes) throw new Error(`Expected ${expectedNodes} nodes, got ${res.nodeCount}`);
  if (res.textViolations > 0) throw new Error(`Text violations: ${JSON.stringify(res)}`);
  return res;
}

async function measureColumnLabels(page) {
  return page.evaluate(() => {
    const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find((s) => s.getBoundingClientRect().height > 0);
    const labelTexts = [
      'What your accounts depend on',
      'Reset with your phone or email',
      'Reset through another app',
    ];
    const allTexts = Array.from(svg.querySelectorAll('text'));
    const labels = labelTexts.map((txt) => {
      const el = allTexts.find((t) => (t.textContent || '').trim() === txt);
      if (!el) return { label: txt, found: false };
      const x = parseFloat(el.getAttribute('x') || '0');
      const len = el.getComputedTextLength();
      return { label: txt, x, computedTextLength: Math.round(len * 100) / 100 };
    });
    const svgWidthAttr = svg.getAttribute('viewBox') || '';
    const svgRect = svg.getBoundingClientRect();
    return {
      viewBox: svgWidthAttr,
      renderedSvgWidth: Math.round(svgRect.width),
      labels,
    };
  });
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // 1. Neutral Teacher @ 1440x900
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(400);
    await saveViewportScreenshot(page, 'step14b_neutral_1440x900.png');

    const teacherCol1440 = await measureColumnLabels(page);
    console.log('[ITEM 1 COL LABELS Teacher @ 1440x900]', JSON.stringify(teacherCol1440));
    const neutralTeacher1440 = await checkGraphNeutral(page, 11);
    console.log('[ITEM 2 NEUTRAL Teacher @ 1440x900]', JSON.stringify(neutralTeacher1440));

    // Teacher + sim_swap @ 1440x900 evidence PNG
    await clickAttack(page, 'sim_swap');
    await saveViewportScreenshot(page, 'step14b_teacher_sim_swap_1440x900.png');

    // Reload for clean Neutral Teacher @ 375x812
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(400);
    await saveViewportScreenshot(page, 'step14b_neutral_375x812.png');

    const teacherCol375 = await measureColumnLabels(page);
    console.log('[ITEM 1 COL LABELS Teacher @ 375x812]', JSON.stringify(teacherCol375));
    const neutralTeacher375 = await checkGraphNeutral(page, 11);
    console.log('[ITEM 2 NEUTRAL Teacher @ 375x812]', JSON.stringify(neutralTeacher375));

    const summaryBox375 = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('[data-neutral-summary-line="true"]')).find((e) => e.getBoundingClientRect().height > 0);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { text: el.textContent, left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
    });
    console.log('[ITEM 2 SUMMARY LINE @ 375x812]', JSON.stringify(summaryBox375));

    // Neutral summary line @ 360x740
    await page.setViewport({ width: 360, height: 740 });
    await delay(250);
    const summaryBox360 = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('[data-neutral-summary-line="true"]')).find((e) => e.getBoundingClientRect().height > 0);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { text: el.textContent, left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
    });
    console.log('[ITEM 2 SUMMARY LINE @ 360x740]', JSON.stringify(summaryBox360));

    // 2. Neutral Select all @ 1440x900 and 375x812
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(300);
    await selectPreset(page, 'Select all');
    const neutralSelectAll1440 = await checkGraphNeutral(page, 32);
    console.log('[ITEM 2 NEUTRAL Select_all @ 1440x900]', JSON.stringify(neutralSelectAll1440));

    // Longest app name card + "Not tested yet" text box in Select all neutral
    const longestCardBoxes = await page.evaluate(() => {
      const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find((s) => s.getBoundingClientRect().height > 0);
      const cards = Array.from(svg.querySelectorAll('.graph-node'));
      let best = null;
      for (const c of cards) {
        const aria = c.getAttribute('aria-label') || '';
        const name = aria.split(':')[0] || '';
        if (!best || name.length > best.name.length) {
          best = { name, card: c };
        }
      }
      const cardRect = best.card.querySelector('rect').getBoundingClientRect();
      const texts = Array.from(best.card.querySelectorAll('text')).map((t) => {
        const r = t.getBoundingClientRect();
        return {
          text: (t.textContent || '').trim(),
          left: Math.round(r.left),
          top: Math.round(r.top),
          right: Math.round(r.right),
          bottom: Math.round(r.bottom),
          width: Math.round(r.width),
          height: Math.round(r.height),
        };
      });
      return {
        longestName: best.name,
        cardBox: {
          left: Math.round(cardRect.left),
          top: Math.round(cardRect.top),
          right: Math.round(cardRect.right),
          bottom: Math.round(cardRect.bottom),
          width: Math.round(cardRect.width),
          height: Math.round(cardRect.height),
        },
        texts,
      };
    });
    console.log('[ITEM 2 LONGEST CARD NEUTRAL]', JSON.stringify(longestCardBoxes));

    await page.setViewport({ width: 375, height: 812 });
    await delay(300);
    const neutralSelectAll375 = await checkGraphNeutral(page, 32);
    console.log('[ITEM 2 NEUTRAL Select_all @ 375x812]', JSON.stringify(neutralSelectAll375));

    // 3. AI BANNER AND PRIVACY at 375x812 and 360x740
    for (const vp of [{ width: 375, height: 812 }, { width: 360, height: 740 }]) {
      await page.setViewport(vp);
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      await delay(300);
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes('AI: Off'));
        if (btn) btn.click();
      });
      await delay(800);

      const collapsed = await page.evaluate(() => {
        const panel = document.querySelector('[data-ai-panel="true"]');
        const details = panel?.querySelector('[data-ai-details="true"]');
        const summary = details?.querySelector('summary');
        const r = panel?.getBoundingClientRect();
        const footer = document.querySelector('footer');
        const fr = footer?.getBoundingClientRect();
        return {
          bannerHeight: r ? Math.round(r.height) : null,
          summaryText: summary ? summary.textContent.trim() : null,
          detailsOpen: details ? details.open : null,
          footerText: footer ? footer.textContent.trim() : null,
          footerBox: fr ? { top: Math.round(fr.top), height: Math.round(fr.height), width: Math.round(fr.width) } : null,
        };
      });

      await page.evaluate(() => {
        const sum = document.querySelector('[data-ai-details="true"] summary');
        if (sum) sum.click();
      });
      await delay(150);

      const expanded = await page.evaluate(() => {
        const panel = document.querySelector('[data-ai-panel="true"]');
        const details = panel?.querySelector('[data-ai-details="true"]');
        const r = panel?.getBoundingClientRect();
        return {
          bannerHeight: r ? Math.round(r.height) : null,
          detailsOpen: details ? details.open : null,
        };
      });

      // Dismiss banner and check privacy visibility
      await page.evaluate(() => {
        const btn = document.querySelector('[aria-label="Dismiss AI notice"]');
        if (btn) btn.click();
      });
      await delay(150);

      const dismissed = await page.evaluate(() => {
        const panel = document.querySelector('[data-ai-panel="true"]');
        const footer = document.querySelector('footer');
        const fr = footer?.getBoundingClientRect();
        return {
          bannerPresent: Boolean(panel),
          footerHasPrivacy: (footer?.textContent || '').includes('AI mode is on:'),
          footerBox: fr ? { top: Math.round(fr.top), height: Math.round(fr.height), width: Math.round(fr.width) } : null,
        };
      });

      console.log(`[ITEM 3 AI BANNER @ ${vp.width}x${vp.height}]`, JSON.stringify({ collapsed, expanded, dismissed }));
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
