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

  console.log('Navigating to http://localhost:5173 with proxy server STOPPED...');
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle2' });
  await delay(1000);

  // Turn AI Mode ON in Header
  console.log('Toggling AI mode ON in Header...');
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.offsetParent !== null && b.innerText.toLowerCase().includes('ai: off')
    );
    if (btn) btn.click();
  });
  await delay(600);

  // Select an attack (SIM Swap Fraud)
  console.log('Selecting SIM Swap Fraud attack...');
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.offsetParent !== null && b.innerText.toLowerCase().includes('sim swap fraud')
    );
    if (btn) btn.click();
  });
  await delay(1200);

  // Click visible "Explain in Simple Words"
  console.log('Clicking visible "Explain in Simple Words" with proxy down...');
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.offsetParent !== null && b.innerText.toLowerCase().includes('explain in simple words')
    );
    if (btn) btn.click();
  });

  // Wait for the fallback explanation text and note to appear
  console.log('Waiting for fallback notice: "AI unavailable, showing built-in text"...');
  await page.waitForFunction(
    () => {
      const text = document.body.innerText.toLowerCase();
      return text.includes('ai unavailable, showing built-in text');
    },
    { timeout: 10000 }
  );
  await delay(1000);

  await saveScreenshot(page, 'step3_c_fallback_server_stopped.png');

  await browser.close();
  console.log('Successfully captured: step3_c_fallback_server_stopped.png');
}

run().catch((err) => {
  console.error('Error running fallback capture script:', err);
  process.exit(1);
});
