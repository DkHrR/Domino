import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
const LOCAL_DIR = path.resolve('screenshots');
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const MODE = process.argv[2] || 'online'; // 'offline_hindi' | 'online'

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

async function selectPreset(page, presetText, useSchoolAccount = false) {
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
  if (useSchoolAccount) {
    await page.evaluate(() => {
      const q = document.querySelector('[data-school-google-question="true"]');
      const schoolBtn = q
        ? Array.from(q.querySelectorAll('button')).find((b) => (b.innerText || '').includes('A school account'))
        : null;
      if (schoolBtn) schoolBtn.click();
    });
    await delay(150);
    await page.evaluate(() => {
      const q = document.querySelector('[data-school-google-question="true"]');
      const phoneBtn = q
        ? Array.from(q.querySelectorAll('button')).find((b) => (b.innerText || '').includes('My phone'))
        : null;
      if (phoneBtn) phoneBtn.click();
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

async function clickAttack(page, attackType) {
  await page.evaluate((atk) => {
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${atk}"]`)).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  }, attackType);
  await delay(650);
}

async function runOfflineHindiAudit(page) {
  const urls = [];
  const onReq = (req) => {
    const u = req.url();
    urls.push(u);
    if (!u.startsWith('http://localhost:') && !u.startsWith('http://127.0.0.1:') && !u.startsWith('data:') && !u.startsWith('blob:')) {
      throw new Error(`Non-localhost request detected in offline mode: ${u}`);
    }
  };
  page.on('request', onReq);

  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await selectPreset(page, 'Teacher', false);
  await clickAttack(page, 'sim_swap');

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && (b.textContent || '').includes('Explain in simple words')
    );
    if (btn) btn.click();
  });
  await delay(400);
  await page.evaluate(() => {
    const hiBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && (b.textContent || '').includes('हिंदी')
    );
    if (hiBtn) hiBtn.click();
  });
  await delay(800);

  for (const atk of ['phone_stolen', 'email_hacked', 'password_leaked']) {
    await clickAttack(page, atk);
  }

  page.off('request', onReq);
  console.log('=== ITEM 7 OFFLINE HINDI AUDIT URLS ===');
  for (const u of urls) {
    console.log(u);
  }
}

async function runOnlineChecks(page) {
  // 1. Select all regression: 1440x900 & 375x812, all 4 attacks, school off (32) and on (33)
  const GRAPH_SELECTOR = 'svg:has(.graph-node)';
  console.log('=== ITEM 1 SELECT ALL REGRESSION (selector:', GRAPH_SELECTOR, '+ .graph-node) ===');
  for (const useSchool of [false, true]) {
    const expectedNodes = useSchool ? 33 : 32;
    const profileLabel = useSchool ? 'Select_all,school=phone,wa=default' : 'Select_all,personal_gmail,wa=default';
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await selectPreset(page, 'Select all', useSchool);

    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
        await clickAttack(page, atk);
        const reg = await page.evaluate((sel) => {
          const svg = Array.from(document.querySelectorAll(sel)).find((s) => s.getBoundingClientRect().height > 0);
          const svgBox = svg ? svg.getBoundingClientRect() : null;
          const cards = svg ? Array.from(svg.querySelectorAll('.graph-node')) : [];
          const boxes = cards.map((c) => {
            const r = c.getBoundingClientRect();
            return { id: c.getAttribute('aria-label') || '', left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          });
          const overlaps = [];
          const clipped = [];
          for (let i = 0; i < boxes.length; i++) {
            const a = boxes[i];
            if (svgBox && (a.left < svgBox.left - 2 || a.right > svgBox.right + 2 || a.top < svgBox.top - 2 || a.bottom > svgBox.bottom + 2)) {
              clipped.push(a.id);
            }
            for (let j = i + 1; j < boxes.length; j++) {
              const b = boxes[j];
              if (a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2) {
                overlaps.push([a.id, b.id]);
              }
            }
          }
          return {
            nodeCount: cards.length,
            overlaps,
            clipped,
            pageScrollW: document.documentElement.scrollWidth,
            viewportW: window.innerWidth,
          };
        }, GRAPH_SELECTOR);

        console.log(`[REGRESSION attack=${atk} | profile=${profileLabel} @ ${w}x${h}] ${JSON.stringify(reg)}`);
        if (reg.nodeCount === 0) throw new Error(`nodeCount is 0 for ${atk} ${profileLabel} @ ${w}x${h}`);
        if (reg.nodeCount !== expectedNodes) throw new Error(`Expected ${expectedNodes} nodes, got ${reg.nodeCount}`);
        if (reg.overlaps.length > 0) throw new Error(`Overlaps found: ${JSON.stringify(reg.overlaps)}`);
      }
    }
  }

  // 2. Mobile doors label + mobile layouts + Hindi explainer at 375x812 + 360x740
  for (const [w, h] of [[375, 812], [360, 740]]) {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await selectPreset(page, 'Teacher', false);
    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(200);

    const neutralMob = await page.evaluate(() => {
      const btns = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'].map((type) => {
        const b = Array.from(document.querySelectorAll(`[data-attack-button="${type}"]`)).find((el) => el.offsetParent !== null);
        if (!b) return { type, fullyVisible: false };
        const r = b.getBoundingClientRect();
        return { type, top: Math.round(r.top), bottom: Math.round(r.bottom), fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight };
      });
      return { pageScrollW: document.documentElement.scrollWidth, viewportW: window.innerWidth, btns };
    });
    console.log(`[MOBILE NEUTRAL attack=none | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(neutralMob)}`);

    await clickAttack(page, 'sim_swap');
    const stickyMob = await page.evaluate(() => {
      const bar = document.querySelector('[data-mobile-sticky-bar="true"]');
      if (!bar) return null;
      const r = bar.getBoundingClientRect();
      return { text: (bar.textContent || '').replace(/\s+/g, ' ').trim(), height: Math.round(r.height), overflowing: bar.scrollHeight > bar.clientHeight + 1 || bar.scrollWidth > bar.clientWidth + 1 };
    });
    console.log(`[MOBILE STICKY attack=sim_swap | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(stickyMob)}`);

    await clickAttack(page, 'phone_stolen');
    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(250);
    const doorsMob = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('[data-doors-meter="true"]')).find((n) => n.offsetParent !== null);
      const bar = document.querySelector('[data-mobile-sticky-bar="true"]');
      const headline = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((n) => n.offsetParent !== null);
      const r = el?.getBoundingClientRect();
      const span = el?.querySelector('span');
      const sr = span?.getBoundingClientRect();
      const lineH = span ? parseFloat(window.getComputedStyle(span).lineHeight) || 20 : 20;
      return {
        text: el?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
        box: r ? { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) } : null,
        wraps: sr ? sr.height > lineH * 1.45 : false,
        pageScrollW: document.documentElement.scrollWidth,
        viewportW: window.innerWidth,
        stickyBarHeight: bar ? Math.round(bar.getBoundingClientRect().height) : null,
        headlineTop: headline ? Math.round(headline.getBoundingClientRect().top) : null,
      };
    });
    console.log(`[MOBILE DOORS attack=phone_stolen | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(doorsMob)}`);

    if (w === 375) {
      await saveViewportScreenshot(page, 'step11_phone_stolen_doors_375x812.png');

      // Hindi explainer at 375x812
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find(
          (b) => b.offsetParent !== null && (b.textContent || '').includes('Explain in simple words')
        );
        if (btn) btn.click();
      });
      await delay(400);
      await page.evaluate(() => {
        const hiBtn = Array.from(document.querySelectorAll('button')).find(
          (b) => b.offsetParent !== null && (b.textContent || '').includes('हिंदी')
        );
        if (hiBtn) hiBtn.click();
      });
      await delay(800);
      const fontInfo = await page.evaluate(async () => {
        await document.fonts.ready;
        const p = Array.from(document.querySelectorAll('[data-explainer-text="true"]')).find(
          (el) => el.offsetParent !== null
        );
        if (p) p.closest('.coach-card')?.scrollIntoView({ behavior: 'instant', block: 'center' });
        return {
          computedFontFamily: p ? window.getComputedStyle(p).fontFamily : null,
          fontLoaded400: document.fonts.check('400 14px "Noto Sans Devanagari"'),
          fontLoaded700: document.fonts.check('700 14px "Noto Sans Devanagari"'),
        };
      });
      console.log(`[ITEM 7 FONT INFO @ 375x812] ${JSON.stringify(fontInfo)}`);
      await delay(200);
      await saveViewportScreenshot(page, 'step11_hindi_explainer_375x812.png');
    }
  }

  // 3. Desktop layouts (1366x650, 1920x950, 1280x620) for Teacher + sim_swap, email_hacked, phone_stolen
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await selectPreset(page, 'Teacher', false);

  for (const atk of ['sim_swap', 'email_hacked', 'phone_stolen']) {
    await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
    await clickAttack(page, atk);
    for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await delay(250);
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
      console.log(`[LAYOUT attack=${atk} | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(m)}`);
    }
  }

  // 4. AI panel failure + footer wording
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const footerOff = await page.evaluate(() => document.querySelector('footer')?.innerText?.replace(/\s+/g, ' ').trim());
  await page.evaluate(() => {
    const aiBtn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes('AI: Off'));
    if (aiBtn) aiBtn.click();
  });
  await delay(2500);
  const aiPanelInfo = await page.evaluate(() => {
    const panel = document.querySelector('[data-ai-panel="true"]');
    const footer = document.querySelector('footer');
    return {
      panelInnerText: panel ? panel.innerText : null,
      footerOn: footer ? footer.innerText.replace(/\s+/g, ' ').trim() : null,
    };
  });
  console.log('=== ITEM 5a FOOTER ===');
  console.log('AI Off:', footerOff);
  console.log('AI On :', aiPanelInfo.footerOn);
  console.log('=== ITEM 5b AI PANEL INNERTEXT ===\n' + aiPanelInfo.panelInnerText);
  await saveViewportScreenshot(page, 'step11_ai_panel_failure.png');
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  try {
    const page = await browser.newPage();
    if (MODE === 'offline_hindi') {
      await runOfflineHindiAudit(page);
    } else {
      await runOnlineChecks(page);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
