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
  if (type === 'neutral') return;
  await page.evaluate((t) => {
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  }, type);
  await sleep(750);
}

async function checkState(page, label) {
  const res = await page.evaluate(() => {
    const svg = document.querySelector('svg:has(.graph-node)');
    let scale = 1;
    if (svg) {
      const vb = svg.viewBox?.baseVal;
      const rect = svg.getBoundingClientRect();
      if (vb && vb.width > 0) scale = rect.width / vb.width;
    }

    const isAllowed = (el) => {
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      const parentTxt = (el.parentElement?.textContent || '').replace(/\s+/g, ' ').trim();
      // VerificationBadge badges
      if (el.closest('button')?.querySelector('span')?.textContent?.match(/^(Partly checked|Not checked|Checked)$/) ||
          /^(Partly checked|Not checked|Checked)$/.test(txt)) {
        return true;
      }
      // "-N accounts" pill and "High priority" pill
      if (/^-\d+\s+accounts?$/.test(txt) || /^-\d+\s+accounts?$/.test(parentTxt) || txt === 'High priority') return true;
      return false;
    };

    const violations = [];
    let count = 0;
    let minNonAllowed = Infinity;

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    let n;
    while ((n = walker.nextNode())) {
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      const el = n.parentElement;
      if (!el || seen.has(el) || el.closest('svg')) continue;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      seen.add(el);
      count++;
      const fs = parseFloat(st.fontSize);
      if (!isAllowed(el)) {
        if (fs < minNonAllowed) minNonAllowed = fs;
        if (fs < 13.99) {
          violations.push({ kind: 'HTML', fs: Number(fs.toFixed(2)), text: (el.textContent || '').trim().slice(0, 40) });
        }
      }
    }

    if (svg) {
      for (const t of svg.querySelectorAll('text')) {
        const st = getComputedStyle(t);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
        const r = t.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        count++;
        const rendered = parseFloat(st.fontSize) * scale;
        if (rendered < minNonAllowed) minNonAllowed = rendered;
        if (rendered < 13.99) {
          violations.push({ kind: 'SVG', fs: Number(rendered.toFixed(2)), text: (t.textContent || '').trim().slice(0, 40) });
        }
      }
    }

    return {
      scale: Number(scale.toFixed(4)),
      count,
      minRendered: Number(minNonAllowed.toFixed(2)),
      violations,
      pageScrollW: document.documentElement.scrollWidth,
      viewportW: window.innerWidth,
    };
  });

  console.log(`[16a ${label}] scale=${res.scale} count=${res.count} min=${res.minRendered}px scrollW=${res.pageScrollW}/${res.viewportW} violations=${res.violations.length}`);
  assert(res.count > 0, `${label}: 0 text elements`);
  assert(res.violations.length === 0, `${label}: violations: ${JSON.stringify(res.violations.slice(0, 5))}`);
  assert(res.pageScrollW <= res.viewportW, `${label}: horizontal overflow ${res.pageScrollW} > ${res.viewportW}`);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const cases = [
      ...['Quick demo', 'Teacher'].flatMap((preset) =>
        ['neutral', 'sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'].map((attack) => ({
          preset,
          attack,
        }))
      ),
      { preset: 'Select all', attack: 'neutral' },
      { preset: 'Select all', attack: 'sim_swap' },
    ];

    for (const vp of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
      for (const c of cases) {
        await openPreset(page, vp, c.preset);
        await clickAttack(page, c.attack);
        await checkState(page, `${c.preset} | ${c.attack} @ ${vp.width}x${vp.height}`);
      }
    }

    // Check truncated names in Select all
    await openPreset(page, { width: 1440, height: 900 }, 'Select all');
    await clickAttack(page, 'sim_swap');
    const truncInfo = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('svg:has(.graph-node) .graph-node'));
      let truncated = 0;
      let longest = '';
      for (const g of nodes) {
        const label = g.getAttribute('aria-label')?.split(':')[0] || '';
        if (label.length > longest.length) longest = label;
        const firstText = g.querySelector('text');
        if (firstText && (firstText.textContent || '').includes('…')) truncated++;
      }
      return { totalNodes: nodes.length, truncated, longest };
    });
    console.log('[16a TRUNCATION Select all]', JSON.stringify(truncInfo));

    // Save the 4 required screenshots
    await openPreset(page, { width: 375, height: 812 }, 'Quick demo');
    await clickAttack(page, 'sim_swap');
    await page.evaluate(() => {
      document.querySelector('svg:has(.graph-node)')?.scrollIntoView({ block: 'start' });
    });
    await sleep(200);
    await saveShot(page, 'step16a_quick_demo_sim_swap_375x812.png');

    await openPreset(page, { width: 375, height: 812 }, 'Select all');
    await clickAttack(page, 'phone_stolen');
    await page.evaluate(() => {
      document.querySelector('svg:has(.graph-node)')?.scrollIntoView({ block: 'start' });
    });
    await sleep(200);
    await saveShot(page, 'step16a_select_all_phone_stolen_375x812.png');

    await openPreset(page, { width: 1440, height: 900 }, 'Quick demo');
    await clickAttack(page, 'sim_swap');
    await saveShot(page, 'step16a_quick_demo_sim_swap_1440x900.png');

    await openPreset(page, { width: 1366, height: 650 }, 'Teacher');
    await clickAttack(page, 'email_hacked');
    await saveShot(page, 'step16a_teacher_email_hacked_1366x650.png');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
