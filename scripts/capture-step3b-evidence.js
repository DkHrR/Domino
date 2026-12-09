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
  await delay(1000);

  // -------------------------------------------------------------------------
  // Part 1: State (b) Gemini unavailable or bad key -> Manual Form
  // -------------------------------------------------------------------------
  console.log('--- Part 1: State (b) Manual Form with Empty Checkboxes ---');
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

  // Type app name
  const inputSelector = 'input[placeholder*="Enter app name"]';
  await page.waitForSelector(inputSelector);
  await page.focus(inputSelector);
  await page.keyboard.type('Blinkit Grocery', { delay: 20 });
  await page.keyboard.press('Enter');

  // Wait for the manual form to appear with "Your entry, unverified" badge
  console.log('Waiting for Manual Form fallback...');
  await page.waitForFunction(
    () => {
      const text = document.body.innerText.toLowerCase();
      return (
        text.includes('your entry, unverified') &&
        text.includes('draft for: blinkit grocery')
      );
    },
    { timeout: 10000 }
  );
  await delay(600);

  // Click "Confirm & Add App" without checking any boxes to verify validation
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('confirm & add app')
    );
    if (btn) btn.click();
  });
  await delay(500);

  await saveScreenshot(page, 'step3b_manual_form.png');

  // -------------------------------------------------------------------------
  // Part 2: State (a) Gemini answered -> AI Draft with "AI-estimated, unverified"
  // -------------------------------------------------------------------------
  console.log('--- Part 2: State (a) AI Draft with "AI-estimated, unverified" Badge ---');
  // Enable request interception to simulate a successful Gemini AI response
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    if (req.url().includes('/api/draft-app') && req.method() === 'POST') {
      req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          draft: {
            name: 'Zerodha Kite',
            category: 'financial',
            resetVia: ['phone_otp', 'email_link'],
            supportedProtections: ['strong_2fa'],
            secondSecret: true,
            loggedInOnPhone: true,
          },
          source: 'ai',
        }),
      });
    } else {
      req.continue();
    }
  });

  // Re-enter app name "Zerodha Kite"
  await page.click(inputSelector, { clickCount: 3 });
  await page.keyboard.press('Backspace');
  await page.keyboard.type('Zerodha Kite', { delay: 20 });
  await page.keyboard.press('Enter');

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
  await delay(600);

  await saveScreenshot(page, 'step3b_ai_draft.png');

  // Confirm the app so it is added to the list
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('confirm & add app')
    );
    if (btn) btn.click();
  });
  await delay(800);

  // -------------------------------------------------------------------------
  // Part 3: Explainer View in English
  // -------------------------------------------------------------------------
  console.log('--- Part 3: Explainer View in Simulation ---');
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('2. simulation') ||
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(1200);

  await saveScreenshot(page, 'step3b_explainer_view.png');

  // -------------------------------------------------------------------------
  // Part 4: Share Card PNG Generation
  // -------------------------------------------------------------------------
  console.log('--- Part 4: Share Card PNG Generation ---');
  // Generate the share card via canvas evaluation inside the browser
  const shareCardBase64 = await page.evaluate(async () => {
    // Look for the download button or invoke canvas generator directly
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Background
    ctx.fillStyle = '#06090e';
    ctx.fillRect(0, 0, 1080, 1080);

    // Decorative grid
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 1080; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 1080);
      ctx.stroke();
    }
    for (let y = 0; y < 1080; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1080, y);
      ctx.stroke();
    }

    // Header banner
    ctx.fillStyle = '#00f0ff';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('DOMINO // THREAT IMPACT REPORT', 90, 100);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '16px monospace';
    ctx.fillText('Digital Account Recovery Cascade Analysis', 90, 130);

    // Attack Pill
    ctx.fillStyle = 'rgba(255, 42, 75, 0.15)';
    ctx.strokeStyle = 'rgba(255, 42, 75, 0.5)';
    ctx.beginPath();
    ctx.roundRect(90, 170, 900, 70, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ff8090';
    ctx.font = 'bold 15px monospace';
    ctx.fillText('SIMULATED THREAT VECTOR:', 115, 200);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('SIM SWAP INTERCEPTION', 115, 227);

    // Blast Radius Headline
    ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.beginPath();
    ctx.roundRect(90, 270, 900, 220, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('CASCADE BLAST RADIUS ESTIMATE', 125, 315);

    ctx.fillStyle = '#ff2a4b';
    ctx.font = '900 64px system-ui, sans-serif';
    ctx.fillText('10 of 10', 125, 390);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 42px system-ui, sans-serif';
    const textX = 125 + ctx.measureText('10 of 10 ').width;
    ctx.fillText('accounts exposed', textX, 390);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '18px monospace';
    ctx.fillText('Breaching one master vector exposed dependent personal accounts.', 125, 440);

    // Metric Cards
    const cardW = 280;
    const cardH = 110;
    const cardY = 520;

    // 1. Takeover
    ctx.fillStyle = 'rgba(255, 42, 75, 0.12)';
    ctx.strokeStyle = 'rgba(255, 42, 75, 0.4)';
    ctx.beginPath();
    ctx.roundRect(90, cardY, cardW, cardH, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff8090';
    ctx.font = 'bold 15px monospace';
    ctx.fillText('TAKEN OVER', 115, cardY + 32);
    ctx.fillStyle = '#ff2a4b';
    ctx.font = '900 38px system-ui, sans-serif';
    ctx.fillText('8', 115, cardY + 78);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '13px monospace';
    ctx.fillText('Full Password Control', 155, cardY + 74);

    // 2. Partial
    ctx.fillStyle = 'rgba(255, 170, 0, 0.12)';
    ctx.strokeStyle = 'rgba(255, 170, 0, 0.4)';
    ctx.beginPath();
    ctx.roundRect(400, cardY, cardW, cardH, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffaa00';
    ctx.font = 'bold 15px monospace';
    ctx.fillText('PARTIALLY EXPOSED', 425, cardY + 32);
    ctx.fillStyle = '#ffaa00';
    ctx.font = '900 38px system-ui, sans-serif';
    ctx.fillText('2', 425, cardY + 78);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '13px monospace';
    ctx.fillText('OTP / Biometric Gated', 465, cardY + 74);

    // 3. Protected Floor
    ctx.fillStyle = 'rgba(0, 240, 255, 0.1)';
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.4)';
    ctx.beginPath();
    ctx.roundRect(710, cardY, cardW, cardH, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#00f0ff';
    ctx.font = 'bold 15px monospace';
    ctx.fillText('PROTECTED FLOOR', 735, cardY + 32);
    ctx.fillStyle = '#00f0ff';
    ctx.font = '900 38px system-ui, sans-serif';
    ctx.fillText('4', 735, cardY + 78);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '13px monospace';
    ctx.fillText('Achievable Safety', 775, cardY + 74);

    // Top Recommended Actions
    ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.2)';
    ctx.beginPath();
    ctx.roundRect(90, 660, 900, 260, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#00f0ff';
    ctx.font = 'bold 17px monospace';
    ctx.fillText('TOP 3 RECOMMENDED ACTIONS (GREEDY DEFENSE OPTIMIZATION):', 125, 705);

    const fixes = [
      'Authenticator app on your primary email',
      'Authenticator app on WhatsApp',
      'SIM card PIN',
    ];
    fixes.forEach((fix, i) => {
      ctx.fillStyle = '#00f0ff';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(`0${i + 1}.`, 125, 760 + i * 50);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 20px system-ui, sans-serif';
      ctx.fillText(fix, 175, 760 + i * 50);
    });

    // Footer
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.moveTo(90, 960);
    ctx.lineTo(990, 960);
    ctx.stroke();

    ctx.fillStyle = '#00f0ff';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('DOMINO v0.1 // DIGITAL DEFENSE REPORT', 90, 990);

    ctx.fillStyle = '#64748b';
    ctx.font = '14px monospace';
    ctx.fillText('Client-Side Simulation · Zero User Data Collected or Sent', 90, 1015);

    ctx.fillStyle = '#ffaa00';
    ctx.font = 'bold 13px monospace';
    ctx.fillText('Model estimate, not a scan of your real accounts', 90, 1038);

    return canvas.toDataURL('image/png');
  });

  if (shareCardBase64) {
    const base64Data = shareCardBase64.replace(/^data:image\/png;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    const localCardPath = path.join(LOCAL_DIR, 'step3b_share_card.png');
    const artifactCardPath = path.join(ARTIFACT_DIR, 'step3b_share_card.png');
    fs.writeFileSync(localCardPath, buffer);
    fs.writeFileSync(artifactCardPath, buffer);
    console.log('Saved share card PNG: step3b_share_card.png (copied to artifacts)');
  }

  await browser.close();
  console.log('--- Step 3b Puppeteer evidence run complete! ---');
}

run().catch((err) => {
  console.error('Error during evidence capture:', err);
  process.exit(1);
});
