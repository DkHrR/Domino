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
  await new Promise((r) => setTimeout(r, 600));

  // --------------------------------------------------------------------------
  // (a) Neutral start state on desktop
  // --------------------------------------------------------------------------
  console.log('Capturing (a) Neutral start state on desktop...');
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise((r) => setTimeout(r, 400));
  await saveScreenshot(page, 'evidence_a_neutral_start.png');

  // --------------------------------------------------------------------------
  // (b) Three frames of sim_swap cascade at ~0.3s, 1.0s, and the end
  // --------------------------------------------------------------------------
  console.log('Capturing (b) sim_swap cascade frames...');
  // Click SIM Swap Fraud button
  await clickButtonByText(page, 'SIM Swap Fraud');
  // Wait ~0.3s
  await new Promise((r) => setTimeout(r, 300));
  await saveScreenshot(page, 'evidence_b1_sim_swap_0.3s.png');

  // Frame 2: ~1.0s (wait another 700ms)
  await new Promise((r) => setTimeout(r, 700));
  await saveScreenshot(page, 'evidence_b2_sim_swap_1.0s.png');

  // Frame 3: End of cascade (wait another 1500ms)
  await new Promise((r) => setTimeout(r, 1500));
  await saveScreenshot(page, 'evidence_b3_sim_swap_end.png');

  // --------------------------------------------------------------------------
  // (c) email_hacked after applying separate_email_everywhere bundle,
  //     with Fix panel visible beside graph
  // --------------------------------------------------------------------------
  console.log('Capturing (c) email_hacked after separate_email_everywhere bundle...');
  await clickButtonByText(page, 'Breached Email');
  await new Promise((r) => setTimeout(r, 1200));

  // Find and click "Separate Recovery Email Everywhere" bundle
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const bundleBtn = buttons.find((b) =>
      b.innerText.toLowerCase().includes('separate recovery email everywhere') ||
      b.innerText.toLowerCase().includes('separate secondary recovery email') ||
      (b.innerText.toLowerCase().includes('bundle') && b.innerText.toLowerCase().includes('-5 accounts'))
    );
    if (bundleBtn) bundleBtn.click();
  });
  await new Promise((r) => setTimeout(r, 800));
  await page.evaluate(() => window.scrollTo(0, 80));
  await saveScreenshot(page, 'evidence_c_email_hacked_bundle.png');

  // --------------------------------------------------------------------------
  // (d) phone_stolen with only device_biometric_lock on (doors show "1 of 2 doors closed")
  // --------------------------------------------------------------------------
  console.log('Capturing (d) phone_stolen with only device_biometric_lock on...');
  // Reload page to clear protections cleanly
  await page.goto(url, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 500));

  // Click Stolen Smartphone
  await clickButtonByText(page, 'Stolen Smartphone');
  await new Promise((r) => setTimeout(r, 600));

  // Enable ONLY device_biometric_lock (via Priority #1 in "Fix These First" or toggle)
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    // Find Enable Fix for priority 1 or Biometric Screen Lock
    const lockBtn = buttons.find((b) => {
      const card = b.closest('.rounded-xl');
      return card && card.innerText.toLowerCase().includes('biometric screen lock');
    });
    if (lockBtn) {
      lockBtn.click();
    } else {
      // Fallback: look for the first "Enable Fix" button in greedyTop3
      const enableBtns = buttons.filter((b) => b.innerText.includes('Enable Fix'));
      if (enableBtns.length > 0) enableBtns[0].click();
    }
  });
  await new Promise((r) => setTimeout(r, 800));
  await page.evaluate(() => window.scrollTo(0, 60));
  await saveScreenshot(page, 'evidence_d_phone_stolen_1_of_2_doors.png');

  // --------------------------------------------------------------------------
  // (e) 375px mobile, top of page and a scrolled view
  // --------------------------------------------------------------------------
  console.log('Capturing (e) 375px mobile views...');
  await page.setViewport({
    width: 375,
    height: 812,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise((r) => setTimeout(r, 600));
  await saveScreenshot(page, 'evidence_e1_mobile_375px_top.png');

  // Scrolled view
  await page.evaluate(() => window.scrollTo(0, 480));
  await new Promise((r) => setTimeout(r, 500));
  await saveScreenshot(page, 'evidence_e2_mobile_375px_scrolled.png');

  // --------------------------------------------------------------------------
  // (f) Emergency card exported via Chrome print-to-PDF, first page as an image
  // --------------------------------------------------------------------------
  console.log('Capturing (f) Emergency card PDF & print image...');
  await page.setViewport({
    width: 1440,
    height: 1050,
    deviceScaleFactor: 2,
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise((r) => setTimeout(r, 300));

  // Open emergency card modal
  await clickButtonByText(page, 'Emergency Card');
  await new Promise((r) => setTimeout(r, 600));

  // Export PDF
  const pdfLocalPath = path.join(LOCAL_DIR, 'emergency_recovery_card.pdf');
  const pdfArtifactPath = path.join(ARTIFACT_DIR, 'emergency_recovery_card.pdf');
  await page.pdf({
    path: pdfLocalPath,
    format: 'A4',
    printBackground: true,
    margin: { top: '1.2cm', right: '1.2cm', bottom: '1.2cm', left: '1.2cm' },
  });
  fs.copyFileSync(pdfLocalPath, pdfArtifactPath);
  console.log('Saved emergency_recovery_card.pdf (copied to artifacts)');

  // Emulate print media for first page visual render
  await page.emulateMediaType('print');
  await new Promise((r) => setTimeout(r, 400));
  await saveScreenshot(page, 'evidence_f_emergency_card_print.png');

  await page.emulateMediaType('screen');
  await browser.close();
  console.log('All Step 2b Evidence captured and saved successfully!');
}

run().catch((err) => {
  console.error('Error during evidence capture:', err);
  process.exit(1);
});
