import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
const LOCAL_DIR = path.resolve('screenshots');

if (!fs.existsSync(LOCAL_DIR)) {
  fs.mkdirSync(LOCAL_DIR, { recursive: true });
}
if (!fs.existsSync(ARTIFACT_DIR)) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
}

async function saveScreenshot(page, filename, options = {}) {
  const localPath = path.join(LOCAL_DIR, filename);
  const artifactPath = path.join(ARTIFACT_DIR, filename);

  await page.screenshot({ path: localPath, ...options });
  fs.copyFileSync(localPath, artifactPath);
  console.log(`Saved screenshot: ${filename} (copied to artifacts)`);
}

async function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  console.log('Launching Chrome from:', CHROME_PATH);
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  page.on('console', (msg) => console.log('PAGE LOG:', msg.text()));

  console.log('Navigating to http://localhost:5173...');
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle2' });
  await delay(1000);

  // Turn AI Mode ON first in Header
  console.log('Toggling AI mode ON in Header...');
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('ai: off')
    );
    if (btn) btn.click();
  });
  await delay(600);

  // ----------------------------------------------------
  // Screenshot (a): Add-an-app draft with AI badge
  // ----------------------------------------------------
  console.log('--- Step 3 (a): Add-an-app draft with AI badge ---');
  // Click "1. Choose Apps" tab
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(800);

  // Click "Add an app I use"
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('add an app i use')
    );
    if (btn) btn.click();
  });
  await delay(600);

  // Type app name into input and press Enter to submit
  const inputSelector = 'input[placeholder*="Enter app name"]';
  await page.waitForSelector(inputSelector);
  await page.focus(inputSelector);
  await page.keyboard.type('Zerodha Kite', { delay: 20 });
  await page.keyboard.press('Enter');

  // Wait for the draft to render with AI badge
  console.log('Waiting for AI draft preview...');
  await page.waitForFunction(
    () => {
      const text = document.body.innerText.toLowerCase();
      return (
        text.includes('ai-estimated, unverified') &&
        text.includes('draft for: zerodha kite')
      );
    },
    { timeout: 10000 }
  );
  await delay(800);

  await saveScreenshot(page, 'step3_a_add_app_draft.png');

  // ----------------------------------------------------
  // Screenshot (b1 & b2): The explainer in English and Hindi
  // ----------------------------------------------------
  console.log('--- Step 3 (b1): Explainer in English ---');
  // Navigate to Simulation view
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('attack simulator')
    );
    if (btn) btn.click();
  });
  await delay(800);

  // Select an attack (Telecom SIM Swap)
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) =>
        b.innerText.toLowerCase().includes('sim swap') ||
        b.innerText.toLowerCase().includes('telecom sim swap')
    );
    if (btn) btn.click();
  });
  await delay(1000);

  // Click "Explain in Simple Words"
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('explain in simple words')
    );
    if (btn) btn.click();
  });

  // Wait for English explanation text to load
  console.log('Waiting for English explanation...');
  await page.waitForFunction(
    () => {
      const el = document.querySelector('p.font-sans');
      return el && el.innerText.length > 50;
    },
    { timeout: 10000 }
  );
  await delay(800);

  await saveScreenshot(page, 'step3_b1_explainer_en.png');

  // Switch to Hindi (हिंदी)
  console.log('--- Step 3 (b2): Explainer in Hindi ---');
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.includes('हिंदी')
    );
    if (btn) btn.click();
  });

  console.log('Waiting for Hindi explanation...');
  await delay(1500);
  await page.waitForFunction(
    () => {
      const el = document.querySelector('p.font-sans');
      return el && el.innerText.length > 30 && /[\u0900-\u097F]/.test(el.innerText);
    },
    { timeout: 10000 }
  );
  await delay(800);

  await saveScreenshot(page, 'step3_b2_explainer_hi.png');

  await browser.close();
  console.log('Phase 1 completed: step3_a_add_app_draft.png, step3_b1_explainer_en.png, step3_b2_explainer_hi.png');
}

run().catch((err) => {
  console.error('Error in capture script:', err);
  process.exit(1);
});
