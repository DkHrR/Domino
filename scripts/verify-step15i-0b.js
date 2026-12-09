import puppeteer from 'puppeteer-core';
import { existsSync } from 'fs';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No Chrome/Edge binary found');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runForViewport(browser, viewport) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.goto('http://localhost:3001', { waitUntil: 'networkidle0' });
  await sleep(300);

  // Click Quick demo -> Proceed to simulation if on picker, or if already on simulator, proceed
  const clickedQuick = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const q = btns.find((b) => b.textContent?.includes('Quick demo'));
    if (q) { q.click(); return true; }
    return false;
  });
  await sleep(150);
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const p = btns.find((b) => b.textContent?.includes('Proceed to simulation'));
    if (p) p.click();
  });
  await sleep(300);

  async function clickButtonByText(txt) {
    const ok = await page.evaluate((t) => {
      const btns = Array.from(document.querySelectorAll('button'));
      const b = btns.find((el) => el.textContent?.includes(t));
      if (b) { b.click(); return true; }
      return false;
    }, txt);
    if (!ok) throw new Error(`Button not found: ${txt}`);
  }

  async function readExplanationState() {
    return page.evaluate(() => {
      const heading = Array.from(document.querySelectorAll('h4, h3, div, span')).find(
        (el) => el.textContent?.trim() === 'Plain-language explanation'
      );
      if (!heading) return { open: false, text: null };
      const panel = heading.closest('div.coach-card');
      const p = panel?.querySelector('p');
      return { open: true, text: p?.textContent?.trim() || '' };
    });
  }

  // Test 1: sim_swap -> Explain -> read -> email_hacked
  await clickButtonByText('Sim swap fraud');
  await sleep(400);
  await clickButtonByText('Explain in simple words');
  await sleep(400);
  const afterSimExplain = await readExplanationState();

  await clickButtonByText('Breached email');
  await sleep(400);
  const afterEmailSwitch = await readExplanationState();

  // Test 2: sim_swap -> Explain -> password_leaked
  await clickButtonByText('Sim swap fraud');
  await sleep(400);
  await clickButtonByText('Explain in simple words');
  await sleep(400);
  await clickButtonByText('Leaked password');
  await sleep(400);
  const afterPasswordSwitch = await readExplanationState();

  // Test 3: language buttons (if panel is open, or re-open on sim_swap and click हिंदी / मराठी)
  await clickButtonByText('Sim swap fraud');
  await sleep(400);
  await clickButtonByText('Explain in simple words');
  await sleep(400);
  const enState = await readExplanationState();
  await clickButtonByText('हिंदी');
  await sleep(400);
  const hiState = await readExplanationState();
  await clickButtonByText('मराठी');
  await sleep(400);
  const mrState = await readExplanationState();
  await clickButtonByText('English');
  await sleep(400);
  const backEnState = await readExplanationState();

  console.log(`[0b ${viewport.width}x${viewport.height}] clickedQuick=${clickedQuick}`);
  console.log(`  1. sim_swap Explain open=${afterSimExplain.open} text=${JSON.stringify(afterSimExplain.text?.slice(0, 90))}`);
  console.log(`     -> after email_hacked: open=${afterEmailSwitch.open} sameAsSim=${afterEmailSwitch.text === afterSimExplain.text} text=${JSON.stringify(afterEmailSwitch.text?.slice(0, 90))}`);
  console.log(`  2. -> after password_leaked: open=${afterPasswordSwitch.open} text=${JSON.stringify(afterPasswordSwitch.text?.slice(0, 90))}`);
  console.log(`  3. lang en open=${enState.open} text=${JSON.stringify(enState.text?.slice(0, 60))}`);
  console.log(`     lang hi open=${hiState.open} text=${JSON.stringify(hiState.text?.slice(0, 60))}`);
  console.log(`     lang mr open=${mrState.open} text=${JSON.stringify(mrState.text?.slice(0, 60))}`);
  console.log(`     lang en2 open=${backEnState.open} text=${JSON.stringify(backEnState.text?.slice(0, 60))}`);

  await page.close();
}

const browser = await puppeteer.launch({ executablePath, headless: true });
try {
  await runForViewport(browser, { width: 375, height: 812 });
  await runForViewport(browser, { width: 1440, height: 900 });
} finally {
  await browser.close();
}
