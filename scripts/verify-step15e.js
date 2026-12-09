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

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    for (const preset of ['Quick demo', 'Teacher']) {
      for (const vp of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
        await page.setViewport(vp);
        await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
        await delay(250);
        if (preset === 'Teacher') await selectPreset(page, 'Teacher');

        await page.evaluate(() => {
          const el = Array.from(document.querySelectorAll('[data-attack-button="password_leaked"]')).find((b) => b.offsetParent !== null);
          if (el) el.click();
        });
        await delay(750);

        if (preset === 'Quick demo') {
          if (vp.width === 375) {
            await page.evaluate(() => {
              const el = Array.from(document.querySelectorAll('[data-ineligible-password-note="true"]')).find((b) => b.offsetParent !== null);
              if (el) el.scrollIntoView({ block: 'center' });
            });
            await delay(200);
            await saveViewportScreenshot(page, 'step15e_quick_demo_password_leaked_375x812.png');
          } else {
            await saveViewportScreenshot(page, 'step15e_quick_demo_password_leaked_1440x900.png');
          }
        }

        const check = await page.evaluate(() => {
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
              if (a.l < b.r - 2 && a.r > b.l + 2 && a.t < b.b - 2 && a.b > b.t + 2) overlaps.push([a.id, b.id]);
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

          const note = Array.from(document.querySelectorAll('[data-ineligible-password-note="true"]')).find((e) => e.offsetParent !== null);
          const nr = note?.getBoundingClientRect();
          const noteStyle = note ? window.getComputedStyle(note) : null;

          return {
            pageScrollW: document.documentElement.scrollWidth,
            viewportW: window.innerWidth,
            nodeCount: cards.length,
            textElementsChecked,
            overlaps,
            clipped,
            textViolations: textViolations.length,
            noteBox: nr ? { left: Math.round(nr.left), top: Math.round(nr.top), width: Math.round(nr.width), height: Math.round(nr.height) } : null,
            noteFontSize: noteStyle ? noteStyle.fontSize : null,
          };
        });
        console.log(`[ITEM 6 LAYOUT ${preset} @ ${vp.width}x${vp.height}]`, JSON.stringify(check));
        if (check.pageScrollW !== check.viewportW) throw new Error(`Horizontal overflow: ${JSON.stringify(check)}`);
        if (check.textViolations > 0) throw new Error(`Text violations: ${JSON.stringify(check)}`);
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
