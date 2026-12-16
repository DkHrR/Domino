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

const PRIVACY_SENTENCE =
  'AI mode is on: the app name you type, the attack type, up to 4 exposed app names, up to 2 suggested step names, the catalogue of app IDs, summary counts and your language choice are sent to an outside AI service.';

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

function scanText(fullText, stateLabel) {
  // Strip allow-listed sentence before scanning for "safe"
  const stripped = fullText.replace(/This does not mean (?:these|your) accounts are safe\.?/gi, '');
  const hits = [];
  const wordRe = /\b(hacked|100%|safe|safer|protected|protects|ensures|saves|wave)\b/gi;
  for (const m of stripped.matchAll(wordRe)) {
    hits.push(m[0]);
  }
  const idRe = /\b[a-z]+_[a-z_]+\b/g;
  for (const m of stripped.matchAll(idRe)) {
    hits.push(m[0]);
  }
  if (stripped.includes('.,')) hits.push('.,');
  if (stripped.includes(' .')) hits.push(' .');
  console.log(`[PART 4 SCAN ${stateLabel}] hits=${JSON.stringify(hits)}`);
  assert(hits.length === 0, `${stateLabel}: forbidden text hits: ${JSON.stringify(hits)}`);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // PART 2 & 3: AI OFF vs AI ON footer, privacy bar, header-to-AttackBar offset, screenshots
    for (const vp of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
      await openPreset(page, vp, 'Quick demo');
      await clickAttack(page, 'sim_swap');
      const offFooter = await page.evaluate(() =>
        document.querySelector('footer')?.innerText.replace(/\s+/g, ' ').trim()
      );
      // Turn AI ON
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('AI: Off')
        );
        btn?.click();
      });
      await sleep(300);
      const aiOnInfo = await page.evaluate(() => {
        const bar = document.querySelector('[data-ai-privacy-bar="true"]');
        const header = document.querySelector('header');
        const attackBar = document.querySelector('[aria-label="Attack Vector Selection"]');
        const footer = document.querySelector('footer');
        const barStyle = bar ? getComputedStyle(bar) : null;
        const barRect = bar ? bar.getBoundingClientRect() : null;
        const headerRect = header ? header.getBoundingClientRect() : null;
        const attackRect = attackBar ? attackBar.getBoundingClientRect() : null;
        return {
          barText: bar?.textContent?.trim() || null,
          barFontSize: barStyle ? parseFloat(barStyle.fontSize) : null,
          barHasCloseBtn: Boolean(bar?.querySelector('button')),
          barTop: barRect ? Math.round(barRect.top) : null,
          barBottom: barRect ? Math.round(barRect.bottom) : null,
          headerBottom: headerRect ? Math.round(headerRect.bottom) : null,
          attackBarTop: attackRect ? Math.round(attackRect.top) : null,
          headerToAttackBarOffset:
            headerRect && attackRect ? Math.round(attackRect.top - headerRect.bottom) : null,
          scrollW: document.documentElement.scrollWidth,
          viewportW: window.innerWidth,
          onFooter: footer?.innerText.replace(/\s+/g, ' ').trim() || null,
        };
      });
      console.log(`[PART 2/3 ${vp.width}x${vp.height}]`, JSON.stringify({ offFooter, ...aiOnInfo }));
      assert(aiOnInfo.barText === PRIVACY_SENTENCE, `${vp.width}: privacy bar text mismatch`);
      assert(aiOnInfo.barFontSize >= 14, `${vp.width}: barFontSize ${aiOnInfo.barFontSize} < 14`);
      assert(!aiOnInfo.barHasCloseBtn, `${vp.width}: privacy bar must not be dismissible`);
      assert(aiOnInfo.barBottom <= vp.height, `${vp.width}: privacy bar not visible without scrolling`);
      assert(aiOnInfo.scrollW <= aiOnInfo.viewportW, `${vp.width}: horizontal overflow`);
      await saveShot(page, `step16b_quick_demo_sim_swap_ai_on_${vp.width}x${vp.height}.png`);
    }

    // 3rd screenshot: Teacher password_leaked collapsed at 375x812 (AI off)
    await openPreset(page, { width: 375, height: 812 }, 'Teacher');
    await clickAttack(page, 'password_leaked');
    await saveShot(page, 'step16b_teacher_password_leaked_collapsed_375x812.png');

    // PART 4: Final text audit at 375x812 for Quick demo and Teacher x 4 attacks
    for (const preset of ['Quick demo', 'Teacher']) {
      for (const attack of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
        await openPreset(page, { width: 375, height: 812 }, preset);
        await clickAttack(page, attack);
        await page.evaluate(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) =>
            (b.textContent || '').includes('Explain in simple words')
          );
          btn?.click();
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
          const bundleSubtitle = fixSection?.querySelector('h3')?.closest('div.flex')?.parentElement?.querySelector('span.text-sm')?.textContent?.trim() || '';
          const bundleEls = Array.from(fixSection?.querySelectorAll('button') || [])
            .filter((b) => (b.textContent || '').includes('Apply'))
            .map((b) => b.innerText.replace(/\s+/g, ' ').trim());
          const topStepsHeading = Array.from(fixSection?.querySelectorAll('h3') || []).find((h) =>
            (h.textContent || '').includes('Top ')
          )?.textContent?.trim() || '';
          const topSteps = Array.from(fixSection?.querySelectorAll('h3') || [])
            .find((h) => (h.textContent || '').includes('Top '))
            ?.closest('div.coach-card')
            ?.querySelectorAll('li, div.font-semibold')
            ? Array.from(
                Array.from(fixSection?.querySelectorAll('h3') || [])
                  .find((h) => (h.textContent || '').includes('Top '))
                  ?.closest('div.coach-card')
                  ?.querySelectorAll('.font-display, .text-sm.text-\\[\\#1B2540\\]') || []
              ).map((e) => e.textContent?.replace(/\s+/g, ' ').trim())
            : [];
          return { sticky, leakedSummary, headline, chips, plainBlock, explainer, bundleSubtitle, bundleEls, topStepsHeading, topSteps };
        });

        let emergencyTitles = [];
        if (preset === 'Quick demo') {
          await page.evaluate(() => {
            const btn = Array.from(document.querySelectorAll('button')).find((b) =>
              (b.textContent || '').includes('Emergency card')
            );
            btn?.click();
          });
          await sleep(250);
          emergencyTitles = await page.evaluate(() => {
            const modal = document.querySelector('[role="dialog"]');
            if (!modal) return [];
            return Array.from(modal.querySelectorAll('h4, .font-display.font-bold')).map((e) =>
              e.textContent?.replace(/\s+/g, ' ').trim()
            );
          });
        }

        console.log(`\n[PART 4 TEXT ${preset} | ${attack}]`);
        console.log(JSON.stringify({ ...dump, emergencyTitles }));

        const combined = [
          dump.sticky,
          dump.leakedSummary,
          dump.headline,
          ...dump.chips,
          dump.plainBlock,
          dump.explainer,
          dump.bundleSubtitle,
          ...dump.bundleEls,
          dump.topStepsHeading,
          ...dump.topSteps,
          ...emergencyTitles,
        ].join(' | ');
        scanText(combined, `${preset} | ${attack}`);
      }
    }

    // Also scan share-card static strings
    const shareCardStatic = [
      'Domino: model result',
      'How one weak link can affect connected accounts',
      'Simulated scenario:',
      'Reach in this model',
      'accounts exposed',
      'One exposed recovery key opened paths to connected personal accounts.',
      'Exposed',
      'Password reset path',
      'PIN is the last barrier',
      'Barrier, not a guarantee',
      'Not reached',
      'In this model',
      'steps that help most',
      "No further steps from this model's list change this result.",
      'No accounts are reached in this model.',
      'Domino · Digital safety coach',
      'This image was made on your device.',
      'Model estimate, not a scan of your real accounts',
    ].join(' | ');
    scanText(shareCardStatic, 'ShareCard static strings');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
