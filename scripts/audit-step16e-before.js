import puppeteer from 'puppeteer-core';

const URL = 'http://localhost:5173';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function launch() {
  return puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
}

async function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function selectPreset(page, presetName) {
  await page.evaluate((name) => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Choose apps')
    );
    btn?.click();
  }, presetName);
  await wait(150);
  await page.evaluate((name) => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent?.includes(name)
    );
    btn?.click();
  }, presetName);
  await wait(150);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Proceed to simulation')
    );
    btn?.click();
  });
  await wait(200);
}

async function selectAttack(page, attackType) {
  await page.evaluate((t) => {
    const btn = document.querySelector(`[data-attack-button="${t}"]`);
    btn?.click();
  }, attackType);
  await wait(250);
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
  await wait(600);
}

async function run() {
  const browser = await launch();
  try {
    const page = await browser.newPage();

    // PART A BEFORE
    for (const vp of [
      { width: 375, height: 812 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewport(vp);
      await page.goto(URL, { waitUntil: 'networkidle0' });
      await toggleAi(page, true);
      const a = await page.evaluate(() => {
        const notice = document.querySelector('[data-ai-panel="true"]');
        const header = document.querySelector('header');
        const attackBar = document.querySelector('[data-attack-button="sim_swap"]')?.closest('section');
        const nr = notice?.getBoundingClientRect();
        const hr = header?.getBoundingClientRect();
        const ar = attackBar?.getBoundingClientRect();
        return {
          noticeText: notice?.textContent?.trim(),
          noticeBottom: nr ? Math.round(nr.bottom) : null,
          headerBottom: hr ? Math.round(hr.bottom) : null,
          attackBarTop: ar ? Math.round(ar.top) : null,
          headerToAttackBarOffset: hr && ar ? Math.round(ar.top - hr.bottom) : null,
        };
      });
      console.log(`[PART A BEFORE @ ${vp.width}x${vp.height}]`, JSON.stringify(a));
    }

    // PART B Step 0 BEFORE
    const widths = [
      { width: 1280, height: 620 },
      { width: 1366, height: 650 },
      { width: 1440, height: 900 },
      { width: 1920, height: 950 },
    ];
    for (const preset of ['Quick demo', 'Teacher']) {
      for (const vp of widths) {
        await page.setViewport(vp);
        await page.goto(URL, { waitUntil: 'networkidle0' });
        if (preset === 'Teacher') await selectPreset(page, 'Teacher');
        for (const atk of ['neutral', 'sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
          if (atk !== 'neutral') {
            await selectAttack(page, atk);
          } else {
            await wait(200);
          }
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
            const parent = wrapper.parentElement;
            const hasLeftFade = !!parent?.querySelector('.bg-gradient-to-r');
            const hasRightFade = !!parent?.querySelector('.bg-gradient-to-l');
            return {
              clientWidth: wrapper.clientWidth,
              scrollWidth: wrapper.scrollWidth,
              marginPx: Math.round(innerRight - maxCardRight),
              showHint,
              hasLeftFade,
              hasRightFade,
            };
          });
          console.log(`[PART B BEFORE ${preset} | ${atk} @ ${vp.width}x${vp.height}]`, JSON.stringify(b));
        }
      }
    }

    // PART C BEFORE
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1920, height: 953 },
    ]) {
      for (const aiOn of [false, true]) {
        for (const atk of ['neutral', 'sim_swap']) {
          await page.setViewport(vp);
          await page.goto(URL, { waitUntil: 'networkidle0' });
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
              return { top: Math.round(r.top), bottom: Math.round(r.bottom), cls: el.className };
            };
            return {
              summary: box(summary),
              plain: box(plain),
              explain: box(explain),
              fix: box(fix),
              graph: box(graph),
            };
          });
          console.log(`[PART C BEFORE ai=${aiOn} | ${atk} @ ${vp.width}x${vp.height}]`, JSON.stringify(c));
        }
      }
    }

    // PART D Step 0 BEFORE
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(URL, { waitUntil: 'networkidle0' });
    await selectAttack(page, 'sim_swap');
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Explain in simple words')
      );
      btn?.click();
    });
    await wait(300);
    const dBefore = await page.evaluate(() => ({
      text: document.querySelector('[data-explainer-text="true"]')?.textContent?.trim(),
      open: Array.from(document.querySelectorAll('h3')).some((h) => h.textContent?.trim() === 'Plain-language explanation'),
    }));
    await page.evaluate(() => {
      const btn = document.querySelector('[data-bundle-button="true"]');
      btn?.click();
    });
    await wait(300);
    const dAfterApply = await page.evaluate(() => {
      const headline = document.querySelector('[aria-label="Cascade Blast Radius Status"] h2')?.textContent?.trim();
      const plain = document.querySelector('[aria-label="In plain words"]')?.textContent?.trim();
      const text = document.querySelector('[data-explainer-text="true"]')?.textContent?.trim();
      const open = Array.from(document.querySelectorAll('h3')).some((h) => h.textContent?.trim() === 'Plain-language explanation');
      return { headline, plainCountSnippet: plain?.slice(0, 160), panelOpen: open, panelText: text };
    });
    console.log('[PART D BEFORE open]', JSON.stringify(dBefore));
    console.log('[PART D BEFORE after +Apply]', JSON.stringify(dAfterApply));

    // PART E BEFORE
    for (const vp of [
      { width: 1920, height: 953 },
      { width: 1440, height: 900 },
    ]) {
      for (const preset of ['Quick demo', 'Select all']) {
        await page.setViewport(vp);
        await page.goto(URL, { waitUntil: 'networkidle0' });
        if (preset === 'Select all') await selectPreset(page, 'Select all');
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
        // Scroll wrapper to bottom, then wheel over graph
        const wheelTest = await page.evaluate(() => {
          const wrapper = document.querySelector('[aria-label="How it spreads graph"]');
          if (!wrapper) return null;
          wrapper.scrollTop = wrapper.scrollHeight;
          const r = wrapper.getBoundingClientRect();
          return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), scrollYBefore: window.scrollY };
        });
        let scrollYAfter = wheelTest?.scrollYBefore ?? 0;
        if (wheelTest) {
          await page.mouse.move(wheelTest.x, wheelTest.y);
          await page.mouse.wheel({ deltaY: 300 });
          await wait(150);
          scrollYAfter = await page.evaluate(() => window.scrollY);
        }
        console.log(`[PART E BEFORE ${preset} | sim_swap @ ${vp.width}x${vp.height}]`, JSON.stringify({ ...e, scrollYBefore: wheelTest?.scrollYBefore, scrollYAfter }));
      }
    }
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
