import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync, copyFileSync, writeFileSync } from 'fs';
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

function scanText(text, label) {
  const stripped = text.replace(/This does not mean (?:these|your) accounts are safe\.?/gi, '');
  const hits = [];
  for (const m of stripped.matchAll(/\b(hacked|100%|safe|safer|protected|protects|ensures|saves|wave)\b/gi)) {
    hits.push(m[0]);
  }
  for (const m of stripped.matchAll(/\b[a-z]+_[a-z_]+\b/g)) {
    hits.push(m[0]);
  }
  if (stripped.includes('.,')) hits.push('.,');
  if (stripped.includes(' .')) hits.push(' .');
  console.log(`[PART 4 SCAN ${label}] hits=${JSON.stringify(hits)}`);
  assert(hits.length === 0, `${label}: forbidden hits: ${JSON.stringify(hits)}`);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // PART 1: Verify fades, hint, keyboard scroll on overflowing Select all at 1440x900
    await openPreset(page, { width: 1440, height: 900 }, 'Select all');
    await clickAttack(page, 'sim_swap');
    const atZero = await page.evaluate(() => {
      const region = document.querySelector('[role="region"][aria-label="How it spreads graph"]');
      const hint = document.querySelector('[data-graph-scroll-hint="true"]');
      const leftFade = document.querySelector('[data-graph-fade-left="true"]');
      const rightFade = document.querySelector('[data-graph-fade-right="true"]');
      return {
        hasRegion: Boolean(region),
        tabIndex: region?.getAttribute('tabindex'),
        hintText: hint?.textContent?.trim() || null,
        hintFontSize: hint ? parseFloat(getComputedStyle(hint).fontSize) : null,
        hasLeftFade: Boolean(leftFade),
        hasRightFade: Boolean(rightFade),
        scrollLeft: region?.scrollLeft ?? null,
        scrollWidth: region?.scrollWidth ?? null,
        clientWidth: region?.clientWidth ?? null,
      };
    });
    console.log('[16c PART 1 @ 1440x900 scroll=0]', JSON.stringify(atZero));
    assert(atZero.hasRegion && atZero.tabIndex === '0', 'Missing focusable graph region');
    assert(atZero.hintText === 'Scroll sideways to see all steps', `Unexpected hint: ${atZero.hintText}`);
    assert(atZero.hintFontSize >= 14, `Hint fontSize < 14: ${atZero.hintFontSize}`);
    assert(!atZero.hasLeftFade && atZero.hasRightFade, 'Expected right fade only at scrollLeft=0');
    await saveShot(page, 'step16c_quick_demo_sim_swap_1440x900_scroll0.png');

    // Keyboard ArrowRight scroll
    await page.evaluate(() => {
      document.querySelector('[role="region"][aria-label="How it spreads graph"]')?.focus();
    });
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
    await sleep(150);
    const afterArrow = await page.evaluate(() => {
      const region = document.querySelector('[role="region"][aria-label="How it spreads graph"]');
      return region?.scrollLeft ?? 0;
    });
    console.log('[16c PART 1 ArrowRight x5 scrollLeft]', afterArrow);
    assert(afterArrow > 0, 'ArrowRight did not scroll graph region');

    // Scroll to max
    await page.evaluate(() => {
      const region = document.querySelector('[role="region"][aria-label="How it spreads graph"]');
      if (region) region.scrollLeft = region.scrollWidth - region.clientWidth;
    });
    await sleep(150);
    const atMax = await page.evaluate(() => ({
      hasLeftFade: Boolean(document.querySelector('[data-graph-fade-left="true"]')),
      hasRightFade: Boolean(document.querySelector('[data-graph-fade-right="true"]')),
    }));
    console.log('[16c PART 1 @ 1440x900 scroll=max]', JSON.stringify(atMax));
    assert(atMax.hasLeftFade && !atMax.hasRightFade, 'Expected left fade only at max scroll');
    await saveShot(page, 'step16c_quick_demo_sim_swap_1440x900_scrollmax.png');

    // Teacher @ 1366x650 screenshot
    await openPreset(page, { width: 1366, height: 650 }, 'Teacher');
    await clickAttack(page, 'sim_swap');
    await saveShot(page, 'step16c_teacher_sim_swap_1366x650.png');

    // Quick demo @ 375x812 scrolled to graph screenshot
    await openPreset(page, { width: 375, height: 812 }, 'Quick demo');
    await clickAttack(page, 'sim_swap');
    await page.evaluate(() => {
      document.querySelector('[aria-label="Account Recovery Graph Canvas"]')?.scrollIntoView({ block: 'start' });
    });
    await sleep(200);
    await saveShot(page, 'step16c_quick_demo_sim_swap_graph_375x812.png');

    // Quick demo @ 375x812 AI ON at top screenshot + capture AI-on bar sentence
    await openPreset(page, { width: 375, height: 812 }, 'Quick demo');
    await clickAttack(page, 'sim_swap');
    await page.evaluate(() => {
      Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('AI: Off'))?.click();
    });
    await sleep(300);
    const aiBarSentence = await page.evaluate(
      () => document.querySelector('[data-ai-privacy-bar="true"]')?.textContent?.trim() || ''
    );
    await saveShot(page, 'step16c_quick_demo_sim_swap_ai_on_375x812.png');

    // PART 4: Full text audit written to docs/TEXT_AUDIT_step16.md
    const mdLines = [
      '# Domino Text Audit (Step 16c)',
      '',
      `AI-on privacy bar sentence: \`${aiBarSentence}\``,
      '',
      'Graph scroll hint: `Scroll sideways to see all steps`',
      '',
    ];

    for (const attack of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
      await openPreset(page, { width: 375, height: 812 }, 'Quick demo');
      await clickAttack(page, attack);
      await page.evaluate(() => {
        Array.from(document.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('Explain in simple words')
        )?.click();
      });
      await sleep(300);

      const dump = await page.evaluate(() => {
        const sticky = document.querySelector('[data-mobile-sticky-bar="true"]')?.textContent?.replace(/\s+/g, ' ').trim() || '';
        const leakedSummary = document.querySelector('[data-leaked-summary-row="true"] span')?.textContent?.replace(/\s+/g, ' ').trim() || '';
        const headline = document.querySelector('[data-cascade-headline="true"]')?.textContent?.replace(/\s+/g, ' ').trim() || '';
        const statusSection = document.querySelector('[aria-label="Cascade Blast Radius Status"]');
        const chips = Array.from(statusSection?.querySelectorAll('.inline-flex.items-center.gap-1.px-2') || [])
          .map((el) => el.textContent?.replace(/\s+/g, ' ').trim())
          .filter(Boolean);
        const plainBlock = document.querySelector('[data-plain-result-block="true"]')?.innerText?.replace(/\s+/g, ' ').trim() || '';
        const explainHeading = Array.from(document.querySelectorAll('h4, h3, div, span')).find(
          (el) => el.textContent?.trim() === 'Plain-language explanation'
        );
        const explainer = explainHeading?.closest('div.coach-card')?.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim() || '';
        const fixSection = document.querySelector('[aria-label="Fix Panel and Defense Protections"]');
        const bundles = Array.from(fixSection?.querySelectorAll('button') || [])
          .filter((b) => (b.textContent || '').includes('Apply'))
          .map((b) => b.innerText.replace(/\s+/g, ' ').trim());
        const topStepsCard = Array.from(fixSection?.querySelectorAll('h3') || [])
          .find((h) => (h.textContent || '').includes('Top '))
          ?.closest('div.coach-card');
        const topSteps = topStepsCard
          ? Array.from(topStepsCard.querySelectorAll('.font-display, .text-sm.text-\\[\\#1B2540\\]')).map((e) =>
              e.textContent?.replace(/\s+/g, ' ').trim()
            )
          : [];
        const scrollHint = document.querySelector('[data-graph-scroll-hint="true"]')?.textContent?.trim() || '';
        return { sticky, leakedSummary, headline, chips, plainBlock, explainer, bundles, topSteps, scrollHint };
      });

      // Open Emergency card & collect step titles (Step 1, Step 2, ...)
      await page.evaluate(() => {
        Array.from(document.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('Emergency card')
        )?.click();
      });
      await sleep(250);
      const emSteps = await page.evaluate(() => {
        const modal = document.querySelector('[role="dialog"]');
        if (!modal) return [];
        const stepEls = Array.from(modal.querySelectorAll('*')).filter((el) =>
          /^Step \d+$/i.test((el.textContent || '').trim())
        );
        return stepEls.map((el) => {
          const row = el.parentElement?.parentElement || el.parentElement;
          const titleEl = row?.querySelector('h4, .font-display');
          return titleEl?.textContent?.replace(/\s+/g, ' ').trim() || el.textContent?.trim();
        });
      });

      const attackText = [
        dump.sticky,
        dump.leakedSummary,
        dump.headline,
        ...dump.chips,
        dump.plainBlock,
        dump.explainer,
        ...dump.bundles,
        ...dump.topSteps,
        dump.scrollHint,
        aiBarSentence,
        ...emSteps,
      ].filter(Boolean).join('\n');

      scanText(attackText, `Quick demo | ${attack}`);

      mdLines.push(`## Quick demo — \`${attack}\``);
      mdLines.push('');
      mdLines.push(`- **Attack row summary:** ${dump.sticky}${dump.leakedSummary ? ` | ${dump.leakedSummary}` : ''}`);
      mdLines.push(`- **Headline:** ${dump.headline}`);
      mdLines.push(`- **Chips:** ${dump.chips.join(' | ')}`);
      mdLines.push(`- **In plain words:** ${dump.plainBlock}`);
      mdLines.push(`- **Explainer:** ${dump.explainer}`);
      mdLines.push(`- **Bundles:** ${dump.bundles.join(' | ')}`);
      mdLines.push(`- **Top N steps:** ${dump.topSteps.join(' | ')}`);
      mdLines.push(`- **Emergency card step titles (${emSteps.length} steps):** ${emSteps.join(' | ')}`);
      mdLines.push('');
    }

    writeFileSync(path.resolve('docs/TEXT_AUDIT_step16.md'), mdLines.join('\n'), 'utf8');
    console.log('Wrote docs/TEXT_AUDIT_step16.md');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
