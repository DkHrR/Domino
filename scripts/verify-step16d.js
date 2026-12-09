import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync, copyFileSync } from 'fs';
import path from 'path';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No Chrome/Edge binary found');

const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const LOCAL_DIR = path.resolve('screenshots');
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
mkdirSync(LOCAL_DIR, { recursive: true });
mkdirSync(ARTIFACT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
};

async function saveShot(page, name) {
  const localPath = path.join(LOCAL_DIR, name);
  const artPath = path.join(ARTIFACT_DIR, name);
  await page.screenshot({ path: localPath, fullPage: false });
  copyFileSync(localPath, artPath);
  console.log(`Saved PNG: ${localPath}`);
}

async function openPreset(page, vp, preset) {
  await page.setViewport(vp);
  await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
  await sleep(250);
  if (preset !== 'Quick demo') {
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Choose apps')
      );
      if (btn) btn.click();
    });
    await sleep(200);
    await page.evaluate((pt) => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.innerText || '').toLowerCase().includes(pt.toLowerCase())
      );
      if (btn) btn.click();
    }, preset);
    await sleep(150);
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.innerText || '').toLowerCase().includes('proceed to simulation')
      );
      if (btn) btn.click();
    });
    await sleep(300);
  }
}

async function clickAttack(page, type) {
  await page.evaluate((t) => {
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  }, type);
  await sleep(750);
}

async function inspectGraph(page) {
  return page.evaluate(() => {
    const svg = document.querySelector('svg:has(.graph-node)');
    const wrapper = svg?.parentElement;
    const nodes = Array.from(svg?.querySelectorAll('.graph-node') || []);
    let cardWidth = 0;
    let firstTop = null;
    let col0Left = null;
    let col1Left = null;
    let truncated = 0;
    let longest = '';
    const wr = wrapper?.getBoundingClientRect();
    for (const g of nodes) {
      const rect = g.querySelector('rect');
      if (rect) cardWidth = Math.max(cardWidth, parseFloat(rect.getAttribute('width') || '0'));
      const r = g.getBoundingClientRect();
      if (firstTop === null || r.top < firstTop) firstTop = r.top;
      const relLeft = wr ? r.left - wr.left : r.left;
      if (relLeft < 150 && col0Left === null) col0Left = r.left;
      else if (relLeft >= 150 && relLeft < 450 && col1Left === null) col1Left = r.left;
      const name = g.getAttribute('aria-label')?.split(':')[0] || '';
      if (name.length > longest.length) longest = name;
      const firstText = g.querySelector('text');
      if (firstText && (firstText.textContent || '').includes('…')) truncated++;
    }
    const colSpacing = col0Left !== null && col1Left !== null ? Math.round(col1Left - col0Left) : 0;
    return {
      cardWidth,
      colSpacing,
      vbWidth: svg?.viewBox?.baseVal?.width ?? 0,
      scrollWidth: wrapper?.scrollWidth ?? 0,
      clientWidth: wrapper?.clientWidth ?? 0,
      truncated,
      longest,
      firstGraphCardTop: firstTop !== null ? Math.round(firstTop + window.scrollY) : null,
      showHint: Boolean(document.querySelector('[data-graph-scroll-hint="true"]')),
      hasLeftFade: Boolean(document.querySelector('[data-graph-fade-left="true"]')),
      hasRightFade: Boolean(document.querySelector('[data-graph-fade-right="true"]')),
    };
  });
}

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // PART A & B: Quick demo & Teacher across all 4 attacks at 1280x620, 1366x650, 1440x900, 1920x950
    const desktopVps = [
      { width: 1280, height: 620 },
      { width: 1366, height: 650 },
      { width: 1440, height: 900 },
      { width: 1920, height: 950 },
    ];
    for (const preset of ['Quick demo', 'Teacher']) {
      for (const vp of desktopVps) {
        for (const attack of ['neutral', 'sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
          await openPreset(page, vp, preset);
          if (attack !== 'neutral') {
            await clickAttack(page, attack);
          } else {
            await sleep(300);
          }
          const info = await inspectGraph(page);
          console.log(`[16d ${preset} | ${attack} @ ${vp.width}x${vp.height}]`, JSON.stringify(info));
          assert(info.scrollWidth <= info.clientWidth, `${preset} ${attack} @ ${vp.width}: scrollWidth ${info.scrollWidth} > clientWidth ${info.clientWidth}`);
          assert(info.truncated === 0, `${preset} ${attack} @ ${vp.width}: truncated=${info.truncated}`);
          assert(!info.showHint && !info.hasLeftFade && !info.hasRightFade, `${preset} ${attack} @ ${vp.width}: unexpected hint/fade`);
          if (attack !== 'neutral' && attack !== 'password_leaked' && (vp.width === 1440 || vp.width === 1366)) {
            assert(info.firstGraphCardTop <= 560, `${preset} ${attack} @ ${vp.width}: firstGraphCardTop ${info.firstGraphCardTop} > 560`);
          }
        }
      }
    }

    // Select all @ 1440x900: 0 truncated, longest="School portal (varies by school)", hint & right fade visible
    await openPreset(page, { width: 1440, height: 900 }, 'Select all');
    await clickAttack(page, 'sim_swap');
    const selInfo = await inspectGraph(page);
    console.log('[16d Select all | sim_swap @ 1440x900]', JSON.stringify(selInfo));
    assert(selInfo.cardWidth >= 224 && selInfo.cardWidth <= 276, `Select all cardWidth ${selInfo.cardWidth} out of 224..276`);
    assert(selInfo.truncated === 0, `Select all truncated=${selInfo.truncated}`);
    assert(selInfo.showHint && selInfo.hasRightFade, 'Select all @ 1440x900 expected hint and right fade');
    await saveShot(page, 'step16d_select_all_sim_swap_1440x900.png');

    // Quick demo @ 375x812: hint & right fade visible
    await openPreset(page, { width: 375, height: 812 }, 'Quick demo');
    await clickAttack(page, 'sim_swap');
    const mobInfo = await inspectGraph(page);
    console.log('[16d Quick demo | sim_swap @ 375x812]', JSON.stringify(mobInfo));
    assert(mobInfo.showHint && mobInfo.hasRightFade, 'Quick demo @ 375x812 expected hint and right fade');
    await page.evaluate(() => {
      document.querySelector('[aria-label="Account Recovery Graph Canvas"]')?.scrollIntoView({ block: 'start' });
    });
    await sleep(200);
    await saveShot(page, 'step16d_quick_demo_sim_swap_graph_375x812.png');

    // Remaining 3 screenshots
    await openPreset(page, { width: 1440, height: 900 }, 'Quick demo');
    await clickAttack(page, 'sim_swap');
    await saveShot(page, 'step16d_quick_demo_sim_swap_1440x900.png');

    await openPreset(page, { width: 1440, height: 900 }, 'Teacher');
    await clickAttack(page, 'sim_swap');
    await saveShot(page, 'step16d_teacher_sim_swap_1440x900.png');

    await openPreset(page, { width: 1366, height: 650 }, 'Quick demo');
    await clickAttack(page, 'email_hacked');
    await saveShot(page, 'step16d_quick_demo_email_hacked_1366x650.png');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
