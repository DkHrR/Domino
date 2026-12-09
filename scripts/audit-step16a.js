import puppeteer from 'puppeteer-core';
import { existsSync } from 'fs';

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

async function auditCurrentPage(page, label) {
  const res = await page.evaluate(() => {
    const svg = document.querySelector('svg:has(.graph-node)');
    let scale = 1;
    if (svg) {
      const vb = svg.viewBox?.baseVal;
      const rect = svg.getBoundingClientRect();
      if (vb && vb.width > 0) scale = rect.width / vb.width;
    }

    const under14 = [];
    let totalChecked = 0;

    // Check HTML text elements (leaf-ish elements with direct non-whitespace text)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seenHtml = new Set();
    let node;
    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      const el = node.parentElement;
      if (!el || seenHtml.has(el)) continue;
      if (el.closest('svg')) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      seenHtml.add(el);
      totalChecked++;
      const fs = parseFloat(style.fontSize);
      if (fs < 13.99) {
        const cls = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean).slice(0, 3).join('.');
        const sel = el.tagName.toLowerCase() + (cls ? '.' + cls : '');
        under14.push({
          kind: 'HTML',
          sel,
          fs: Number(fs.toFixed(2)),
          sample: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
        });
      }
    }

    // Check SVG <text> elements inside graph
    if (svg) {
      const texts = svg.querySelectorAll('text');
      for (const t of texts) {
        const style = getComputedStyle(t);
        if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) continue;
        const rect = t.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        totalChecked++;
        const cssFs = parseFloat(style.fontSize);
        const rendered = cssFs * scale;
        if (rendered < 13.99) {
          const cls = (t.getAttribute('class') || '').split(/\s+/).filter(Boolean).slice(0, 2).join('.');
          const sel = 'svg text' + (cls ? '.' + cls : '') + `[css=${cssFs}px]`;
          under14.push({
            kind: 'SVG',
            sel,
            fs: Number(rendered.toFixed(2)),
            sample: (t.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 35),
          });
        }
      }
    }

    return { scale: Number(scale.toFixed(4)), totalChecked, under14 };
  });

  if (res.totalChecked === 0) {
    throw new Error(`Audit found 0 text elements for ${label}`);
  }
  return res;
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

    const grouped = new Map();
    for (const vp of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
      for (const c of cases) {
        await openPreset(page, vp, c.preset);
        await clickAttack(page, c.attack);
        const label = `${c.preset} | ${c.attack} @ ${vp.width}x${vp.height}`;
        const r = await auditCurrentPage(page, label);
        console.log(`[SCALE ${label}] scale=${r.scale} checked=${r.totalChecked} under14=${r.under14.length}`);
        for (const item of r.under14) {
          const key = `${vp.width}x${vp.height} | ${item.kind} | ${item.sel} | ${item.fs}px`;
          const prev = grouped.get(key) || { count: 0, sample: item.sample };
          prev.count++;
          grouped.set(key, prev);
        }
      }
    }

    console.log('\n=== STEP 0 GROUPED UNDER-14px TABLE ===');
    for (const [k, v] of Array.from(grouped.entries()).sort()) {
      console.log(`${k} | count=${v.count} | sample=${JSON.stringify(v.sample)}`);
    }

    // (d) Tooltip close behavior after Tab-ing into the graph
    await openPreset(page, { width: 1440, height: 900 }, 'Quick demo');
    await clickAttack(page, 'sim_swap');
    const hasTooltip = () =>
      page.evaluate(() => {
        const els = Array.from(document.querySelectorAll('div, span')).filter((el) =>
          /^(SMS code|Email link|Google sign-in|Facebook login|PIN|Biometric)$/i.test(
            (el.textContent || '').trim()
          ) || (el.textContent || '').includes('Crossed')
        );
        return els.some((el) => {
          const s = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0 && !el.closest('svg');
        });
      });

    // Focus first edge/node in graph SVG via Tab from FixPanel or direct focus on first [tabindex="0"] inside svg
    await page.evaluate(() => {
      const target = document.querySelector('svg:has(.graph-node) [tabindex="0"]');
      target?.focus();
    });
    await sleep(150);
    const openOnFocus = await hasTooltip();

    await page.keyboard.press('Escape');
    await sleep(150);
    const openAfterEscape = await hasTooltip();

    // Move focus away to body/button
    await page.evaluate(() => {
      const btn = document.querySelector('button');
      btn?.focus();
    });
    await sleep(150);
    const openAfterFocusLeave = await hasTooltip();

    // Move mouse over an edge then move mouse away
    const edgePt = await page.evaluate(() => {
      const el = document.querySelector('svg:has(.graph-node) [tabindex="0"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    if (edgePt) {
      await page.mouse.move(edgePt.x, edgePt.y);
      await sleep(150);
    }
    const openOnMouse = await hasTooltip();
    await page.mouse.move(5, 5);
    await sleep(150);
    const openAfterMouseLeave = await hasTooltip();

    console.log('\n=== STEP 0(d) TOOLTIP CLOSE CHECK ===');
    console.log(
      JSON.stringify({
        openOnFocus,
        openAfterEscape,
        openAfterFocusLeave,
        openOnMouse,
        openAfterMouseLeave,
      })
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
