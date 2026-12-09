import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
import { existsSync, mkdirSync, copyFileSync, readdirSync, readFileSync, rmSync, statSync } from 'fs';
import path from 'path';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No Chrome/Edge binary found');

const PORT = 3001;
const BASE_URL = `http://localhost:${PORT}`;
const LOCAL_DIR = path.resolve('screenshots');
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
const DL_DIR = path.resolve('screenshots', '_tmp_step17_dl');
mkdirSync(LOCAL_DIR, { recursive: true });
mkdirSync(ARTIFACT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
};

async function startOfflineServer() {
  const proc = spawn(process.execPath, ['server/index.js', '--offline'], {
    env: { ...process.env, PORT: String(PORT), DOMINO_OFFLINE: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Offline server startup timeout')), 10000);
    proc.stdout.on('data', (d) => {
      if (d.toString().includes('listening on')) {
        clearTimeout(timeout);
        resolve();
      }
    });
    proc.stderr.on('data', (d) => {
      // ignore non-fatal stderr unless it exits
    });
    proc.on('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Offline server exited early with code ${code}`));
    });
  });
  return proc;
}

async function saveShot(page, name) {
  const localPath = path.join(LOCAL_DIR, name);
  const artPath = path.join(ARTIFACT_DIR, name);
  await page.screenshot({ path: localPath, fullPage: false });
  copyFileSync(localPath, artPath);
  console.log(`Saved PNG: ${localPath}`);
}

async function waitForStableHeadline(page, prevHeadline, maxWaitMs = 2000) {
  const t0 = Date.now();
  let last = '';
  let stableSince = Date.now();
  while (Date.now() - t0 < maxWaitMs) {
    const cur = await page.evaluate(
      () => document.querySelector('[data-cascade-headline="true"]')?.textContent?.replace(/\s+/g, ' ').trim() || ''
    );
    if (cur !== last) {
      last = cur;
      stableSince = Date.now();
    } else if (cur !== prevHeadline && Date.now() - stableSince >= 120) {
      return { headline: cur, ms: Date.now() - t0 };
    }
    await sleep(30);
  }
  return { headline: last, ms: Date.now() - t0 };
}

async function readHeadline(page) {
  return page.evaluate(
    () => document.querySelector('[data-cascade-headline="true"]')?.textContent?.replace(/\s+/g, ' ').trim() || ''
  );
}

async function clickAttackAndTime(page, type) {
  const prev = await readHeadline(page);
  const t0 = Date.now();
  await page.evaluate((t) => {
    const el = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find(
      (b) => b.offsetParent !== null
    );
    if (!el) throw new Error(`Attack button ${t} not found`);
    el.click();
  }, type);
  const res = await waitForStableHeadline(page, prev);
  return { headline: res.headline, ms: Date.now() - t0 };
}

async function runQuickDemoPath(browser, viewport, runIndex, saveShots) {
  const page = await browser.newPage();
  const nonLocalRequests = [];
  const consoleIssues = [];
  const pageErrors = [];

  page.on('request', (req) => {
    const u = req.url();
    if (!u.startsWith('http://localhost') && !u.startsWith('http://127.0.0.1') && !u.startsWith('data:') && !u.startsWith('blob:')) {
      nonLocalRequests.push(u);
    }
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      consoleIssues.push(`${msg.type()}: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  rmSync(DL_DIR, { recursive: true, force: true });
  mkdirSync(DL_DIR, { recursive: true });
  const cdp = await page.createCDPSession();
  await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL_DIR });

  await page.setViewport(viewport);
  await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
  await sleep(250);

  // Set page offline WITHOUT reloading
  await page.setOfflineMode(true);

  const pathStart = Date.now();
  const timings = {};

  // 1. Neutral state
  const neutralBtns = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-attack-button]'))
      .filter((b) => b.offsetParent !== null)
      .map((b) => b.textContent?.replace(/\s+/g, ' ').trim())
  );
  assert(neutralBtns.length === 4, `Expected 4 attack buttons, got ${neutralBtns.length}`);
  if (saveShots) await saveShot(page, `step17_neutral_${viewport.width}x${viewport.height}.png`);

  // 2. Click Sim swap fraud
  const simRes = await clickAttackAndTime(page, 'sim_swap');
  timings.sim_swap = simRes.ms;
  assert(simRes.headline === '10 of these 10 accounts exposed', `sim_swap headline: ${simRes.headline}`);
  const step2Info = await page.evaluate(() => {
    const plain = document.querySelector('[data-plain-result-block="true"]')?.innerText?.replace(/\s+/g, ' ').trim() || '';
    const firstBundle = document.querySelector('[data-bundle-button="true"]');
    const bundleName = firstBundle?.querySelector('h4')?.textContent?.trim() || '';
    const bundlePill = firstBundle?.querySelector('span.rounded-full')?.textContent?.replace(/\s+/g, ' ').trim() || '';
    const bundleArrow = firstBundle?.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim() || '';
    return { plain, bundleName, bundlePill, bundleArrow };
  });
  assert(step2Info.bundleName === 'Strong 2FA Everywhere', `bundleName: ${step2Info.bundleName}`);
  assert(step2Info.bundleArrow.includes('10 → 3 exposed'), `bundleArrow: ${step2Info.bundleArrow}`);
  if (saveShots) await saveShot(page, `step17_sim_swap_${viewport.width}x${viewport.height}.png`);

  // 3. Click + Apply on first bundle
  const beforeApplyHeadline = simRes.headline;
  const tApply0 = Date.now();
  await page.evaluate(() => {
    document.querySelector('[data-bundle-button="true"]')?.click();
  });
  const applyRes = await waitForStableHeadline(page, beforeApplyHeadline);
  timings.apply_bundle = Date.now() - tApply0;
  assert(applyRes.headline === '3 of these 10 accounts exposed', `after apply headline: ${applyRes.headline}`);
  if (saveShots) await saveShot(page, `step17_sim_swap_applied_${viewport.width}x${viewport.height}.png`);

  // Un-apply enabled protections via "All individual settings" so steps 4-8 run on baseline
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('All individual settings'))?.click();
  });
  await sleep(150);
  await page.evaluate(() => {
    const onBtns = Array.from(document.querySelectorAll('button')).filter((b) => b.textContent?.trim() === 'On');
    for (const b of onBtns) b.click();
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('All individual settings'))?.click();
  });
  await waitForStableHeadline(page, applyRes.headline);

  // 4. Emergency card (Escape + close button)
  const tEm0 = Date.now();
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Emergency card'))?.click();
  });
  await sleep(200);
  const emSim = await page.evaluate(() => {
    const modal = document.querySelector('[role="dialog"]');
    const stepEls = Array.from(modal?.querySelectorAll('*') || []).filter((el) =>
      /^Step \d+$/i.test((el.textContent || '').trim())
    );
    const titles = stepEls.map((el) => {
      const row = el.parentElement?.parentElement || el.parentElement;
      return row?.querySelector('h4, .font-display')?.textContent?.replace(/\s+/g, ' ').trim() || '';
    });
    return { count: stepEls.length, first3: titles.slice(0, 3) };
  });
  timings.emergency_card = Date.now() - tEm0;
  assert(emSim.count === 12, `Expected 12 emergency steps for sim_swap, got ${emSim.count}`);
  if (saveShots) await saveShot(page, `step17_emergency_card_${viewport.width}x${viewport.height}.png`);

  // Close with Escape, reopen, close with button
  await page.keyboard.press('Escape');
  await sleep(150);
  const closedByEsc = await page.evaluate(() => !document.querySelector('[role="dialog"]'));
  assert(closedByEsc, 'Emergency card did not close on Escape');

  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Emergency card'))?.click();
  });
  await sleep(150);
  await page.evaluate(() => {
    document.querySelector('[aria-label="Close emergency card"]')?.click();
  });
  await sleep(150);
  const closedByBtn = await page.evaluate(() => !document.querySelector('[role="dialog"]'));
  assert(closedByBtn, 'Emergency card did not close on Close button');

  // 5. Stolen phone
  const stolenRes = await clickAttackAndTime(page, 'phone_stolen');
  timings.phone_stolen = stolenRes.ms;
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Emergency card'))?.click();
  });
  await sleep(200);
  const emStolenCount = await page.evaluate(() => {
    const modal = document.querySelector('[role="dialog"]');
    return Array.from(modal?.querySelectorAll('*') || []).filter((el) => /^Step \d+$/i.test((el.textContent || '').trim())).length;
  });
  assert(emStolenCount === 13, `Expected 13 emergency steps for phone_stolen, got ${emStolenCount}`);
  await page.keyboard.press('Escape');
  await sleep(150);

  // 6. Breached email
  const emailRes = await clickAttackAndTime(page, 'email_hacked');
  timings.email_hacked = emailRes.ms;
  assert(emailRes.headline === '7 of these 10 accounts exposed', `email_hacked headline: ${emailRes.headline}`);

  // 7. Leaked password (expanded on desktop)
  const pwdRes = await clickAttackAndTime(page, 'password_leaked');
  timings.password_leaked = pwdRes.ms;
  assert(pwdRes.headline === '4 of these 10 accounts exposed', `password_leaked headline: ${pwdRes.headline}`);
  const pwdPanelState = await page.evaluate(() => {
    const summaryRow = document.querySelector('[data-leaked-summary-row="true"]');
    const selectEl = Array.from(document.querySelectorAll('select')).find((s) => s.offsetParent !== null);
    return {
      summaryVisible: Boolean(summaryRow && getComputedStyle(summaryRow).display !== 'none' && summaryRow.offsetParent !== null),
      pickerVisible: Boolean(selectEl),
      selectedLeaked: selectEl?.value || null,
    };
  });
  assert(!pwdPanelState.summaryVisible && pwdPanelState.pickerVisible, `Expected expanded leaked-password panel on desktop: ${JSON.stringify(pwdPanelState)}`);

  // 8. Explain in simple words -> closes on attack change
  const tExp0 = Date.now();
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Explain in simple words'))?.click();
  });
  await sleep(200);
  const explainText = await page.evaluate(() => {
    const h = Array.from(document.querySelectorAll('h4, h3, div, span')).find((el) => el.textContent?.trim() === 'Plain-language explanation');
    return h?.closest('div.coach-card')?.querySelector('p')?.textContent?.trim() || '';
  });
  timings.explain = Date.now() - tExp0;
  assert(explainText.startsWith('When credentials leak'), `Unexpected explainText: ${explainText.slice(0, 60)}`);

  const sim2Res = await clickAttackAndTime(page, 'sim_swap');
  timings.sim_swap_closes_explain = sim2Res.ms;
  const explainStillOpen = await page.evaluate(() =>
    Array.from(document.querySelectorAll('h4, h3, div, span')).some((el) => el.textContent?.trim() === 'Plain-language explanation')
  );
  assert(!explainStillOpen, 'Explanation panel did not close when attack changed');

  // 9. Save share image
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Save share image'))?.click();
  });
  let pngInfo = null;
  for (let i = 0; i < 20; i++) {
    const files = readdirSync(DL_DIR).filter((f) => f.endsWith('.png'));
    if (files.length > 0) {
      const fpath = path.join(DL_DIR, files[0]);
      const buf = readFileSync(fpath);
      if (buf.length > 24 && buf.toString('ascii', 1, 4) === 'PNG') {
        const w = buf.readUInt32BE(16);
        const h = buf.readUInt32BE(20);
        pngInfo = { file: files[0], bytes: statSync(fpath).size, width: w, height: h };
        break;
      }
    }
    await sleep(100);
  }
  assert(pngInfo && pngInfo.bytes > 0 && pngInfo.width === 1080 && pngInfo.height === 1080, `Invalid share PNG: ${JSON.stringify(pngInfo)}`);

  const totalMs = Date.now() - pathStart;
  await page.close();

  return {
    runIndex,
    viewport: `${viewport.width}x${viewport.height}`,
    nonLocalRequests,
    consoleIssues,
    pageErrors,
    neutralBtns,
    step2Info,
    beforeApplyHeadline,
    afterApplyHeadline: applyRes.headline,
    emSim,
    emStolenCount,
    emailHeadline: emailRes.headline,
    pwdHeadline: pwdRes.headline,
    pwdPanelState,
    explainStart: explainText.slice(0, 70),
    pngInfo,
    timings,
    totalMs,
  };
}

async function runTeacherPath(browser, viewport) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
  await sleep(200);
  await page.setOfflineMode(true);

  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Choose apps'))?.click();
  });
  await sleep(150);
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.innerText?.toLowerCase().includes('teacher'))?.click();
  });
  await sleep(150);
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.innerText?.toLowerCase().includes('proceed to simulation'))?.click();
  });
  await sleep(250);

  const out = {};
  for (const atk of ['sim_swap', 'email_hacked', 'password_leaked']) {
    const r = await clickAttackAndTime(page, atk);
    const firstBundle = await page.evaluate(() => {
      const b = document.querySelector('[data-bundle-button="true"]');
      return b ? `${b.querySelector('h4')?.textContent?.trim()} (${b.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim()})` : null;
    });
    const summaryRow = await page.evaluate(
      () => document.querySelector('[data-leaked-summary-row="true"] span')?.textContent?.trim() || null
    );
    out[atk] = { headline: r.headline, ms: r.ms, firstBundle, summaryRow };
  }
  assert(out.sim_swap.headline === '10 of your 10 accounts exposed', `Teacher sim_swap: ${out.sim_swap.headline}`);
  assert(out.email_hacked.headline === '7 of your 10 accounts exposed', `Teacher email_hacked: ${out.email_hacked.headline}`);
  assert(out.password_leaked.headline === '4 of your 10 accounts exposed', `Teacher password_leaked: ${out.password_leaked.headline}`);
  if (viewport.width < 1024) {
    assert(out.password_leaked.summaryRow === 'Instagram leaked, reused on 3 apps', `Teacher phone summary: ${out.password_leaked.summaryRow}`);
  }
  await page.close();
  return out;
}

async function main() {
  const serverProc = await startOfflineServer();
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    // 3 runs at 1366x768 for stability + timing + screenshots on run 1
    const runs1366 = [];
    for (let i = 1; i <= 3; i++) {
      const r = await runQuickDemoPath(browser, { width: 1366, height: 768 }, i, i === 1);
      runs1366.push(r);
      console.log(`[17 QUICK DEMO 1366x768 RUN ${i}]`, JSON.stringify(r));
      assert(r.nonLocalRequests.length === 0, `Non-local requests found: ${JSON.stringify(r.nonLocalRequests)}`);
      const realConsoleErrors = r.consoleIssues.filter((c) => !c.includes('ERR_INTERNET_DISCONNECTED'));
      assert(realConsoleErrors.length === 0, `Console errors/warnings: ${JSON.stringify(realConsoleErrors)}`);
      assert(r.pageErrors.length === 0, `Page errors: ${JSON.stringify(r.pageErrors)}`);
    }

    // Verify all 3 runs produced identical numbers and text
    const stripTimings = (r) => ({ ...r, runIndex: 0, timings: null, totalMs: 0 });
    const sig1 = JSON.stringify(stripTimings(runs1366[0]));
    const sig2 = JSON.stringify(stripTimings(runs1366[1]));
    const sig3 = JSON.stringify(stripTimings(runs1366[2]));
    const identical = sig1 === sig2 && sig2 === sig3;
    console.log('[17 STABILITY 3 RUNS IDENTICAL]', identical);
    assert(identical, 'Runs 1..3 differed in text or numbers');

    // 1280x720 run + sim_swap screenshot
    const run1280 = await runQuickDemoPath(browser, { width: 1280, height: 720 }, 1, false);
    console.log('[17 QUICK DEMO 1280x720]', JSON.stringify(run1280));
    // Capture 1280x720 sim_swap screenshot cleanly
    const page1280 = await browser.newPage();
    await page1280.setViewport({ width: 1280, height: 720 });
    await page1280.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await sleep(250);
    await page1280.setOfflineMode(true);
    await clickAttackAndTime(page1280, 'sim_swap');
    await saveShot(page1280, 'step17_sim_swap_1280x720.png');
    await page1280.close();

    // Teacher at 1366x768 and 375x812 (phone collapsed row check)
    const teacherDesktop = await runTeacherPath(browser, { width: 1366, height: 768 });
    console.log('[17 TEACHER 1366x768]', JSON.stringify(teacherDesktop));
    const teacherPhone = await runTeacherPath(browser, { width: 375, height: 812 });
    console.log('[17 TEACHER 375x812]', JSON.stringify(teacherPhone));
  } finally {
    rmSync(DL_DIR, { recursive: true, force: true });
    await browser.close();
    serverProc.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
