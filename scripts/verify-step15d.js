import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
const LOCAL_DIR = path.resolve('screenshots');
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

if (!fs.existsSync(LOCAL_DIR)) fs.mkdirSync(LOCAL_DIR, { recursive: true });
if (!fs.existsSync(ARTIFACT_DIR)) fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

async function saveViewportScreenshot(page, filename) {
  const localPath = path.join(LOCAL_DIR, filename);
  const artifactPath = path.join(ARTIFACT_DIR, filename);
  await page.screenshot({ path: localPath, fullPage: false });
  fs.copyFileSync(localPath, artifactPath);
  console.log(`Saved PNG: ${localPath}`);
}

async function selectPreset(page, presetText) {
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
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.innerText || '').toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(350);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();

    // ITEM 5: Phone order (375x812, Quick demo + Sim swap fraud)
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(300);

    // Click Sim swap fraud via real user click (not scrollIntoView)
    await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((b) => b.offsetParent !== null);
      if (el) el.click();
    });
    const scrollImmediately = await page.evaluate(() => window.scrollY);
    await delay(1000);
    const scrollAfter1s = await page.evaluate(() => window.scrollY);

    await saveViewportScreenshot(page, 'step15d_quick_demo_sim_swap_mobile_immediate_375x812.png');

    const measureMobileTops = async () => page.evaluate(() => {
      const hl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((e) => e.offsetParent !== null);
      const atkBtns = ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked'].map((t) => {
        const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((b) => b.offsetParent !== null);
        return { type: t, top: el ? Math.round(el.getBoundingClientRect().top) : null };
      });
      const firstCard = Array.from(document.querySelectorAll('svg:has(.graph-node) .graph-node')).find(
        (e) => e.getBoundingClientRect().height > 0
      );
      const bundlesHeading = Array.from(document.querySelectorAll('h3')).find(
        (h) => h.offsetParent !== null && (h.textContent || '').includes('Quick protection bundles')
      );
      const topStepsHeading = Array.from(document.querySelectorAll('h3')).find(
        (h) => h.offsetParent !== null && (h.textContent || '').includes('steps to take first')
      );
      return {
        scrollY: Math.round(window.scrollY),
        docHeight: document.documentElement.scrollHeight,
        resultHeadlineTop: hl ? Math.round(hl.getBoundingClientRect().top) : null,
        attackButtons: atkBtns,
        firstGraphCardTop: firstCard ? Math.round(firstCard.getBoundingClientRect().top) : null,
        quickProtectionBundlesTop: bundlesHeading ? Math.round(bundlesHeading.getBoundingClientRect().top) : null,
        topStepsHeadingTop: topStepsHeading ? Math.round(topStepsHeading.getBoundingClientRect().top) : null,
      };
    });

    const afterClickMetrics = await measureMobileTops();
    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(150);
    const atZeroMetrics = await measureMobileTops();

    console.log('[ITEM 5 PHONE ORDER]', JSON.stringify({ scrollImmediately, scrollAfter1s, afterClickMetrics, atZeroMetrics }));

    // EVIDENCE 2: Bundle row with new arrow at 1440x900
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await delay(300);
    await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((b) => b.offsetParent !== null);
      if (el) el.click();
    });
    await delay(700);
    await saveViewportScreenshot(page, 'step15d_bundle_new_arrow_1440x900.png');

    // ITEM 6: password_leaked defaults on Quick demo and Teacher at 375x812 and 1440x900
    for (const preset of ['Quick demo', 'Teacher']) {
      for (const vp of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
        await page.setViewport(vp);
        await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
        await delay(250);
        if (preset === 'Teacher') await selectPreset(page, 'Teacher');

        await page.evaluate(() => {
          const el = Array.from(document.querySelectorAll('[data-attack-button="password_leaked"]')).find((b) => b.offsetParent !== null);
          if (el) el.click();
        });
        await delay(700);

        if (preset === 'Quick demo' && vp.width === 375) {
          await page.evaluate(() => {
            const el = Array.from(document.querySelectorAll('[data-attack-button="password_leaked"]')).find((b) => b.offsetParent !== null);
            if (el) el.scrollIntoView({ block: 'center' });
          });
          await delay(200);
          await saveViewportScreenshot(page, 'step15d_quick_demo_password_leaked_375x812.png');
        }

        const plDetails = await page.evaluate(() => {
          // Look inside the AttackBar container (parent of data-attack-button)
          const btn = Array.from(document.querySelectorAll('[data-attack-button="password_leaked"]')).find((b) => b.offsetParent !== null);
          const bar = btn?.closest('section, .coach-card, div.space-y-3, div.space-y-2')?.parentElement || btn?.parentElement?.parentElement;
          const barText = (bar?.innerText || '').replace(/\s+\n/g, '\n').trim();
          const selectEl = bar?.querySelector('select');
          const selectVal = selectEl ? selectEl.value : null;
          const selectOptions = selectEl ? Array.from(selectEl.options).map((o) => `${o.value}:${o.text}`) : [];
          const reusedButtons = Array.from(bar?.querySelectorAll('button') || [])
            .filter((b) => !b.hasAttribute('data-attack-button') && !(b.textContent || '').includes('Replay'))
            .map((b) => ({
              text: (b.textContent || '').trim(),
              ariaPressed: b.getAttribute('aria-pressed'),
              activeClass: b.className.includes('0F6E8C') || b.className.includes('9E2118') || b.className.includes('FEF0EE'),
            }));
          return { barText, selectVal, selectOptions, reusedButtons };
        });
        console.log(`[ITEM 6 ${preset} @ ${vp.width}x${vp.height}]`, JSON.stringify(plDetails));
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
