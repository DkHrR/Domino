import puppeteer from 'puppeteer-core';
import { existsSync, readFileSync } from 'fs';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No Chrome/Edge binary found');

const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Compute old viewBox width using old constants (252, 295, 274, 96)
const servicesData = JSON.parse(readFileSync('src/data/services.json', 'utf8'));
function computeOldViewBoxWidth(nodeIds) {
  const nodes = servicesData.nodes.filter((n) => nodeIds.includes(n.id));
  let col1Count = 0;
  for (const node of nodes) {
    if (node.id === 'phone_number' || node.id === 'primary_email') continue;
    const isCol2 = (node.resetVia || []).some((m) => {
      if (!m.startsWith('other_account:')) return false;
      const t = m.slice('other_account:'.length);
      return t !== 'primary_email' && t !== 'gmail' && t !== 'phone_number';
    });
    if (!isCol2) col1Count++;
  }
  const cardWidth = 252;
  const colSpacing = 295;
  const subColSpacing = 274;
  const startX = 24;
  const col1HasTwoSubCols = col1Count > 10;
  const col1XStart = startX + colSpacing;
  const col2XStart = col1HasTwoSubCols
    ? col1XStart + subColSpacing + colSpacing
    : col1XStart + colSpacing;
  const maxX = col2XStart + cardWidth + 30;
  return Math.max(maxX, 900);
}

const QUICK_DEMO_IDS = ['phone_number', 'primary_email', 'whatsapp', 'instagram', 'facebook', 'phonepe', 'google_pay', 'amazon', 'netflix', 'linkedin', 'telegram'];
const TEACHER_IDS = ['phone_number', 'primary_email', 'whatsapp', 'google_classroom', 'google_meet', 'zoom', 'digilocker', 'phonepe', 'google_pay', 'amazon', 'instagram'];
const SELECT_ALL_IDS = servicesData.nodes.filter((n) => n.id !== 'school_google_account').map((n) => n.id);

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

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    console.log('=== OLD VIEWBOX WIDTHS (252/295/274/96) ===');
    console.log({
      quickDemoOldVb: computeOldViewBoxWidth(QUICK_DEMO_IDS),
      teacherOldVb: computeOldViewBoxWidth(TEACHER_IDS),
      selectAllOldVb: computeOldViewBoxWidth(SELECT_ALL_IDS),
    });

    console.log('\n=== PART 0: GRAPH OVERFLOW MEASUREMENTS ===');
    const viewports = [
      { width: 1280, height: 620 },
      { width: 1366, height: 650 },
      { width: 1440, height: 900 },
      { width: 1920, height: 950 },
      { width: 375, height: 812 },
    ];
    for (const preset of ['Quick demo', 'Teacher', 'Select all']) {
      for (const vp of viewports) {
        await openPreset(page, vp, preset);
        await clickAttack(page, 'sim_swap');
        const info = await page.evaluate(() => {
          const svg = document.querySelector('svg:has(.graph-node)');
          const wrapper = svg?.parentElement;
          const wr = wrapper.getBoundingClientRect();
          const hiddenNodes = [];
          for (const g of svg.querySelectorAll('.graph-node')) {
            const r = g.getBoundingClientRect();
            const name = g.getAttribute('aria-label')?.split(':')[0] || '';
            if (r.right > wr.right + 0.5) {
              hiddenNodes.push(name + (r.left >= wr.right - 0.5 ? ' (full)' : ' (part)'));
            }
          }
          return {
            clientWidth: wrapper.clientWidth,
            scrollWidth: wrapper.scrollWidth,
            hiddenPixels: Math.max(0, wrapper.scrollWidth - wrapper.clientWidth),
            vbWidth: svg.viewBox.baseVal.width,
            hiddenNodes,
          };
        });
        console.log(`[PART 0 ${preset} @ ${vp.width}x${vp.height}]`, JSON.stringify(info));
      }
    }

    // PART 2A: Measure min cardWidth for 0 truncated names at 14px for Quick demo & Teacher
    console.log('\n=== PART 2A: MIN CARD WIDTH FOR 14px, 0 TRUNCATIONS ===');
    for (const preset of ['Quick demo', 'Teacher']) {
      await openPreset(page, { width: 1440, height: 900 }, preset);
      await clickAttack(page, 'sim_swap');
      const m = await page.evaluate(() => {
        const svg = document.querySelector('svg:has(.graph-node)');
        let maxNameLen = 0;
        let longestName = '';
        let maxStatusLen = 0;
        let longestStatus = '';
        for (const g of svg.querySelectorAll('.graph-node')) {
          const texts = Array.from(g.querySelectorAll('text'));
          if (texts[0]) {
            const len = texts[0].getComputedTextLength();
            if (len > maxNameLen) { maxNameLen = len; longestName = texts[0].textContent; }
          }
          if (texts[1]) {
            const len = texts[1].getComputedTextLength();
            if (len > maxStatusLen) { maxStatusLen = len; longestStatus = texts[1].textContent; }
          }
        }
        // Name starts at x=42 with 12px right margin -> minCardWidth = ceil(maxNameLen + 54)
        // Status starts at x=31 with 14px right margin -> minCardWidthStatus = ceil(maxStatusLen + 45)
        const minCardWidth = Math.ceil(Math.max(maxNameLen + 54, maxStatusLen + 45));
        const colSpacing = minCardWidth + 40;
        const vbWidth = Math.max(24 + colSpacing * 2 + minCardWidth + 30, 720);
        return { maxNameLen: Math.ceil(maxNameLen), longestName, maxStatusLen: Math.ceil(maxStatusLen), longestStatus, minCardWidth, colSpacing, vbWidth };
      });
      console.log(`[PART 2A ${preset}]`, JSON.stringify(m));
    }

    // PART 3: AI-on bar position (page coordinates)
    console.log('\n=== PART 3: AI-ON BAR POSITION ===');
    for (const vp of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
      for (const aiOn of [false, true]) {
        await openPreset(page, vp, 'Quick demo');
        await clickAttack(page, 'sim_swap');
        if (aiOn) {
          await page.evaluate(() => {
            Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('AI: Off'))?.click();
          });
          await sleep(300);
        }
        const pos = await page.evaluate(() => {
          const box = (sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const st = getComputedStyle(el);
            if (st.display === 'none') return null;
            const r = el.getBoundingClientRect();
            if (r.height === 0) return null;
            return { top: Math.round(r.top + window.scrollY), bottom: Math.round(r.bottom + window.scrollY) };
          };
          return {
            header: box('header'),
            aiPrivacyBar: box('[data-ai-privacy-bar="true"]'),
            stickyBar: box('[data-mobile-sticky-bar="true"]'),
            attackBar: box('[aria-label="Attack Vector Selection"]'),
          };
        });
        console.log(`[PART 3 ${vp.width}x${vp.height} AI=${aiOn ? 'ON' : 'OFF'}]`, JSON.stringify(pos));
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
