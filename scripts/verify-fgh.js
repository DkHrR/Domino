import puppeteer from 'puppeteer-core';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const BANNED_PHRASES = [
  '100%',
  'completely safe',
  'totally safe',
  'hacked',
  'hacker',
  'hacking',
  'hack',
];

async function scanDomForBanned(page, label) {
  const findings = await page.evaluate((phrases) => {
    const hits = [];
    const check = (source, value) => {
      if (!value) return;
      const lower = value.toLowerCase();
      for (const p of phrases) {
        const rx = new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (p === '100%' ? lower.includes('100%') : rx.test(lower)) {
          hits.push({ source, phrase: p, sample: value.slice(0, 120) });
        }
      }
    };

    check('visibleText', document.body.innerText);
    document.querySelectorAll('[aria-label]').forEach((el) => check('aria-label', el.getAttribute('aria-label')));
    document.querySelectorAll('[title]').forEach((el) => check('title', el.getAttribute('title')));
    document.querySelectorAll('img[alt]').forEach((el) => check('alt', el.getAttribute('alt')));
    document.querySelectorAll('[role="tooltip"]').forEach((el) => check('tooltip', el.textContent));
    return hits;
  }, BANNED_PHRASES);
  console.log(`[A5 SCAN ${label}]`, JSON.stringify({ hitCount: findings.length, findings }));
  return findings;
}

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(300);

  // Select Teacher preset
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(200);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.innerText.trim().toLowerCase() === 'teacher'
    );
    if (btn) btn.click();
  });
  await delay(150);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (btn) btn.click();
  });
  await delay(300);

  // H1: Select email_hacked -> WhatsApp is not-reached -> focus WhatsApp node for tooltip & print aria-label
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="email_hacked"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(900);

  const h1Result = await page.evaluate(() => {
    const waNode = Array.from(document.querySelectorAll('svg .graph-node')).find((el) =>
      (el.getAttribute('aria-label') || '').startsWith('WhatsApp:')
    );
    if (waNode) {
      waNode.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    }
    return {
      waAriaLabel: waNode ? waNode.getAttribute('aria-label') : null,
    };
  });
  await delay(150);
  const tooltipText = await page.evaluate(() => {
    const tip = document.querySelector('[role="tooltip"]');
    return tip ? tip.innerText.replace(/\s+/g, ' ').trim() : null;
  });
  console.log('[H1 WHATSAPP NOT-REACHED]', JSON.stringify({ ...h1Result, tooltipText }));
  await scanDomForBanned(page, 'email_hacked_with_tooltip');

  // Switch to sim_swap and test F3 states:
  // First: turn ON strong_2fa:whatsapp, set main_email, then turn ON separate_recovery_email:whatsapp
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find(
      (b) => b.offsetParent !== null
    );
    if (el) el.click();
  });
  await delay(900);
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.offsetParent !== null && (btn.textContent || '').includes('All individual settings')
    );
    if (b) b.click();
  });
  await delay(250);

  const clickWaCard = async (helperSubstr, expectedBtn) => {
    const res = await page.evaluate((helper, exp) => {
      const allCards = Array.from(document.querySelectorAll('.coach-card'));
      const ind = allCards.find(
        (c) => c.offsetParent !== null && (c.textContent || '').includes('All individual settings')
      );
      const waGroup = ind?.querySelector('[data-setting-group="WhatsApp"]');
      const rows = waGroup ? Array.from(waGroup.querySelectorAll('[data-setting-row="true"]')) : [];
      const row = rows.find(
        (r) =>
          (r.textContent || '').includes(helper) &&
          (r.querySelector('button')?.textContent || '').trim() === exp
      );
      const btn = row?.querySelector('button');
      const clickedText = row ? row.textContent.replace(/\s+/g, ' ').trim() : null;
      if (btn) btn.click();
      return { found: Boolean(row), clicked: Boolean(btn), clickedText };
    }, helperSubstr, expectedBtn);
    console.log(`[F3 CLICK ${helperSubstr}]`, JSON.stringify(res));
    if (!res.found || !res.clicked) {
      throw new Error(`verify-fgh failed to click WhatsApp row (${helperSubstr}, expected ${expectedBtn}): ${JSON.stringify(res)}`);
    }
    await delay(250);
  };

  // Turn ON Two-step verification PIN -> choose My main email -> turn ON Separate recovery email
  await clickWaCard('Two-step verification PIN', 'Off');
  const clickedMainEmail = await page.evaluate(() => {
    const q = Array.from(document.querySelectorAll('[data-whatsapp-recovery-question="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const btn = q ? Array.from(q.querySelectorAll('button')).find((b) => (b.textContent || '').includes('My main email')) : null;
    if (btn) btn.click();
    return Boolean(btn);
  });
  if (!clickedMainEmail) {
    throw new Error('verify-fgh failed to click My main email');
  }
  await delay(200);
  await clickWaCard('Separate recovery email', 'Off');

  const getWaDomText = async () =>
    page.evaluate(() => {
      const allCards = Array.from(document.querySelectorAll('.coach-card'));
      const ind = allCards.find(
        (c) => c.offsetParent !== null && (c.textContent || '').includes('All individual settings')
      );
      const waGroup = ind?.querySelector('[data-setting-group="WhatsApp"]');
      if (!waGroup) return [];
      return Array.from(
        waGroup.querySelectorAll('[data-setting-row="true"], [data-whatsapp-recovery-question="true"], [data-whatsapp-separate-active="true"]')
      ).map((el) => el.innerText.replace(/\s+/g, ' ').trim());
    });

  const stateBothOn = await getWaDomText();
  console.log('[F3 STATE: two-step ON + main email + separate recovery ON]', JSON.stringify(stateBothOn));
  if (!stateBothOn.some((t) => t.includes('Separate recovery email') && t.endsWith('On'))) {
    throw new Error(`verify-fgh expected Separate recovery email to be On: ${JSON.stringify(stateBothOn)}`);
  }

  // Now turn OFF Two-step verification PIN (while main_email + separate_recovery_email remain in DOM)
  await clickWaCard('Two-step verification PIN', 'On');
  const stateTwoStepOff = await getWaDomText();
  console.log('[F3 STATE: two-step OFF]', JSON.stringify(stateTwoStepOff));
  if (!stateTwoStepOff.some((t) => t.includes('Two-step verification PIN') && t.endsWith('Off'))) {
    throw new Error(`verify-fgh expected Two-step verification PIN to be Off: ${JSON.stringify(stateTwoStepOff)}`);
  }
  await scanDomForBanned(page, 'sim_swap_individual_settings');

  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
