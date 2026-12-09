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

async function saveScreenshot(page, filename) {
  const localPath = path.join(LOCAL_DIR, filename);
  const artifactPath = path.join(ARTIFACT_DIR, filename);

  await page.screenshot({ path: localPath, fullPage: false });
  fs.copyFileSync(localPath, artifactPath);
  console.log(`Saved screenshot: ${filename}`);
}

async function clickButtonByText(page, text) {
  const found = await page.evaluate((btnText) => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const btn = buttons.find((b) => b.innerText.toLowerCase().includes(btnText.toLowerCase()));
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  }, text);

  if (!found) {
    throw new Error(`Button matching "${text}" not found`);
  }
}

async function run() {
  console.log('Launching Chrome from:', CHROME_PATH);
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,1050'],
    defaultViewport: {
      width: 1440,
      height: 1050,
      deviceScaleFactor: 2,
    },
  });

  const page = await browser.newPage();
  const url = 'http://localhost:4173/';
  console.log('Navigating to:', url);
  await page.goto(url, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 800));

  // --------------------------------------------------------------------------
  // (a) App Picker Screenshot
  // --------------------------------------------------------------------------
  console.log('Capturing (a) App Picker...');
  await clickButtonByText(page, '1. Choose Apps');
  await new Promise((r) => setTimeout(r, 600));
  await page.evaluate(() => window.scrollTo(0, 0));
  await saveScreenshot(page, 'domino_01_app_picker.png');

  // --------------------------------------------------------------------------
  // (b) Graph Before Attack / Baseline Setup Screenshot
  // --------------------------------------------------------------------------
  console.log('Capturing (b) Graph before attack...');
  await clickButtonByText(page, '2. Attack Simulator');
  await new Promise((r) => setTimeout(r, 600));
  await page.evaluate(() => window.scrollTo(0, 0));
  await saveScreenshot(page, 'domino_02_graph_before_attack.png');

  // --------------------------------------------------------------------------
  // (c) Mid-Cascade Screenshot (Active cascade with waves & breached paths)
  // --------------------------------------------------------------------------
  console.log('Capturing (c) Mid-Cascade...');
  // Switch to Stolen Smartphone
  await clickButtonByText(page, 'Stolen Smartphone');
  await new Promise((r) => setTimeout(r, 300));
  await page.evaluate(() => window.scrollTo(0, 160)); // focus on headline and graph

  // Replay cascade timeline
  await clickButtonByText(page, 'Replay Domino Wave Timeline');
  await new Promise((r) => setTimeout(r, 220)); // Capture mid-animation
  await saveScreenshot(page, 'domino_03_mid_cascade.png');

  // --------------------------------------------------------------------------
  // (d) After Enabling a Bundle Screenshot
  // --------------------------------------------------------------------------
  console.log('Capturing (d) After enabling a bundle...');
  await new Promise((r) => setTimeout(r, 1200)); // Let animation settle
  // For phone_stolen, click "Phone Theft Basics" bundle
  try {
    await clickButtonByText(page, 'APPLY BUNDLE');
    await new Promise((r) => setTimeout(r, 800));
  } catch (e) {
    console.log('Bundle already enabled');
  }
  await page.evaluate(() => window.scrollTo(0, 80));
  await saveScreenshot(page, 'domino_04_after_bundle.png');

  // --------------------------------------------------------------------------
  // (e) Emergency Action Card Screenshot
  // --------------------------------------------------------------------------
  console.log('Capturing (e) Emergency Card...');
  await clickButtonByText(page, 'Emergency Card');
  await new Promise((r) => setTimeout(r, 800));
  await page.evaluate(() => {
    const modal = document.querySelector('.overflow-y-auto');
    if (modal) modal.scrollTop = 0;
  });
  await saveScreenshot(page, 'domino_05_emergency_card.png');

  await browser.close();
  console.log('All 5 screenshots updated successfully!');
}

run().catch((err) => {
  console.error('Error capturing screenshots:', err);
  process.exit(1);
});
