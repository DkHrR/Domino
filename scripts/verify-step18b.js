import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
import { existsSync, mkdirSync, rmSync, statSync, readFileSync, copyFileSync } from 'fs';
import path from 'path';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No Chrome/Edge binary found');

const LOCAL_DIR = path.resolve('screenshots');
const ARTIFACT_DIR = 'C:\\Users\\Amoldeep Sir\\.gemini\\antigravity\\brain\\4944d9a9-3fcb-4462-bfb7-373b9bd97d18';
const DL_DIR = path.resolve('screenshots', '_step18_dl');
mkdirSync(LOCAL_DIR, { recursive: true });
mkdirSync(ARTIFACT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
};

async function saveShot(page, name) {
  const localPath = path.join(LOCAL_DIR, name);
  const artPath = path.join(ARTIFACT_DIR, name);
  await page.screenshot({ path: localPath, fullPage: false });
  copyFileSync(localPath, artPath);
  console.log(`Saved PNG: ${localPath}`);
}

function readPngDimensions(filePath) {
  const buf = readFileSync(filePath);
  if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

async function startOfflineServer() {
  const proc = spawn('node', ['server/index.js', '--offline'], {
    env: { ...process.env, PORT: '3001' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Server start timeout')), 10000);
    proc.stdout.on('data', (d) => {
      if (d.toString().includes('listening')) {
        clearTimeout(t);
        resolve();
      }
    });
  });
  return proc;
}

async function readHeadline(page) {
  return page.evaluate(
    () => document.querySelector('[data-cascade-headline="true"]')?.textContent?.replace(/\s+/g, ' ').trim() || ''
  );
}

async function clickAttackAndTime(page, type, expectedSubstr) {
  const t0 = Date.now();
  await page.evaluate((t) => {
    document.querySelector(`[data-attack-button="${t}"]`)?.click();
  }, type);
  await page.waitForFunction(
    (t, exp) => {
      const btn = document.querySelector(`[data-attack-button="${t}"]`);
      const active = btn?.getAttribute('aria-pressed') === 'true' || btn?.className?.includes('border-[#D94E41]');
      const h2 = document.querySelector('[data-cascade-headline="true"]')?.textContent?.replace(/\s+/g, ' ').trim() || '';
      return Boolean(active && (!exp || h2.includes(exp)));
    },
    { timeout: 5000, polling: 10 },
    type,
    expectedSubstr
  );
  return { headline: await readHeadline(page), ms: Date.now() - t0 };
}

async function runPitchPath(browser, viewport, runIndex, saveShots) {
  const page = await browser.newPage();
  const nonLocalRequests = [];
  const pageErrors = [];

  page.on('request', (req) => {
    const u = req.url();
    if (!u.startsWith('http://localhost') && !u.startsWith('http://127.0.0.1') && !u.startsWith('data:') && !u.startsWith('blob:')) {
      nonLocalRequests.push(u);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  rmSync(DL_DIR, { recursive: true, force: true });
  mkdirSync(DL_DIR, { recursive: true });
  const cdp = await page.createCDPSession();
  await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL_DIR });

  await page.setViewport(viewport);
  await page.goto('http://localhost:3001', { waitUntil: 'networkidle0' });
  await page.setOfflineMode(true);
  await sleep(150);

  const timings = {};

  // 1. neutral
  if (saveShots) await saveShot(page, `step18_${viewport.width}x${viewport.height}_step1_neutral.png`);

  // 2. click Sim swap fraud
  const s2 = await clickAttackAndTime(page, 'sim_swap', '10 of these 10 accounts exposed');
  timings.step2_sim_swap = s2.ms;
  assert(s2.headline === '10 of these 10 accounts exposed', `Step 2 headline: ${s2.headline}`);
  const plainText = await page.evaluate(
    () => document.querySelector('[aria-label="In plain words"]')?.textContent?.replace(/\s+/g, ' ').trim() || ''
  );
  if (saveShots) await saveShot(page, `step18_${viewport.width}x${viewport.height}_step2_sim_swap.png`);

  // 3. click Emergency card
  const t3 = Date.now();
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Emergency card'))?.click();
  });
  await sleep(200);
  const em = await page.evaluate(() => {
    const modal = document.querySelector('[role="dialog"]');
    const steps = Array.from(modal?.querySelectorAll('*') || []).filter((el) => /^Step \d+$/i.test((el.textContent || '').trim()));
    const text = (modal?.textContent || '').replace(/\s+/g, ' ');
    const idx = text.indexOf('1930');
    const around1930 = idx >= 0 ? text.slice(Math.max(0, idx - 80), idx + 100) : null;
    return { count: steps.length, has1930: idx >= 0, around1930 };
  });
  timings.step3_emergency_card = Date.now() - t3;
  assert(em.count === 12, `Step 3 expected 12 steps, got ${em.count}`);
  assert(em.has1930, 'Step 3 FAILED: Emergency card text does not contain 1930');
  if (saveShots) await saveShot(page, `step18_${viewport.width}x${viewport.height}_step3_emergency_card.png`);
  await page.keyboard.press('Escape');
  await sleep(150);
  assert(await page.evaluate(() => !document.querySelector('[role="dialog"]')), 'Emergency card did not close with Escape');

  // 4. click Breached email
  const s4 = await clickAttackAndTime(page, 'email_hacked', '7 of these 10 accounts exposed');
  timings.step4_email_hacked = s4.ms;
  assert(s4.headline === '7 of these 10 accounts exposed', `Step 4 headline: ${s4.headline}`);

  // 5. click Sim swap fraud again
  const s5 = await clickAttackAndTime(page, 'sim_swap', '10 of these 10 accounts exposed');
  timings.step5_sim_swap_again = s5.ms;
  assert(s5.headline === '10 of these 10 accounts exposed', `Step 5 headline: ${s5.headline}`);

  // 6. click + Apply on first bundle
  const firstBundleTitle = await page.evaluate(() => {
    const btn = document.querySelector('[data-bundle-button="true"]');
    return btn?.querySelector('.font-display')?.textContent?.trim() || btn?.textContent || '';
  });
  assert(firstBundleTitle.includes('Strong 2FA Everywhere'), `Step 6 first bundle: ${firstBundleTitle}`);
  const t6 = Date.now();
  await page.evaluate(() => {
    document.querySelector('[data-bundle-button="true"]')?.click();
  });
  await page.waitForFunction(
    () => (document.querySelector('[data-cascade-headline="true"]')?.textContent || '').includes('3 of these 10 accounts exposed'),
    { timeout: 5000, polling: 10 }
  );
  timings.step6_apply_bundle = Date.now() - t6;
  const afterApplyHeadline = await readHeadline(page);
  assert(afterApplyHeadline === '3 of these 10 accounts exposed', `Step 6 headline: ${afterApplyHeadline}`);
  if (saveShots) await saveShot(page, `step18_${viewport.width}x${viewport.height}_step6_applied.png`);

  // 7. click Save share image
  const t7 = Date.now();
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Save share image'))?.click();
  });
  let dlFiles = [];
  for (let i = 0; i < 20; i++) {
    await sleep(150);
    if (existsSync(DL_DIR)) {
      dlFiles = (await import('fs')).readdirSync(DL_DIR).filter((f) => f.endsWith('.png'));
      if (dlFiles.length > 0) break;
    }
  }
  assert(dlFiles.length > 0, 'Step 7 share PNG not downloaded');
  const pngPath = path.join(DL_DIR, dlFiles[0]);
  const dims = readPngDimensions(pngPath);
  const bytes = statSync(pngPath).size;
  timings.step7_save_share = Date.now() - t7;
  assert(dims && dims.width === 1080 && dims.height === 1080, `Share PNG dims: ${JSON.stringify(dims)}`);
  if (saveShots) {
    copyFileSync(pngPath, path.join(LOCAL_DIR, 'step18_share_image.png'));
    copyFileSync(pngPath, path.join(ARTIFACT_DIR, 'step18_share_image.png'));
  }

  // Extra 1366x768 assertions: no inner vertical scrollbar, no हिंदी/मराठी in DOM, 0 nonLocalRequests, 0 pageErrors
  const domChecks = await page.evaluate(() => {
    const wrapper = document.querySelector('[aria-label="How it spreads graph"]');
    const btns = Array.from(document.querySelectorAll('button')).map((b) => b.textContent?.trim() || '');
    return {
      hasVertScrollbar: wrapper ? wrapper.scrollHeight > wrapper.clientHeight : null,
      hasHindiBtn: btns.some((t) => t.includes('हिंदी')),
      hasMarathiBtn: btns.some((t) => t.includes('मराठी')),
    };
  });
  assert(domChecks.hasVertScrollbar === false, 'Graph box has inner vertical scrollbar');
  assert(!domChecks.hasHindiBtn && !domChecks.hasMarathiBtn, 'Hindi/Marathi buttons present in DOM');
  assert(nonLocalRequests.length === 0, `Non-local requests: ${JSON.stringify(nonLocalRequests)}`);
  assert(pageErrors.length === 0, `Page errors: ${JSON.stringify(pageErrors)}`);

  await page.close();
  return {
    viewport: `${viewport.width}x${viewport.height}`,
    runIndex,
    plainText,
    around1930: em.around1930,
    afterApplyHeadline,
    pngDims: `${dims.width}x${dims.height}`,
    pngBytes: bytes,
    timings,
  };
}

async function main() {
  const server = await startOfflineServer();
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const runs1366 = [];
    for (let r = 1; r <= 3; r++) {
      const res = await runPitchPath(browser, { width: 1366, height: 768 }, r, r === 1);
      runs1366.push(res);
      console.log(`[18B 1366x768 RUN ${r}]`, JSON.stringify(res));
    }
    const identical = runs1366.every(
      (r) =>
        r.plainText === runs1366[0].plainText &&
        r.around1930 === runs1366[0].around1930 &&
        r.afterApplyHeadline === runs1366[0].afterApplyHeadline &&
        r.pngDims === runs1366[0].pngDims
    );
    console.log(`[18B 1366x768 3-RUN IDENTICAL]`, identical);
    assert(identical, '1366x768 3 runs not identical');

    const res1280 = await runPitchPath(browser, { width: 1280, height: 720 }, 1, false);
    console.log('[18B 1280x720]', JSON.stringify(res1280));

    // Wrong-order variant: Sim swap -> + Apply -> Breached email
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 768 });
    await page.goto('http://localhost:3001', { waitUntil: 'networkidle0' });
    await page.setOfflineMode(true);
    await clickAttackAndTime(page, 'sim_swap', '10 of these 10 accounts exposed');
    await page.evaluate(() => document.querySelector('[data-bundle-button="true"]')?.click());
    await page.waitForFunction(
      () => (document.querySelector('[data-cascade-headline="true"]')?.textContent || '').includes('3 of these 10'),
      { timeout: 5000, polling: 10 }
    );
    await clickAttackAndTime(page, 'email_hacked', '');
    await sleep(250);
    const wrongOrder = await page.evaluate(() => {
      const headline = document.querySelector('[data-cascade-headline="true"]')?.textContent?.replace(/\s+/g, ' ').trim();
      const plain = document.querySelector('[aria-label="In plain words"]')?.textContent?.replace(/\s+/g, ' ').trim();
      const cards = Array.from(document.querySelectorAll('.graph-node'));
      const exposedOrSource = cards.filter((c) => {
        const lbl = c.getAttribute('aria-label') || '';
        return lbl.includes('Attack source') || lbl.includes('Exposed') || lbl.includes('PIN is the last barrier');
      }).length;
      return { headline, plain, graphExposedOrBarrierCount: exposedOrSource };
    });
    console.log('[18B WRONG-ORDER VARIANT]', JSON.stringify(wrongOrder));
    await page.close();
  } finally {
    rmSync(DL_DIR, { recursive: true, force: true });
    await browser.close();
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
