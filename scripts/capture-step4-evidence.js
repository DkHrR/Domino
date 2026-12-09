import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
const LOCAL_DIR = path.resolve('screenshots');
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';

if (!fs.existsSync(LOCAL_DIR)) fs.mkdirSync(LOCAL_DIR, { recursive: true });
if (!fs.existsSync(ARTIFACT_DIR)) fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

async function saveScreenshot(page, filename) {
  const localPath = path.join(LOCAL_DIR, filename);
  const artifactPath = path.join(ARTIFACT_DIR, filename);
  await page.screenshot({ path: localPath });
  fs.copyFileSync(localPath, artifactPath);
  console.log(`Saved screenshot: ${filename}`);
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function checkGraphGeometry(page, label) {
  const report = await page.evaluate(() => {
    const svg = document.querySelector('section[aria-label="Account Recovery Graph Canvas"] svg');
    if (!svg) return { error: 'No Graph SVG found' };
    const nodes = Array.from(svg.querySelectorAll('.graph-node'));
    const rects = nodes.map((g) => {
      const rectEl = g.querySelector('rect');
      const titleEl = g.querySelectorAll('text')[1];
      const box = rectEl ? rectEl.getBoundingClientRect() : g.getBoundingClientRect();
      const titleBox = titleEl ? titleEl.getBBox() : { width: 0 };
      const titleText = titleEl ? titleEl.textContent || '' : '';
      const attrW = rectEl ? parseFloat(rectEl.getAttribute('width') || '0') : box.width;
      return {
        x: box.left,
        y: box.top,
        w: box.width,
        h: box.height,
        attrW,
        titleText,
        titleWidth: titleBox.width,
      };
    });

    // Check pairwise overlap (using 1px tolerance for subpixel rounding)
    const overlaps = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const xOverlap = a.x + 1 < b.x + b.w && a.x + a.w - 1 > b.x;
        const yOverlap = a.y + 1 < b.y + b.h && a.y + a.h - 1 > b.y;
        if (xOverlap && yOverlap) {
          overlaps.push(`${a.titleText} vs ${b.titleText}`);
        }
      }
    }

    // Check clipped labels (ellipsis or text wider than card inner width)
    const clipped = rects
      .filter((r) => r.titleText.includes('…') || r.titleWidth > r.attrW - 18)
      .map((r) => `${r.titleText} (${Math.round(r.titleWidth)}/${r.attrW - 18})`);

    // Check desktop layout & scroll container
    const scrollContainer = svg.parentElement;
    const graphCard = scrollContainer?.parentElement;
    const fixSection = Array.from(
      document.querySelectorAll('section[aria-label="Fix Panel and Defense Protections"]')
    ).find((el) => el.offsetParent !== null);
    const graphRect = graphCard?.getBoundingClientRect();
    const fixRect = fixSection?.getBoundingClientRect();

    return {
      nodeCount: rects.length,
      overlaps,
      clipped,
      svgWidth: svg.getAttribute('width'),
      svgHeight: svg.getAttribute('height'),
      containerClientH: scrollContainer?.clientHeight,
      containerScrollH: scrollContainer?.scrollHeight,
      containerClientW: scrollContainer?.clientWidth,
      containerScrollW: scrollContainer?.scrollWidth,
      pageScrollH: document.documentElement.scrollHeight,
      pageScrollW: document.documentElement.scrollWidth,
      viewportW: window.innerWidth,
      fixPanelBesideGraph: graphRect && fixRect ? fixRect.left >= graphRect.right - 2 : null,
      fixPanelVisible: fixRect ? fixRect.width > 0 && fixRect.top < window.innerHeight : false,
      fixPanelTop: fixRect ? Math.round(fixRect.top) : null,
    };
  });
  console.log(`[GEOMETRY ${label}]`, JSON.stringify(report));
  return report;
}

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });

  console.log(`Navigating to ${BASE_URL}...`);
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(600);

  // Check tagline copy
  const taglineOk = await page.evaluate(() =>
    document.body.innerText.includes(
      'How one weak link exposes your digital life. A cyber-safety tool for teachers.'
    )
  );
  console.log('Header tagline exact match:', taglineOk);

  // Check no "students" or "school project" anywhere
  const forbiddenMatch = await page.evaluate(() => {
    const txt = document.body.innerText.toLowerCase();
    return txt.includes('students') || txt.includes('school project');
  });
  console.log('Contains "students" or "school project":', forbiddenMatch);

  // ---------------------------------------------------------------------------
  // (a) Teacher preset picker
  // ---------------------------------------------------------------------------
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(500);

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.innerText.trim().toLowerCase() === 'teacher'
    );
    if (btn) btn.click();
  });
  await delay(500);

  await saveScreenshot(page, 'step4_a_teacher_picker.png');

  // ---------------------------------------------------------------------------
  // (b) Teacher preset under email_hacked mid-cascade
  // ---------------------------------------------------------------------------
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(600);

  // Trigger email_hacked and capture right mid-cascade (~360ms into GSAP timeline)
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('breached email')
    );
    if (btn) btn.click();
  });
  await delay(360);
  await saveScreenshot(page, 'step4_b_teacher_email_hacked_mid.png');
  await delay(1000);
  await checkGraphGeometry(page, 'desktop_teacher_email_hacked');

  // ---------------------------------------------------------------------------
  // (c) "Select all" (30 apps) under sim_swap on desktop + verify all 4 attacks
  // ---------------------------------------------------------------------------
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(400);

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('select all')
    );
    if (btn) btn.click();
  });
  await delay(400);

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(600);

  for (const attackLabel of ['sim swap fraud', 'stolen smartphone', 'breached email', 'leaked password']) {
    await page.evaluate((lbl) => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes(lbl)
      );
      if (btn) btn.click();
    }, attackLabel);
    await delay(1400);
    await checkGraphGeometry(page, `desktop_30apps_${attackLabel}`);
  }

  // Click SIM Swap Fraud cleanly for screenshot (c)
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('sim swap fraud')
    );
    if (btn) btn.click();
  });
  await delay(1800);
  await checkGraphGeometry(page, 'desktop_30apps_sim_swap_final');
  await saveScreenshot(page, 'step4_c_select_all_sim_swap_desktop.png');

  // ---------------------------------------------------------------------------
  // (d) "Select all" (30 apps) under sim_swap at 375px
  // ---------------------------------------------------------------------------
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 2 });
  await delay(700);
  await page.evaluate(() => {
    const graphSec = document.querySelector('section[aria-label="Account Recovery Graph Canvas"]');
    if (graphSec) graphSec.scrollIntoView({ block: 'start' });
  });
  await delay(300);
  await checkGraphGeometry(page, 'mobile_375px_30apps_sim_swap');
  await saveScreenshot(page, 'step4_d_select_all_375px.png');

  await browser.close();
  console.log('Step 4 Puppeteer evidence capture completed.');
}

run().catch((err) => {
  console.error('Step 4 capture error:', err);
  process.exit(1);
});
