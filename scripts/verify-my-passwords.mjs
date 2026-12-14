import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(new URL('../package.json', import.meta.url));
const puppeteer = require('puppeteer-core');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3001';
const SHOTS_DIR = path.resolve(process.cwd(), 'screenshots');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

function startServer(extraArgs = []) {
  const proc = spawn(process.execPath, ['server/index.js', ...extraArgs], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'production', PORT: '3001' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return proc;
}

async function stopServer(proc) {
  if (!proc) return;
  if (proc.exitCode === null && !proc.killed) {
    await new Promise((resolve) => {
      proc.once('exit', () => resolve());
      proc.kill('SIGTERM');
      setTimeout(() => {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve();
      }, 2000);
    });
  }
  const start = Date.now();
  while (Date.now() - start < 5000) {
    try {
      await fetch(`${BASE_URL}/api/health`);
      await new Promise((r) => setTimeout(r, 150));
    } catch {
      return;
    }
  }
}

async function addEntry(page, label, username, password) {
  await page.click('[data-add-password-btn="true"]');
  await page.waitForSelector('input[placeholder="e.g. Main email"]');
  await page.type('input[placeholder="e.g. Main email"]', label);
  await page.type('input[placeholder="name@example.com"]', username);
  await page.type('form input[autocomplete="off"]', password);
  await page.click('form button[type="submit"]');
  await page.waitForFunction(
    (expectedLabel) => document.body.innerText.includes(expectedLabel),
    {},
    label
  );
}

async function ageAllLastCheckedToOldDaily(page, masterPassword) {
  return page.evaluate(async (master) => {
    const raw = window.localStorage.getItem('domino_my_passwords_vault_v1');
    if (!raw) throw new Error('Missing vault record');
    const rec = JSON.parse(raw);

    const b64ToBytes = (b64) => {
      const bin = atob(b64);
      const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return u;
    };
    const bytesToB64 = (bytes) => {
      let s = '';
      for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      return btoa(s);
    };

    const salt = b64ToBytes(rec.saltB64);
    const iv = b64ToBytes(rec.ivB64);
    const ct = b64ToBytes(rec.ciphertextB64);

    const keyMat = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(master),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: rec.iterations, hash: 'SHA-256' },
      keyMat,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt', 'encrypt']
    );

    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    const payload = JSON.parse(new TextDecoder().decode(plainBuf));
    const oldTs = Date.now() - 25 * 60 * 60 * 1000; // 25 hours ago (> daily)
    payload.entries = payload.entries.map((e) => ({ ...e, lastCheckedAt: oldTs }));

    const newIv = crypto.getRandomValues(new Uint8Array(12));
    const newCt = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: newIv },
      key,
      new TextEncoder().encode(JSON.stringify(payload))
    );
    rec.ivB64 = bytesToB64(newIv);
    rec.ciphertextB64 = bytesToB64(new Uint8Array(newCt));
    window.localStorage.setItem('domino_my_passwords_vault_v1', JSON.stringify(rec));
    return { ivChanged: rec.ivB64 !== bytesToB64(iv), oldTs };
  }, masterPassword);
}

async function runOnlineE2E() {
  const srv = startServer([]);
  let browser;
  try {
    const health = await waitForServer(BASE_URL);
    console.log('[ONLINE SERVER HEALTH]', JSON.stringify(health));

    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();
    const outgoingPwnedRequests = [];
    const nonLocalRequests = [];

    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith(BASE_URL) && !url.startsWith('data:') && !url.startsWith('blob:')) {
        const headers = req.headers();
        const entry = {
          method: req.method(),
          url,
          addPadding: headers['add-padding'] ?? headers['Add-Padding'] ?? null,
        };
        nonLocalRequests.push(entry);
        if (url.includes('pwnedpasswords.com') && req.method() === 'GET') {
          outgoingPwnedRequests.push(entry);
        }
      }
    });

    const masterPw = 'test-master-123';
    const wrongPw = 'wrong-master-999';
    const fakeEntries = [
      {
        label: 'Test Leaked Fake Site',
        username: 'demo-user-a@example.test',
        password: 'password123',
      },
      {
        label: 'Test Unreused Fake Site',
        username: 'demo-user-b@example.test',
        password: 'Domino-Fake-Not-Leaked-98421!xQz',
      },
    ];

    // Desktop 1366x768: Simulator header + My passwords OFF screen
    await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'passwords_1366x768_sim_header.png') });

    await page.click('[data-nav-passwords="true"]');
    await page.waitForSelector('[data-passwords-state="off"]');
    await page.screenshot({ path: path.join(SHOTS_DIR, 'passwords_1366x768_off.png') });

    // 1. Agree & Turn on My passwords
    await page.click('input[type="checkbox"]');
    await page.click('[data-passwords-agree-btn="true"]');
    await page.waitForSelector('[data-passwords-state="create"]');

    // 2. Create master password "test-master-123"
    const setupInputs = await page.$$('form[data-passwords-state="create"] input');
    await setupInputs[0].type(masterPw);
    await setupInputs[1].type(masterPw);
    await page.click('form[data-passwords-state="create"] button[type="submit"]');
    await page.waitForSelector('[data-passwords-state="unlocked"]');

    // 3. Add 2 entries with fake passwords
    for (const item of fakeEntries) {
      await addEntry(page, item.label, item.username, item.password);
    }
    await page.screenshot({ path: path.join(SHOTS_DIR, 'passwords_1366x768_unlocked.png') });

    // 4. Read localStorage BEFORE lock & inspect keys/lengths & plaintext absence
    const storageCheck = await page.evaluate(
      (secrets) => {
        const summary = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          const v = window.localStorage.getItem(k) || '';
          let containsForbidden = false;
          for (const s of secrets) {
            if (v.includes(s)) containsForbidden = true;
          }
          summary.push({ key: k, length: v.length, containsForbidden });
        }
        return summary;
      },
      [
        masterPw,
        fakeEntries[0].password,
        fakeEntries[1].password,
        fakeEntries[0].label,
        fakeEntries[1].label,
        fakeEntries[0].username,
        fakeEntries[1].username,
        'Found in known leaks',
        'Not found in known leaks',
        'not-found',
        'unchecked',
      ]
    );
    console.log('[LOCALSTORAGE CHECK]', JSON.stringify(storageCheck));
    assert(
      storageCheck.some((s) => s.key === 'domino_my_passwords_vault_v1'),
      'Expected vault key in localStorage'
    );
    for (const row of storageCheck) {
      assert(!row.containsForbidden, `Plaintext secret leaked in storage key ${row.key}`);
    }

    // 5. Lock, reload, test wrong master password rejection, then unlock
    const lockBtn = await page.evaluateHandle(() =>
      Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent.includes('Lock now')
      )
    );
    await lockBtn.asElement().click();
    await page.waitForSelector('[data-passwords-state="locked"]');

    await page.reload({ waitUntil: 'networkidle0' });
    await page.click('[data-nav-passwords="true"]');
    await page.waitForSelector('[data-passwords-state="locked"]');

    // Wrong password rejected
    await page.type('[data-passwords-state="locked"] input[autocomplete="current-password"]', wrongPw);
    await page.click('[data-passwords-state="locked"] button[type="submit"]');
    await page.waitForFunction(() =>
      document.body.innerText.includes('Wrong master password.')
    );
    console.log('[WRONG MASTER PASSWORD] Rejected with: Wrong master password.');

    // Correct password unlocks
    await page.evaluate(() => {
      const inp = document.querySelector(
        '[data-passwords-state="locked"] input[autocomplete="current-password"]'
      );
      if (inp) inp.value = '';
    });
    const unlockInp = await page.$(
      '[data-passwords-state="locked"] input[autocomplete="current-password"]'
    );
    await unlockInp.click({ clickCount: 3 });
    await unlockInp.type(masterPw);
    await page.click('[data-passwords-state="locked"] button[type="submit"]');
    await page.waitForSelector('[data-passwords-state="unlocked"]');

    // Wait for any unlock-triggered due check on unchecked entries to settle first
    await page.waitForFunction(
      () => {
        const btn = document.querySelector('[data-check-now-btn="true"]');
        return btn && !btn.disabled;
      },
      { timeout: 15000 }
    );

    // Switch to Daily schedule so daily auto-check test works cleanly
    const dailyBtn = await page.evaluateHandle(() =>
      Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent.trim() === 'Daily'
      )
    );
    await dailyBtn.asElement().click();
    await new Promise((r) => setTimeout(r, 200));

    // 6. Click "Check now" & verify requests
    outgoingPwnedRequests.length = 0;
    nonLocalRequests.length = 0;
    await page.click('[data-check-now-btn="true"]');
    await page.waitForFunction(
      () => {
        const btn = document.querySelector('[data-check-now-btn="true"]');
        return (
          btn &&
          !btn.disabled &&
          document.body.innerText.includes('Found in known leaks. Change this password.') &&
          document.body.innerText.includes(
            'Not found in known leaks. This does not mean your accounts are safe.'
          )
        );
      },
      { timeout: 15000 }
    );
    await new Promise((r) => setTimeout(r, 300));

    const resultTexts = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-entry-check-status]')).map((el) => ({
        status: el.getAttribute('data-entry-check-status'),
        text: el.textContent.trim(),
      }))
    );
    console.log('[CHECK NOW OUTGOING REQUESTS]', JSON.stringify(nonLocalRequests));
    console.log('[CHECK NOW REAL RESULT TEXTS]', JSON.stringify(resultTexts));

    const getReqs = nonLocalRequests.filter((r) => r.method === 'GET');
    assert(getReqs.length === 2, `Expected 2 GET requests, got ${getReqs.length}`);
    for (const reqInfo of nonLocalRequests) {
      assert(
        /^https:\/\/api\.pwnedpasswords\.com\/range\/[0-9A-F]{5}$/.test(reqInfo.url),
        `Disallowed external URL: ${reqInfo.url}`
      );
      if (reqInfo.method === 'GET') {
        assert(
          reqInfo.addPadding === 'true',
          `Expected Add-Padding: true header, got ${reqInfo.addPadding}`
        );
      }
    }

    // Desktop screenshot: results
    await page.screenshot({ path: path.join(SHOTS_DIR, 'passwords_1366x768_results.png') });

    // Mobile 375x812 screenshots: sim header, results, unlocked list, off screen
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
    await new Promise((r) => setTimeout(r, 200));
    await page.screenshot({ path: path.join(SHOTS_DIR, 'passwords_375x812_results.png') });

    // Back to desktop 1366x768 for due-check & delete-everything
    await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });

    // 7. Age lastCheckedAt > daily interval, reload, unlock, confirm auto due check fires!
    const agedInfo = await ageAllLastCheckedToOldDaily(page, masterPw);
    console.log('[AGED VAULT RECORD]', JSON.stringify(agedInfo));

    outgoingPwnedRequests.length = 0;
    nonLocalRequests.length = 0;
    await page.reload({ waitUntil: 'networkidle0' });
    await page.click('[data-nav-passwords="true"]');
    await page.waitForSelector('[data-passwords-state="locked"]');
    await page.type('[data-passwords-state="locked"] input[autocomplete="current-password"]', masterPw);
    await page.click('[data-passwords-state="locked"] button[type="submit"]');
    await page.waitForSelector('[data-passwords-state="unlocked"]');

    await page.waitForFunction(
      () => false, // just polling via outgoing length below is cleaner
      { timeout: 100 }
    ).catch(() => {});

    const waitDueStart = Date.now();
    while (outgoingPwnedRequests.length < 2 && Date.now() - waitDueStart < 15000) {
      await new Promise((r) => setTimeout(r, 250));
    }
    console.log(
      '[AUTO DUE CHECK ON UNLOCK]',
      JSON.stringify({ firedRequests: outgoingPwnedRequests })
    );
    assert(
      outgoingPwnedRequests.length === 2,
      `Expected automatic due check of 2 entries on unlock, got ${outgoingPwnedRequests.length}`
    );

    // 8. Delete everything -> verify no vault key in localStorage
    await page.click('[data-delete-everything-btn="true"]');
    await page.waitForSelector('[data-confirm-delete-everything="true"]');
    await page.click('[data-confirm-delete-everything="true"]');
    await page.waitForSelector('[data-passwords-state="off"]');

    const afterDeleteKeys = await page.evaluate(() =>
      Object.keys(window.localStorage).filter((k) => k.includes('domino_my_passwords'))
    );
    console.log('[AFTER DELETE EVERYTHING KEYS]', JSON.stringify(afterDeleteKeys));
    assert(afterDeleteKeys.length === 0, 'Expected zero vault keys after Delete everything');

    // Mobile 375x812 remaining screenshots: Sim header, My passwords off, unlocked
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'passwords_375x812_sim_header.png') });

    await page.click('[data-nav-passwords="true"]');
    await page.waitForSelector('[data-passwords-state="off"]');
    await page.screenshot({ path: path.join(SHOTS_DIR, 'passwords_375x812_off.png') });

    await page.click('input[type="checkbox"]');
    await page.click('[data-passwords-agree-btn="true"]');
    await page.waitForSelector('[data-passwords-state="create"]');
    const mInputs = await page.$$('form[data-passwords-state="create"] input');
    await mInputs[0].type(masterPw);
    await mInputs[1].type(masterPw);
    await page.click('form[data-passwords-state="create"] button[type="submit"]');
    await page.waitForSelector('[data-passwords-state="unlocked"]');
    await addEntry(page, fakeEntries[0].label, fakeEntries[0].username, fakeEntries[0].password);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'passwords_375x812_unlocked.png') });
  } finally {
    if (browser) await browser.close();
    await stopServer(srv);
  }
}

async function runOfflineCheck() {
  const srv = startServer(['--offline']);
  let browser;
  try {
    const health = await waitForServer(BASE_URL);
    console.log('[OFFLINE SERVER HEALTH]', JSON.stringify(health));
    assert(health.offline === true, 'Expected offline: true from server --offline');

    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    const page = await browser.newPage();
    const nonLocalRequests = [];
    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith(BASE_URL) && !url.startsWith('data:') && !url.startsWith('blob:')) {
        nonLocalRequests.push(url);
      }
    });

    await page.setViewport({ width: 1366, height: 768 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await page.click('[data-nav-passwords="true"]');
    await page.waitForSelector('[data-passwords-state="off"]');

    await page.click('input[type="checkbox"]');
    await page.click('[data-passwords-agree-btn="true"]');
    await page.waitForSelector('[data-passwords-state="create"]');
    const setupInputs = await page.$$('form[data-passwords-state="create"] input');
    await setupInputs[0].type('test-master-123');
    await setupInputs[1].type('test-master-123');
    await page.click('form[data-passwords-state="create"] button[type="submit"]');
    await page.waitForSelector('[data-passwords-state="unlocked"]');

    await addEntry(page, 'Offline Test App', 'offline@example.test', 'password123');
    const offlineBannerVisible = await page.evaluate(
      () => Boolean(document.querySelector('[data-passwords-offline-notice="true"]'))
    );
    const checkBtnDisabled = await page.evaluate(() => {
      const b = document.querySelector('[data-check-now-btn="true"]');
      return b ? b.disabled : false;
    });
    console.log(
      '[OFFLINE MY PASSWORDS]',
      JSON.stringify({ offlineBannerVisible, checkBtnDisabled, nonLocalRequests })
    );
    assert(offlineBannerVisible, 'Expected offline notice banner in --offline mode');
    assert(checkBtnDisabled, 'Expected Check now button to be disabled in --offline mode');
    assert(nonLocalRequests.length === 0, `Expected 0 non-local requests, got ${nonLocalRequests.length}`);
  } finally {
    if (browser) await browser.close();
    await stopServer(srv);
  }
}

await runOnlineE2E();
await runOfflineCheck();
console.log('MY PASSWORDS PUPPETEER VERIFICATION PASSED');
