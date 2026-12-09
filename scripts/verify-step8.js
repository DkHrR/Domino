import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const LOCAL_DIR = path.resolve('screenshots');
if (!fs.existsSync(LOCAL_DIR)) fs.mkdirSync(LOCAL_DIR, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const externalRequests = [];
  const page = await browser.newPage();
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(BASE_URL) && !url.startsWith('data:') && !url.startsWith('blob:')) {
      externalRequests.push(url);
    }
  });

  await page.evaluateOnNewDocument(() => {
    window.__shareCardTexts = [];
    window.__shareCardDataUrl = null;
    const origFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text) {
      if (typeof text === 'string' && text.trim()) {
        window.__shareCardTexts.push(text);
      }
      return origFillText.apply(this, arguments);
    };
    const origToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, type, quality) {
      try {
        window.__shareCardDataUrl = this.toDataURL('image/png');
      } catch (_) {}
      return origToBlob.apply(this, arguments);
    };
  });

  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(400);

  // 1. Choose apps -> inspect VerificationBadge in AppPicker & popover keyboard Esc
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('Choose apps'));
    if (btn) btn.click();
  });
  await delay(250);

  // Open PhonePe badge via focus + Enter
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.innerText.includes('Partly checked') && b.closest('[role="checkbox"]')?.innerText.includes('PhonePe')
    );
    if (btn) btn.focus();
  });
  await page.keyboard.press('Enter');
  await delay(200);
  const popoverInfo = await page.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"]');
    return dlg
      ? {
          open: true,
          hasLinks: dlg.querySelectorAll('a').length,
          text: dlg.innerText.replace(/\s+/g, ' ').trim(),
        }
      : { open: false };
  });
  await page.keyboard.press('Escape');
  await delay(150);
  const closedOnEsc = await page.evaluate(() => !document.querySelector('[role="dialog"]'));
  console.log('[BADGE POPOVER CHECK]', JSON.stringify({ ...popoverInfo, closedOnEsc }));

  // 2. Teacher preset + phone_stolen share card
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.trim().toLowerCase() === 'teacher');
    if (btn) btn.click();
  });
  await delay(150);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.toLowerCase().includes('proceed to simulation'));
    if (btn) btn.click();
  });
  await delay(300);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('[data-attack-button="phone_stolen"]')).find((b) => b.offsetParent !== null);
    if (btn) btn.click();
  });
  await delay(1000);
  await page.evaluate(() => {
    window.__shareCardTexts = [];
    window.__shareCardDataUrl = null;
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.offsetParent !== null && b.innerText.includes('Save share image'));
    if (btn) btn.click();
  });
  await delay(400);
  const shareResult = await page.evaluate(() => ({
    texts: window.__shareCardTexts,
    dataUrl: window.__shareCardDataUrl,
  }));
  if (shareResult.dataUrl) {
    const pngPath = path.join(LOCAL_DIR, 'step8_share_card.png');
    fs.writeFileSync(pngPath, Buffer.from(shareResult.dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64'));
    console.log('[SAVED STEP8 SHARE CARD]', pngPath);
  }
  console.log('[STEP8 SHARE CARD TEXTS]', JSON.stringify(shareResult.texts));

  // 3. Select all + sim_swap geometry check (PIN is the last barrier + School portal (varies by school))
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('Choose apps'));
    if (btn) btn.click();
  });
  await delay(200);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.toLowerCase().includes('select all'));
    if (btn) btn.click();
  });
  await delay(150);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.toLowerCase().includes('proceed to simulation'));
    if (btn) btn.click();
  });
  await delay(300);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((b) => b.offsetParent !== null);
    if (btn) btn.click();
  });
  await delay(1200);

  const geom = await page.evaluate(() => {
    const svg = Array.from(document.querySelectorAll('svg')).find((s) => s.querySelector('.graph-node') && s.getBoundingClientRect().width > 0);
    if (!svg) return null;
    const nodes = Array.from(svg.querySelectorAll('.graph-node'));
    const rects = nodes.map((g) => {
      const rectEl = g.querySelector('rect');
      const titleEl = g.querySelector('text');
      const box = rectEl.getBoundingClientRect();
      return {
        x: box.left,
        y: box.top,
        w: box.width,
        h: box.height,
        titleText: titleEl ? titleEl.textContent : '',
      };
    });
    const overlaps = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        if (a.x + 1 < b.x + b.w && a.x + a.w - 1 > b.x && a.y + 1 < b.y + b.h && a.y + a.h - 1 > b.y) {
          overlaps.push(`${a.titleText} vs ${b.titleText}`);
        }
      }
    }
    const clipped = rects.filter((r) => r.titleText.includes('…')).map((r) => r.titleText);
    return { nodeCount: rects.length, overlaps, clipped };
  });
  console.log('[SELECT ALL SIM_SWAP GEOMETRY]', JSON.stringify(geom));
  console.log('[EXTERNAL REQUESTS]', JSON.stringify(externalRequests));

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
