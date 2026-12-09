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

async function selectPreset(page, presetName) {
  if (presetName === 'Quick demo') return;
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Choose apps')
    );
    btn?.click();
  });
  await sleep(150);
  await page.evaluate((name) => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(name)
    );
    btn?.click();
  }, presetName);
  await sleep(150);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Proceed to simulation')
    );
    btn?.click();
  });
  await sleep(250);
}

async function selectAttack(page, attackType) {
  await page.evaluate((t) => {
    const btn = document.querySelector(`[data-attack-button="${t}"]`);
    btn?.click();
  }, attackType);
  await sleep(750);
}

async function toggleAi(page, turnOn) {
  await page.evaluate((on) => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      /\bAI:\s*(On|Off)\b/.test(b.textContent || '')
    );
    if (!btn) return;
    const isCurrentlyOn = (btn.textContent || '').includes('AI: On');
    if (isCurrentlyOn !== on) btn.click();
  }, turnOn);
  await sleep(500);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // PART A AFTER
    for (const vp of [
      { width: 375, height: 812 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewport(vp);
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      await toggleAi(page, true);
      const a = await page.evaluate(() => {
        const notice = document.querySelector('[data-ai-panel="true"]');
        const header = document.querySelector('header');
        const attackBar = document.querySelector('[data-attack-button="sim_swap"]')?.closest('section');
        const nr = notice?.getBoundingClientRect();
        const hr = header?.getBoundingClientRect();
        const ar = attackBar?.getBoundingClientRect();
        const isDetails = Boolean(notice?.querySelector('[data-ai-details="true"]'));
        return {
          noticeText: notice?.textContent?.trim(),
          isDetails,
          noticeBottom: nr ? Math.round(nr.bottom) : null,
          headerBottom: hr ? Math.round(hr.bottom) : null,
          attackBarTop: ar ? Math.round(ar.top) : null,
          headerToAttackBarOffset: hr && ar ? Math.round(ar.top - hr.bottom) : null,
          hasOverclaim: document.body.innerText.includes('No personal data or passwords are ever shared.'),
        };
      });
      console.log(`[PART A AFTER @ ${vp.width}x${vp.height}]`, JSON.stringify(a));
      assert(!a.hasOverclaim, `Overclaim text still present @ ${vp.width}`);
      if (!a.isDetails) {
        assert(
          a.noticeText && !a.noticeText.includes('AI mode is on:'),
          `Top notice repeated AI_PRIVACY_SENTENCE @ ${vp.width}: ${a.noticeText}`
        );
      }
    }

    // PART B AFTER
    const widths = [
      { width: 1280, height: 620 },
      { width: 1366, height: 650 },
      { width: 1440, height: 900 },
      { width: 1920, height: 950 },
    ];
    for (const preset of ['Quick demo', 'Teacher']) {
      for (const vp of widths) {
        await page.setViewport(vp);
        await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
        await selectPreset(page, preset);
        for (const atk of ['neutral', 'sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
          if (atk !== 'neutral') await selectAttack(page, atk);
          else await sleep(250);
          const b = await page.evaluate(() => {
            const wrapper = document.querySelector('[aria-label="How it spreads graph"]');
            if (!wrapper) return null;
            const wr = wrapper.getBoundingClientRect();
            const cs = getComputedStyle(wrapper);
            const innerRight = wr.left + wrapper.clientWidth - parseFloat(cs.paddingRight);
            const cards = Array.from(wrapper.querySelectorAll('svg g[role="button"] rect'));
            let maxCardRight = -Infinity;
            for (const c of cards) {
              const r = c.getBoundingClientRect();
              if (r.right > maxCardRight) maxCardRight = r.right;
            }
            const showHint = !!document.querySelector('[data-graph-scroll-hint="true"]');
            const hasLeftFade = !!document.querySelector('[data-graph-fade-left="true"]');
            const hasRightFade = !!document.querySelector('[data-graph-fade-right="true"]');
            return {
              clientWidth: wrapper.clientWidth,
              scrollWidth: wrapper.scrollWidth,
              marginPx: Math.round(innerRight - maxCardRight),
              showHint,
              hasLeftFade,
              hasRightFade,
            };
          });
          console.log(`[PART B AFTER ${preset} | ${atk} @ ${vp.width}x${vp.height}]`, JSON.stringify(b));
          assert(b.scrollWidth <= b.clientWidth, `Part B overflow ${preset} ${atk} @ ${vp.width}`);
          assert(b.marginPx >= 12, `Part B margin ${b.marginPx} < 12 on ${preset} ${atk} @ ${vp.width}`);
          assert(!b.showHint && !b.hasLeftFade && !b.hasRightFade, `Part B hint/fade on ${preset} ${atk} @ ${vp.width}`);
        }
      }
    }

    // PART C AFTER
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1920, height: 953 },
    ]) {
      for (const aiOn of [false, true]) {
        for (const atk of ['neutral', 'sim_swap']) {
          await page.setViewport(vp);
          await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
          await toggleAi(page, aiOn);
          if (atk !== 'neutral') await selectAttack(page, atk);
          const c = await page.evaluate(() => {
            const summary = document.querySelector('[aria-label="Cascade Blast Radius Status"]');
            const plain = document.querySelector('[aria-label="In plain words"]');
            const explain = document.querySelector('[aria-label="Explain and share actions"]');
            const fix = document.querySelector('[aria-label="Fix Panel and Defense Protections"]');
            const graph = document.querySelector('[aria-label="Account Recovery Graph Canvas"]')?.parentElement;
            const box = (el) => {
              if (!el) return null;
              const r = el.getBoundingClientRect();
              return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
            };
            return {
              summary: box(summary),
              plain: box(plain),
              explain: box(explain),
              fix: box(fix),
              graph: box(graph),
            };
          });
          console.log(`[PART C AFTER ai=${aiOn} | ${atk} @ ${vp.width}x${vp.height}]`, JSON.stringify(c));
          if (atk === 'neutral') {
            assert(c.fix.top - c.summary.bottom <= 20, `Neutral gap still large: ${c.fix.top - c.summary.bottom}`);
          }
        }
      }
    }

    // PART D & F AFTER
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await selectAttack(page, 'sim_swap');
    await page.evaluate(() => {
      Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Explain in simple words'))?.click();
    });
    await sleep(300);
    const langsVisible = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button')).map((b) => b.textContent?.trim());
      return {
        english: btns.includes('English'),
        hindi: btns.includes('हिंदी'),
        marathi: btns.includes('मराठी'),
      };
    });
    console.log('[PART F AFTER languages]', JSON.stringify(langsVisible));
    assert(langsVisible.english && !langsVisible.hindi && !langsVisible.marathi, 'Hindi/Marathi should be hidden by default');

    // Switch language -> stays open
    await page.evaluate(() => {
      Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'English')?.click();
    });
    await sleep(250);
    const openAfterLang = await page.evaluate(() =>
      Array.from(document.querySelectorAll('h3')).some((h) => h.textContent?.trim() === 'Plain-language explanation')
    );
    assert(openAfterLang, 'Panel should stay open after clicking language');

    // Apply first bundle -> panel closed, In plain words updated
    await page.evaluate(() => {
      document.querySelector('[data-bundle-button="true"]')?.click();
    });
    await sleep(300);
    const dAfterApply = await page.evaluate(() => {
      const headline = document.querySelector('[aria-label="Cascade Blast Radius Status"] h2')?.textContent?.trim();
      const plain = document.querySelector('[aria-label="In plain words"]')?.textContent?.trim();
      const open = Array.from(document.querySelectorAll('h3')).some((h) => h.textContent?.trim() === 'Plain-language explanation');
      return { headline, plainCountSnippet: plain?.slice(0, 160), panelOpen: open };
    });
    console.log('[PART D AFTER +Apply]', JSON.stringify(dAfterApply));
    assert(!dAfterApply.panelOpen, 'Explain panel should close on +Apply');
    assert(dAfterApply.plainCountSnippet?.includes('3 of these 10'), 'In plain words should show 3 of these 10');

    // Open -> toggle one individual setting -> panel closed
    await page.evaluate(() => {
      Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Explain in simple words'))?.click();
    });
    await sleep(300);
    await page.evaluate(() => {
      Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('All individual settings'))?.click();
    });
    await sleep(150);
    await page.evaluate(() => {
      const toggleBtn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Off' || b.textContent?.trim() === 'On'
      );
      toggleBtn?.click();
    });
    await sleep(250);
    const openAfterToggle = await page.evaluate(() =>
      Array.from(document.querySelectorAll('h3')).some((h) => h.textContent?.trim() === 'Plain-language explanation')
    );
    console.log('[PART D AFTER single toggle open]', openAfterToggle);
    assert(!openAfterToggle, 'Explain panel should close on individual protection toggle');

    // PART E AFTER
    for (const vp of [
      { width: 1920, height: 953 },
      { width: 1440, height: 900 },
    ]) {
      for (const preset of ['Quick demo', 'Select all']) {
        await page.setViewport(vp);
        await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
        await selectPreset(page, preset);
        await selectAttack(page, 'sim_swap');
        const e = await page.evaluate(() => {
          const wrapper = document.querySelector('[aria-label="How it spreads graph"]');
          if (!wrapper) return null;
          const cs = getComputedStyle(wrapper);
          return {
            maxHeight: cs.maxHeight,
            overflowX: cs.overflowX,
            overflowY: cs.overflowY,
            clientHeight: wrapper.clientHeight,
            scrollHeight: wrapper.scrollHeight,
            hasVertScrollbar: wrapper.scrollHeight > wrapper.clientHeight,
          };
        });
        const wheelTest = await page.evaluate(() => {
          const wrapper = document.querySelector('[aria-label="How it spreads graph"]');
          if (!wrapper) return null;
          const r = wrapper.getBoundingClientRect();
          return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + Math.min(r.height / 2, 200)), scrollYBefore: window.scrollY };
        });
        let scrollYAfter = wheelTest?.scrollYBefore ?? 0;
        if (wheelTest) {
          await page.mouse.move(wheelTest.x, wheelTest.y);
          await page.mouse.wheel({ deltaY: 400 });
          await sleep(300);
          scrollYAfter = await page.evaluate(() => window.scrollY);
        }
        console.log(`[PART E AFTER ${preset} | sim_swap @ ${vp.width}x${vp.height}]`, JSON.stringify({ ...e, scrollYBefore: wheelTest?.scrollYBefore, scrollYAfter }));
        assert(!e.hasVertScrollbar, `Expected no inner vertical scrollbar for ${preset} @ ${vp.width}`);
        assert(scrollYAfter > wheelTest.scrollYBefore, `Expected page wheel scroll for ${preset} @ ${vp.width}`);
      }
    }

    // PART G SCREENSHOTS
    await page.setViewport({ width: 1920, height: 953 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await toggleAi(page, true);
    await saveShot(page, 'step16e_1920x953_quick_demo_neutral_ai_on.png');

    await toggleAi(page, false);
    await saveShot(page, 'step16e_1920x953_quick_demo_neutral_ai_off.png');

    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await selectPreset(page, 'Teacher');
    await saveShot(page, 'step16e_1440x900_teacher_neutral.png');

    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await selectAttack(page, 'sim_swap');
    await saveShot(page, 'step16e_1440x900_quick_demo_sim_swap.png');

    await page.evaluate(() => {
      Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Explain in simple words'))?.click();
    });
    await sleep(300);
    await page.evaluate(() => {
      document.querySelector('[data-bundle-button="true"]')?.click();
    });
    await sleep(350);
    await saveShot(page, 'step16e_1440x900_quick_demo_sim_swap_applied.png');

    console.log('STEP 16e VERIFICATION PASSED');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
