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

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();

    // 1. Item 2c: "Add an app" box screenshot & text
    await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await page.evaluate(() => {
      const chooseBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Choose apps')
      );
      if (chooseBtn) chooseBtn.click();
    });
    await delay(250);
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Add an app I use')
      );
      if (btn) btn.click();
    });
    await delay(300);
    const addAppBoxText = await page.evaluate(() => {
      const p = document.querySelector('[data-add-app-privacy="true"]');
      const card = p?.closest('.coach-card') || p?.parentElement;
      if (card) card.scrollIntoView({ behavior: 'instant', block: 'center' });
      return {
        privacyFontSize: p ? window.getComputedStyle(p).fontSize : null,
        boxText: card ? card.innerText.replace(/\s+/g, ' ').trim() : null,
      };
    });
    console.log('=== STEP 12 ITEM 2c ADD AN APP BOX ===', JSON.stringify(addAppBoxText));
    await delay(200);
    await saveViewportScreenshot(page, 'step12_add_app_box.png');

    // 2. Item 3: Hindi & Marathi mobile layout (375x812 & 360x740, Teacher & Select all, sim_swap)
    for (const preset of ['Teacher', 'Select all']) {
      for (const [w, h] of [[375, 812], [360, 740]]) {
        for (const lang of [
          { code: 'hi', label: 'हिंदी' },
          { code: 'mr', label: 'मराठी' },
        ]) {
          await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
          await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
          await selectPreset(page, preset, false);
          await clickAttack(page, 'sim_swap');
          await page.evaluate(() => {
            const btn = Array.from(document.querySelectorAll('button')).find(
              (b) => b.offsetParent !== null && (b.textContent || '').includes('Explain in simple words')
            );
            if (btn) btn.click();
          });
          await delay(350);
          await page.evaluate((lbl) => {
            const b = Array.from(document.querySelectorAll('button')).find(
              (el) => el.offsetParent !== null && (el.textContent || '').includes(lbl)
            );
            if (b) b.click();
          }, lang.label);
          await delay(650);

          const mobMetrics = await page.evaluate(() => {
            const vw = window.innerWidth;
            const p = Array.from(document.querySelectorAll('[data-explainer-text="true"]')).find(
              (el) => el.offsetParent !== null
            );
            const notice = Array.from(document.querySelectorAll('[data-translation-unreviewed="true"]')).find(
              (el) => el.offsetParent !== null
            );
            if (p) p.closest('.coach-card')?.scrollIntoView({ behavior: 'instant', block: 'center' });
            const overflowing = [];
            for (const el of document.querySelectorAll('body *')) {
              const r = el.getBoundingClientRect();
              if (r.width > 0 && r.height > 0 && r.right > vw + 1) {
                overflowing.push({ tag: el.tagName, cls: String(el.className).slice(0, 40), right: Math.round(r.right) });
              }
            }
            const box = (el) => {
              if (!el) return null;
              const r = el.getBoundingClientRect();
              return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) };
            };
            return {
              pageScrollW: document.documentElement.scrollWidth,
              viewportW: vw,
              overflowing: overflowing.slice(0, 5),
              explainerBox: box(p),
              noticeBox: box(notice),
            };
          });
          console.log(
            `[ITEM 3 lang=${lang.code} attack=sim_swap | profile=${preset},personal_gmail @ ${w}x${h}] ${JSON.stringify(mobMetrics)}`
          );

          if (preset === 'Teacher' && w === 360 && lang.code === 'mr') {
            await delay(200);
            await saveViewportScreenshot(page, 'step12_marathi_explainer_360x740.png');
          }
        }
      }
    }

    // 3. Item 5: Desktop layouts (1366x650, 1920x950, 1280x620) for Teacher + sim_swap, email_hacked, phone_stolen, zero-exposed
    await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await selectPreset(page, 'Teacher', false);

    for (const atk of ['sim_swap', 'email_hacked', 'phone_stolen']) {
      await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
      await clickAttack(page, atk);
      for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
        await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
        await page.evaluate(() => window.scrollTo(0, 0));
        await delay(200);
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

    // Graph tooltip screenshot showing "N steps from the weak link" (Teacher + sim_swap @ 1366x650)
    await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
    await clickAttack(page, 'sim_swap');
    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(250);
    const nodePos = await page.evaluate(() => {
      const node = Array.from(document.querySelectorAll('svg:has(.graph-node) .graph-node')).find((g) =>
        (g.getAttribute('aria-label') || '').includes('WhatsApp')
      );
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    if (nodePos) {
      await page.mouse.move(nodePos.x, nodePos.y);
    }
    await delay(350);
    const tipText = await page.evaluate(() => document.querySelector('[role="tooltip"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? null);
    console.log('=== STEP 12 TOOLTIP SCREENSHOT TEXT ===', tipText);
    await saveViewportScreenshot(page, 'step12_tooltip_steps_1366x650.png');

    // Zero-exposed state (phone_stolen + Phone Theft Basics bundle)
    await clickAttack(page, 'phone_stolen');
    await page.evaluate(() => {
      const bundle = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(
        (b) => b.offsetParent !== null && (b.textContent || '').includes('Phone Theft Basics')
      );
      if (bundle) bundle.click();
    });
    await delay(400);
    for (const [w, h] of [[1366, 650], [1920, 950], [1280, 620]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await delay(200);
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
      console.log(`[LAYOUT attack=phone_stolen(0_exposed) | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(m)}`);
    }

    // Mobile neutral + sticky bar at 375x812 & 360x740
    for (const [w, h] of [[375, 812], [360, 740]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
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
      console.log(`[MOBILE NEUTRAL attack=none | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(neutralMob)}`);
      await clickAttack(page, 'sim_swap');
      const stickyMob = await page.evaluate(() => {
        const bar = document.querySelector('[data-mobile-sticky-bar="true"]');
        if (!bar) return null;
        const r = bar.getBoundingClientRect();
        return { height: Math.round(r.height), overflowing: bar.scrollHeight > bar.clientHeight + 1 || bar.scrollWidth > bar.clientWidth + 1 };
      });
      console.log(`[MOBILE STICKY attack=sim_swap | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(stickyMob)}`);
    }

    // Select all regression at 1440x900 & 375x812, school off & on (fail on nodeCount === 0)
    for (const useSchool of [false, true]) {
      const expectedNodes = useSchool ? 33 : 32;
      const profileLabel = useSchool ? 'Select_all,school=phone,wa=default' : 'Select_all,personal_gmail,wa=default';
      await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
      await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
      await selectPreset(page, 'Select all', useSchool);

      for (const [w, h] of [[1440, 900], [375, 812]]) {
        await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
        await clickAttack(page, 'sim_swap');
        const reg = await page.evaluate(() => {
          const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find((s) => s.getBoundingClientRect().height > 0);
          const cards = svg ? Array.from(svg.querySelectorAll('.graph-node')) : [];
          const boxes = cards.map((c) => {
            const r = c.getBoundingClientRect();
            return { id: c.getAttribute('aria-label') || '', left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          });
          const overlaps = [];
          for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
              const a = boxes[i], b = boxes[j];
              if (a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2) {
                overlaps.push([a.id, b.id]);
              }
            }
          }
          return { nodeCount: cards.length, overlaps, pageScrollW: document.documentElement.scrollWidth, viewportW: window.innerWidth };
        });
        console.log(`[REGRESSION attack=sim_swap | profile=${profileLabel} @ ${w}x${h}] ${JSON.stringify(reg)}`);
        if (reg.nodeCount === 0 || reg.nodeCount !== expectedNodes) {
          throw new Error(`Expected ${expectedNodes} nodes, got ${reg.nodeCount}`);
        }
        if (reg.overlaps.length > 0) throw new Error(`Overlaps found: ${JSON.stringify(reg.overlaps)}`);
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
