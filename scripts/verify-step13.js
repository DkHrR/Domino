import puppeteer from 'puppeteer-core';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function inspectGraphRun(page, expectedNodes, dumpTargets = []) {
  const res = await page.evaluate((targets) => {
    const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find(
      (s) => s.getBoundingClientRect().height > 0
    );
    if (!svg) {
      return {
        nodeCount: 0,
        textElementsChecked: 0,
        overlaps: [],
        clipped: [],
        textViolations: 0,
        first5TextViolations: [],
        dumpedCards: [],
        pageScrollW: document.documentElement.scrollWidth,
        viewportW: window.innerWidth,
      };
    }
    const svgBox = svg.getBoundingClientRect();
    const cards = Array.from(svg.querySelectorAll('.graph-node'));
    const boxes = cards.map((c) => {
      const r = c.getBoundingClientRect();
      return { id: c.getAttribute('aria-label') || '', left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    });
    const overlaps = [];
    const clipped = [];
    const textViolations = [];
    let textElementsChecked = 0;
    const dumpedCards = [];

    let longestCard = null;
    let longestNameLen = -1;

    for (let i = 0; i < cards.length; i++) {
      const a = boxes[i];
      if (a.left < svgBox.left - 2 || a.right > svgBox.right + 2 || a.top < svgBox.top - 2 || a.bottom > svgBox.bottom + 2) {
        clipped.push(a.id);
      }
      for (let j = i + 1; j < cards.length; j++) {
        const b = boxes[j];
        if (a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2) {
          overlaps.push([a.id, b.id]);
        }
      }

      const cardRectEl = cards[i].querySelector('rect');
      const cardBox = cardRectEl ? cardRectEl.getBoundingClientRect() : cards[i].getBoundingClientRect();
      const texts = Array.from(cards[i].querySelectorAll('text'));
      const firstText = (texts[0]?.textContent || '').trim();
      if (firstText.length > longestNameLen) {
        longestNameLen = firstText.length;
        longestCard = { idx: i, name: firstText };
      }

      const tBoxes = [];
      for (const t of texts) {
        const tr = t.getBoundingClientRect();
        if (tr.width === 0 && tr.height === 0) continue;
        textElementsChecked++;
        const tb = {
          text: (t.textContent || '').trim(),
          l: Math.round(tr.left),
          t: Math.round(tr.top),
          r: Math.round(tr.right),
          b: Math.round(tr.bottom),
        };
        tBoxes.push(tb);
        if (
          tr.left < cardBox.left - 1 ||
          tr.right > cardBox.right + 1 ||
          tr.top < cardBox.top - 1 ||
          tr.bottom > cardBox.bottom + 1
        ) {
          textViolations.push({
            nodeId: a.id,
            text: tb.text,
            textBox: tb,
            cardBox: { l: Math.round(cardBox.left), t: Math.round(cardBox.top), r: Math.round(cardBox.right), b: Math.round(cardBox.bottom) },
          });
        }
      }

      const matchTarget = targets.find((tgt) => tgt !== '__LONGEST__' && a.id.includes(tgt));
      if (matchTarget) {
        dumpedCards.push({
          label: a.id,
          cardBox: { l: Math.round(cardBox.left), t: Math.round(cardBox.top), r: Math.round(cardBox.right), b: Math.round(cardBox.bottom) },
          textBoxes: tBoxes,
        });
      }
    }

    if (targets.includes('__LONGEST__') && longestCard) {
      const c = cards[longestCard.idx];
      const cardRectEl = c.querySelector('rect');
      const cb = cardRectEl ? cardRectEl.getBoundingClientRect() : c.getBoundingClientRect();
      const tBoxes = Array.from(c.querySelectorAll('text')).map((t) => {
        const tr = t.getBoundingClientRect();
        return { text: (t.textContent || '').trim(), l: Math.round(tr.left), t: Math.round(tr.top), r: Math.round(tr.right), b: Math.round(tr.bottom) };
      });
      dumpedCards.push({
        longestAppName: longestCard.name,
        cardBox: { l: Math.round(cb.left), t: Math.round(cb.top), r: Math.round(cb.right), b: Math.round(cb.bottom) },
        textBoxes: tBoxes,
      });
    }

    return {
      nodeCount: cards.length,
      textElementsChecked,
      overlaps,
      clipped,
      textViolations: textViolations.length,
      first5TextViolations: textViolations.slice(0, 5),
      dumpedCards,
      pageScrollW: document.documentElement.scrollWidth,
      viewportW: window.innerWidth,
    };
  }, dumpTargets);

  if (res.nodeCount === 0 || res.nodeCount !== expectedNodes) {
    throw new Error(`Expected ${expectedNodes} nodes, got ${res.nodeCount}`);
  }
  if (res.textElementsChecked === 0 || res.textElementsChecked < res.nodeCount) {
    throw new Error(`textElementsChecked (${res.textElementsChecked}) < nodeCount (${res.nodeCount})`);
  }
  return res;
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();

    // 1. 24-run graph regression + text-clipping proof
    console.log('=== ITEM 1 SELECT ALL REGRESSION (16 runs) ===');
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
          const dumpTargets =
            !useSchool && w === 1440 && atk === 'sim_swap'
              ? ['__LONGEST__']
              : useSchool && w === 1440 && atk === 'sim_swap'
              ? ['School Google Account']
              : [];
          const r = await inspectGraphRun(page, expectedNodes, dumpTargets);
          const { dumpedCards, ...summary } = r;
          console.log(`[REG attack=${atk} | profile=${profileLabel} @ ${w}x${h}] ${JSON.stringify(summary)}`);
          if (dumpedCards.length > 0) {
            console.log(`[DUMPED CARDS ${profileLabel} ${atk} @ ${w}x${h}] ${JSON.stringify(dumpedCards)}`);
          }
        }
      }
    }

    console.log('=== ITEM 1 TEACHER REGRESSION (8 runs) ===');
    await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await selectPreset(page, 'Teacher', false);
    for (const [w, h] of [[1366, 650], [375, 812]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      for (const atk of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
        await clickAttack(page, atk);
        const dumpTargets = w === 375 && atk === 'sim_swap' ? ['PhonePe', 'Google Pay'] : [];
        const r = await inspectGraphRun(page, 11, dumpTargets);
        const { dumpedCards, ...summary } = r;
        console.log(`[REG attack=${atk} | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(summary)}`);
        if (dumpedCards.length > 0) {
          console.log(`[DUMPED CARDS Teacher ${atk} @ ${w}x${h}] ${JSON.stringify(dumpedCards)}`);
        }
      }
    }

    // 2. Layout budgets after taller cards (desktop + mobile + smallest font size)
    console.log('=== ITEM 2 LAYOUT BUDGETS ===');
    await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await selectPreset(page, 'Teacher', false);
    for (const atk of ['email_hacked', 'sim_swap', 'phone_stolen']) {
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
          // Smallest font size outside badges and the two pills ("Model result" / "About these numbers" / VerificationBadge)
          let minFont = 999;
          let minEl = '';
          for (const el of document.querySelectorAll('body *:not(svg):not(svg *)')) {
            if (el.offsetParent === null) continue;
            const txt = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent?.trim()).map((n) => n.textContent?.trim()).join('');
            if (!txt) continue;
            if (el.closest('[data-verification-badge="true"]') || txt === 'Model result' || txt === 'About these numbers' || txt === 'Runs in your browser') continue;
            const fs = parseFloat(window.getComputedStyle(el).fontSize);
            if (fs < minFont) {
              minFont = fs;
              minEl = `${el.tagName}:${txt.slice(0, 30)}`;
            }
          }
          return {
            headline: box(Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(vis)),
            firstBundle: box(Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find(vis)),
            minFontOutsideBadges: minFont,
            minEl,
          };
        });
        console.log(`[BUDGET attack=${atk} | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(m)}`);
      }
    }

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
      console.log(`[BUDGET MOBILE NEUTRAL attack=none | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(neutralMob)}`);
      await clickAttack(page, 'sim_swap');
      const stickyMob = await page.evaluate(() => {
        const bar = document.querySelector('[data-mobile-sticky-bar="true"]');
        if (!bar) return null;
        const r = bar.getBoundingClientRect();
        return { height: Math.round(r.height), overflowing: bar.scrollHeight > bar.clientHeight + 1 || bar.scrollWidth > bar.clientWidth + 1 };
      });
      console.log(`[BUDGET MOBILE STICKY attack=sim_swap | profile=Teacher,personal_gmail,wa=default @ ${w}x${h}] ${JSON.stringify(stickyMob)}`);
    }

    // 3. Hindi / Marathi 12 runs with full metrics
    console.log('=== ITEM 3 HINDI / MARATHI (12 runs) ===');
    const runs = [];
    for (const preset of ['Teacher', 'Select all']) {
      for (const [w, h] of [[375, 812], [360, 740]]) {
        for (const lang of [{ code: 'hi', label: 'हिंदी' }, { code: 'mr', label: 'मराठी' }]) {
          runs.push({ preset, w, h, lang, atk: 'sim_swap' });
        }
      }
    }
    for (const [w, h] of [[375, 812], [360, 740]]) {
      for (const lang of [{ code: 'hi', label: 'हिंदी' }, { code: 'mr', label: 'मराठी' }]) {
        runs.push({ preset: 'Teacher', w, h, lang, atk: 'email_hacked' });
      }
    }

    for (const run of runs) {
      await page.setViewport({ width: run.w, height: run.h, deviceScaleFactor: 1 });
      await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
      await selectPreset(page, run.preset, false);
      await clickAttack(page, run.atk);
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
      }, run.lang.label);
      await delay(650);

      const m = await page.evaluate(() => {
        const vw = window.innerWidth;
        const p = Array.from(document.querySelectorAll('[data-explainer-text="true"]')).find(
          (el) => el.offsetParent !== null
        );
        const notice = Array.from(document.querySelectorAll('[data-translation-unreviewed="true"]')).find(
          (el) => el.offsetParent !== null
        );
        if (p) p.closest('.coach-card')?.scrollIntoView({ behavior: 'instant', block: 'center' });

        // Find the graph SVG scroll area
        const svg = Array.from(document.querySelectorAll('svg:has(.graph-node)')).find((s) => s.getBoundingClientRect().height > 0);
        const scrollWrap = svg ? svg.parentElement : null;
        const beyondNonGraph = [];
        for (const el of document.querySelectorAll('body *')) {
          if (scrollWrap && (scrollWrap === el || scrollWrap.contains(el))) continue;
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.right > vw + 1) {
            beyondNonGraph.push({ tag: el.tagName, right: Math.round(r.right) });
          }
        }
        const styleOf = (el) => {
          if (!el) return null;
          const cs = window.getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return {
            box: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) },
            scrollH: el.scrollHeight,
            clientH: el.clientHeight,
            overflow: cs.overflow,
            maxHeight: cs.maxHeight,
            lineClamp: cs.webkitLineClamp || cs.lineClamp || 'none',
            fontSize: cs.fontSize,
          };
        };
        const fullText = p ? (p.textContent || '').trim() : '';
        return {
          scrollW: document.documentElement.scrollWidth,
          viewportW: vw,
          explainer: styleOf(p),
          notice: styleOf(notice),
          noticeText: notice ? (notice.textContent || '').trim() : null,
          fullText,
          numbersInText: fullText.match(/\d+/g) || [],
          beyondNonGraph,
        };
      });
      const fullHash = crypto.createHash('sha256').update(m.fullText).digest('hex').slice(0, 12);
      console.log(
        `[I18N lang=${run.lang.code} preset="${run.preset}" viewport=${run.w}x${run.h} attack=${run.atk}] scrollW=${m.scrollW}/${m.viewportW} explainer=${JSON.stringify(m.explainer)} notice=${JSON.stringify(m.notice)} noticeText=${JSON.stringify(m.noticeText)} fullHash=${fullHash} numbers=${JSON.stringify(m.numbersInText)} beyondNonGraph=${JSON.stringify(m.beyondNonGraph)}`
      );
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
