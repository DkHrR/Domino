import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
const LOCAL_DIR = path.resolve('screenshots');
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const MODE = process.argv[2] || 'all'; // 'offline' | 'online_ai' | 'layout' | 'all'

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
  await delay(700);
}

async function runOfflineAudit(page) {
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
  for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
    await clickAttack(page, atk);
  }

  // Open Emergency card & close
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Emergency card')
    );
    if (btn) btn.click();
  });
  await delay(300);
  await page.keyboard.press('Escape');
  await delay(200);

  // Open About popover & close
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('[data-about-numbers-btn="true"]')).find(
      (b) => b.offsetParent !== null
    );
    if (btn) btn.click();
  });
  await delay(250);
  await page.keyboard.press('Escape');
  await delay(200);

  // Download share card
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.offsetParent !== null && (b.textContent || '').includes('Save share image')
    );
    if (btn) btn.click();
  });
  await delay(400);

  page.off('request', onReq);
  console.log('=== OFFLINE CHECK REQUEST URLS ===');
  for (const u of urls) {
    console.log(u);
  }
}

async function runOnlineAiAudit(page) {
  const aiUrls = [];
  const onReq = (req) => {
    const u = req.url();
    aiUrls.push(u);
    if (!u.startsWith('http://localhost:3001/') && !u.startsWith('data:') && !u.startsWith('blob:')) {
      throw new Error(`Browser called non-localhost:3001 URL during AI toggle: ${u}`);
    }
  };

  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(300);

  page.on('request', onReq);
  await page.evaluate(() => {
    const aiBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('AI: Off')
    );
    if (aiBtn) aiBtn.click();
  });
  await delay(2500);
  page.off('request', onReq);

  const panelText = await page.evaluate(() => {
    const panel = document.querySelector('[data-ai-panel="true"]');
    return panel ? panel.textContent?.replace(/\s+/g, ' ').trim() : null;
  });

  console.log('=== ONLINE AI TOGGLE REQUEST URLS ===');
  for (const u of aiUrls) {
    console.log(u);
  }
  console.log('=== IN-APP AI PANEL MESSAGE ===', panelText);
}

async function runLayoutAudit(page) {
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
        const doors = Array.from(document.querySelectorAll('[data-doors-meter="true"]')).find(vis);
        return {
          headline: box(Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(vis)),
          firstBundle: box(Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(vis)),
          doorsText: doors?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
          doorsFontSize: doors ? window.getComputedStyle(doors).fontSize : null,
        };
      });
      console.log(`[LAYOUT attack=${atk} | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(m)}`);
      if (w === 1366 && atk === 'sim_swap') {
        await saveViewportScreenshot(page, 'step10c_teacher_sim_swap_1366x650.png');
      }
      if (w === 1366 && atk === 'phone_stolen') {
        await saveViewportScreenshot(page, 'step10c_teacher_phone_stolen_doors_1366x650.png');
      }
    }
  }

  // Mobile 375x812 neutral & sticky bar
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await selectPreset(page, 'Teacher', false);
  const neutralMob = await page.evaluate(() => {
    const btns = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'].map((type) => {
      const b = Array.from(document.querySelectorAll(`[data-attack-button="${type}"]`)).find((el) => el.offsetParent !== null);
      if (!b) return { type, fullyVisible: false };
      const r = b.getBoundingClientRect();
      return { type, top: Math.round(r.top), bottom: Math.round(r.bottom), fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight };
    });
    return { pageScrollW: document.documentElement.scrollWidth, viewportW: window.innerWidth, btns };
  });
  console.log(`[MOBILE NEUTRAL attack=none | profile=Teacher,personal_gmail,wa=default @ 375x812] ${JSON.stringify(neutralMob)}`);

  await clickAttack(page, 'sim_swap');
  const stickyMob = await page.evaluate(() => {
    const bar = document.querySelector('[data-mobile-sticky-bar="true"]');
    if (!bar) return null;
    const r = bar.getBoundingClientRect();
    return { text: (bar.textContent || '').replace(/\s+/g, ' ').trim(), height: Math.round(r.height), overflowing: bar.scrollHeight > bar.clientHeight + 1 || bar.scrollWidth > bar.clientWidth + 1 };
  });
  console.log(`[MOBILE STICKY attack=sim_swap | profile=Teacher,personal_gmail,wa=default @ 375x812] ${JSON.stringify(stickyMob)}`);

  // Select all regressions: 1440x900 & 375x812, school off and on
  for (const useSchool of [false, true]) {
    const profileLabel = useSchool ? 'Select_all,school=phone,wa=default' : 'Select_all,personal_gmail,wa=default';
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await selectPreset(page, 'Select all', useSchool);

    for (const [w, h] of [[1440, 900], [375, 812]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      await clickAttack(page, 'sim_swap');
      const reg = await page.evaluate(() => {
        const svg = Array.from(document.querySelectorAll('svg[aria-label="Account Cascade Graph"]')).find(
          (s) => s.getBoundingClientRect().height > 0
        );
        const cards = svg ? Array.from(svg.querySelectorAll('.graph-node')) : [];
        const boxes = cards.map((c) => {
          const r = c.getBoundingClientRect();
          return { id: c.getAttribute('aria-label') || '', x: r.left, y: r.top, w: r.width, h: r.height };
        });
        const overlaps = [];
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i], b = boxes[j];
            if (a.x < b.x + b.w - 2 && a.x + a.w > b.x + 2 && a.y < b.y + b.h - 2 && a.y + a.h > b.y + 2) {
              overlaps.push([a.id, b.id]);
            }
          }
        }
        return { nodeCount: cards.length, overlaps, pageScrollW: document.documentElement.scrollWidth, viewportW: window.innerWidth };
      });
      console.log(`[REGRESSION attack=sim_swap | profile=${profileLabel} @ ${w}x${h}] ${JSON.stringify(reg)}`);
    }
  }
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  try {
    const page = await browser.newPage();
    if (MODE === 'offline' || MODE === 'all') await runOfflineAudit(page);
    if (MODE === 'online_ai' || MODE === 'all') await runOnlineAiAudit(page);
    if (MODE === 'layout' || MODE === 'all') await runLayoutAudit(page);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
