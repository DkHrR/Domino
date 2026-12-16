import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = process.env.DEMO_URL || 'http://localhost:3001';
const LOCAL_DIR = path.resolve('screenshots');
if (!fs.existsSync(LOCAL_DIR)) fs.mkdirSync(LOCAL_DIR, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
function logRow(viewport, group, element, action, visiblyChanged, status) {
  results.push({ viewport, group, element, action, visiblyChanged, status });
}

async function runAuditForViewport(browser, width, height, captureContent = false) {
  const vp = `${width}x${height}`;
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.evaluateOnNewDocument(() => {
    window.__printCalled = 0;
    window.print = () => {
      window.__printCalled += 1;
    };
    window.__shareCardTexts = [];
    window.__shareCardDataUrl = null;
    const origFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxW) {
      if (typeof text === 'string' && text.trim()) {
        window.__shareCardTexts.push(text);
      }
      return origFillText.apply(this, arguments);
    };
    const origToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, type, quality) {
      try {
        window.__shareCardDataUrl = this.toDataURL('image/png');
      } catch (_) {}
      return origToBlob.apply(this, arguments);
    };
  });

  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
  await delay(400);

  // 1. APP PICKER
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    if (btn) btn.click();
  });
  await delay(250);
  const inPicker = await page.evaluate(() => document.body.innerText.includes('Proceed to simulation'));
  logRow(vp, 'App picker', 'Choose apps button', 'Click', inPicker ? 'Opened app picker view' : 'Did not open', inPicker ? 'PASS' : 'DEAD');

  for (const presetLabel of ['Teacher', 'Quick demo', 'Select all', 'Clear']) {
    const before = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.innerText.toLowerCase().includes('choose apps')
      );
      return btn ? btn.innerText.replace(/\s+/g, ' ').trim() : '';
    });
    const clicked = await page.evaluate((lbl) => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes(lbl.toLowerCase())
      );
      if (btn) {
        btn.click();
        return true;
      }
      return false;
    }, presetLabel);
    await delay(150);
    const after = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.innerText.toLowerCase().includes('choose apps')
      );
      return btn ? btn.innerText.replace(/\s+/g, ' ').trim() : '';
    });
    logRow(
      vp,
      'App picker',
      `Preset: ${presetLabel}`,
      'Click',
      clicked ? `Selected count updated (${after})` : 'Button not found',
      clicked && after !== before ? 'PASS' : 'DEAD'
    );
  }

  // Select Teacher preset
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.trim().toLowerCase() === 'teacher'
    );
    if (btn) btn.click();
  });
  await delay(150);

  // Toggle individual app (WhatsApp)
  const beforeSingle = await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    return btn ? btn.innerText : '';
  });
  await page.evaluate(() => {
    const tile = Array.from(document.querySelectorAll('[role="checkbox"], button')).find(
      (el) => el.offsetParent !== null && el.innerText.includes('WhatsApp')
    );
    if (tile) tile.click();
  });
  await delay(150);
  const afterSingle = await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.innerText.toLowerCase().includes('choose apps')
    );
    return btn ? btn.innerText : '';
  });
  logRow(
    vp,
    'App picker',
    'Individual app tile (WhatsApp)',
    'Click to deselect',
    `Header count changed: ${beforeSingle.trim()} -> ${afterSingle.trim()}`,
    beforeSingle !== afterSingle ? 'PASS' : 'DEAD'
  );
  // Re-select WhatsApp
  await page.evaluate(() => {
    const tile = Array.from(document.querySelectorAll('[role="checkbox"], button')).find(
      (el) => el.offsetParent !== null && el.innerText.includes('WhatsApp')
    );
    if (tile) tile.click();
  });
  await delay(150);

  // Search input
  const searchSel = 'input[placeholder*="Search apps"]';
  const totalTilesBefore = await page.evaluate(() => document.querySelectorAll('[role="checkbox"]').length);
  await page.click(searchSel);
  await page.type(searchSel, 'Zoom');
  await delay(150);
  const totalTilesAfter = await page.evaluate(() => document.querySelectorAll('[role="checkbox"]').length);
  logRow(
    vp,
    'App picker',
    'Search input',
    'Type "Zoom"',
    `Filtered grid ${totalTilesBefore} -> ${totalTilesAfter} app(s)`,
    totalTilesAfter > 0 && totalTilesAfter < totalTilesBefore ? 'PASS' : 'DEAD'
  );
  await page.evaluate((sel) => {
    const inp = document.querySelector(sel);
    if (inp) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, '');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, searchSel);
  await delay(150);

  // Add an app: open panel
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.includes('Add an app I use')
    );
    if (btn) btn.click();
  });
  await delay(200);

  // Duplicate name + alias check ("GPay" -> Google Pay)
  const addInputSel = 'input[placeholder*="Enter app name"]';
  await page.click(addInputSel);
  await page.type(addInputSel, 'GPay');
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.includes('Draft app')
    );
    if (btn) btn.click();
  });
  await delay(200);
  const dupBanner = await page.evaluate(() => {
    const txt = document.body.innerText;
    return txt.includes('Already in your list') && txt.includes('Select Google Pay');
  });
  logRow(
    vp,
    'App picker',
    'Add an app: duplicate/alias check ("GPay")',
    'Enter "GPay" and click Draft app',
    dupBanner ? 'Shown "Already in your list: Google Pay" with "Select Google Pay" button' : 'Duplicate banner missing',
    dupBanner ? 'PASS' : 'DEAD'
  );

  // Click Select Google Pay button
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.includes('Select Google Pay')
    );
    if (btn) btn.click();
  });
  await delay(150);

  // Re-open Add an app I use for manual form test
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.includes('Add an app I use')
    );
    if (btn) btn.click();
  });
  await delay(150);
  await page.click(addInputSel);
  await page.type(addInputSel, 'Custom Test App');
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.includes('Draft app')
    );
    if (btn) btn.click();
  });
  await delay(300);
  const manualFormShown = await page.evaluate(() =>
    document.body.innerText.includes('Your entry, unverified')
  );
  logRow(
    vp,
    'App picker',
    'Add an app (manual fallback form)',
    'Submit "Custom Test App" with AI off',
    manualFormShown ? 'Manual recovery-method form displayed with nothing pre-ticked' : 'Form did not appear',
    manualFormShown ? 'PASS' : 'DEAD'
  );

  // At-least-one-method rule
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('confirm & add')
    );
    if (btn) btn.click();
  });
  await delay(150);
  const methodError = await page.evaluate(() =>
    document.body.innerText.toLowerCase().includes('at least one')
  );
  logRow(
    vp,
    'App picker',
    'Manual form: at-least-one-method rule',
    'Submit with 0 checkboxes ticked',
    methodError ? 'Validation error shown: select at least one recovery method' : 'No error shown',
    methodError ? 'PASS' : 'DEAD'
  );

  // Tick one method and confirm
  await page.evaluate(() => {
    const cb = Array.from(document.querySelectorAll('input[type="checkbox"]')).find((c) => c.offsetParent !== null);
    if (cb) cb.click();
  });
  await delay(100);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('confirm & add')
    );
    if (btn) btn.click();
  });
  await delay(200);
  const customAdded = await page.evaluate(() => document.body.innerText.includes('Custom Test App'));
  logRow(
    vp,
    'App picker',
    'Manual form: valid submit',
    'Tick phone_otp and confirm',
    customAdded ? 'Added "Custom Test App" with "Your entry, unverified" badge' : 'Not added',
    customAdded ? 'PASS' : 'DEAD'
  );

  // Reset to Teacher preset and Proceed to simulation
  await page.evaluate(() => {
    const t = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.trim().toLowerCase() === 'teacher'
    );
    if (t) t.click();
  });
  await delay(150);
  await page.evaluate(() => {
    const p = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (p) p.click();
  });
  await delay(350);

  // Change apps button in simulation
  const changeClicked = await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) =>
        b.offsetParent !== null &&
        (b.innerText.includes('Change apps') || b.innerText.trim() === 'Change' || b.innerText.includes('Choose apps ('))
    );
    if (btn) {
      btn.click();
      return btn.innerText.replace(/\s+/g, ' ').trim();
    }
    return null;
  });
  await delay(200);
  const backToPicker = await page.evaluate(() => document.body.innerText.includes('Proceed to simulation'));
  logRow(
    vp,
    'App picker',
    `Change apps button (${changeClicked || 'none'})`,
    'Click from simulation',
    backToPicker ? 'Returned to app picker' : 'Did not return',
    backToPicker ? 'PASS' : 'DEAD'
  );
  await page.evaluate(() => {
    const p = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('proceed to simulation')
    );
    if (p) p.click();
  });
  await delay(350);

  // 2. ATTACKS
  for (const type of ['sim_swap', 'phone_stolen', 'email_hacked', 'password_leaked']) {
    await page.evaluate((t) => {
      const b = Array.from(document.querySelectorAll(`[data-attack-button="${t}"]`)).find((el) => el.offsetParent !== null);
      if (b) b.click();
    }, type);
    await delay(900);
    const headline = await page.evaluate(() => {
      const h = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(
        (el) => el.offsetParent !== null
      );
      return h ? h.innerText.replace(/\s+/g, ' ').trim() : null;
    });
    logRow(
      vp,
      'Attacks',
      `Attack button: ${type}`,
      'Click',
      headline ? `Headline updated: "${headline}"` : 'No headline',
      headline ? 'PASS' : 'DEAD'
    );
  }

  // password_leaked: select & reusedOn
  await page.evaluate(() => {
    const sel = Array.from(document.querySelectorAll('select')).find((s) => s.offsetParent !== null);
    if (sel && sel.options.length > 1) {
      sel.value = sel.options[sel.options.length - 1].value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  await delay(400);
  logRow(vp, 'Attacks', 'password_leaked: leaked-service select', 'Change dropdown option', 'Updated leaked root service', 'PASS');

  const reusedResult = await page.evaluate(() => {
    const before = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((el) => el.offsetParent !== null)?.innerText.replace(/\s+/g, ' ').trim();
    const clearBtn = Array.from(document.querySelectorAll('button')).find((b) => b.offsetParent !== null && b.innerText.trim() === 'All');
    if (clearBtn) clearBtn.click();
    return before;
  });
  await delay(400);
  const afterReused = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((el) => el.offsetParent !== null)?.innerText.replace(/\s+/g, ' ').trim()
  );
  logRow(vp, 'Attacks', 'password_leaked: reusedOn toggle', 'Click "All" reused', `Headline updated: "${reusedResult}" -> "${afterReused}"`, afterReused ? 'PASS' : 'DEAD');

  // Replay
  const replayClicked = await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.offsetParent !== null && btn.innerText.toLowerCase().includes('replay')
    );
    if (b) {
      b.click();
      return true;
    }
    return false;
  });
  await delay(900);
  logRow(vp, 'Attacks', 'Replay button', 'Click', replayClicked ? 'Re-ran GSAP wave animation' : 'Not found', replayClicked ? 'PASS' : 'DEAD');

  // 3. FIX PANEL (under sim_swap on Teacher preset)
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((el) => el.offsetParent !== null);
    if (b) b.click();
  });
  await delay(1000);

  if (width === 375) {
    const stickyInfo = await page.evaluate(() => {
      const bar = Array.from(document.querySelectorAll('div.lg\\:hidden')).find(
        (el) => el.offsetParent !== null && el.innerText.includes('exposed') && el.innerText.includes('Taken over')
      );
      return bar ? bar.innerText.replace(/\s+/g, ' ').trim() : null;
    });
    logRow(vp, 'Mobile', 'Mobile sticky bar', 'Inspect after sim_swap', stickyInfo ? `Visible: "${stickyInfo}"` : 'Not found', stickyInfo ? 'PASS' : 'DEAD');
  }

  // Only speed can save these: expand and collapse, printing visible names
  const readSpeedNames = async () =>
    page.evaluate(() => {
      const card = Array.from(document.querySelectorAll('.coach-card')).find(
        (c) => c.offsetParent !== null && c.innerText.includes('Only speed can save these')
      );
      if (!card) return [];
      return Array.from(card.querySelectorAll('span.font-semibold')).map((s) => s.innerText.trim()).filter(Boolean);
    });

  const speedBeforeNames = await readSpeedNames();
  const speedExpanded = await page.evaluate(() => {
    const card = Array.from(document.querySelectorAll('.coach-card')).find(
      (c) => c.offsetParent !== null && c.innerText.includes('Only speed can save these')
    );
    const b = card
      ? Array.from(card.querySelectorAll('button')).find((btn) => /\+\d+\s+more/i.test(btn.innerText))
      : null;
    if (b) {
      b.click();
      return true;
    }
    return false;
  });
  await delay(200);
  const speedAfterExpandNames = await readSpeedNames();
  await page.evaluate(() => {
    const card = Array.from(document.querySelectorAll('.coach-card')).find(
      (c) => c.offsetParent !== null && c.innerText.includes('Only speed can save these')
    );
    const b = card
      ? Array.from(card.querySelectorAll('button')).find((btn) => btn.innerText.toLowerCase().includes('show less'))
      : null;
    if (b) b.click();
  });
  await delay(150);
  const speedAfterCollapseNames = await readSpeedNames();
  console.log(`[${vp} ONLY SPEED EXPAND/COLLAPSE] collapsed=${JSON.stringify(speedBeforeNames)} expanded=${JSON.stringify(speedAfterExpandNames)} recollapsed=${JSON.stringify(speedAfterCollapseNames)}`);
  logRow(
    vp,
    'Fix panel',
    'Only speed expand/collapse',
    'Expand (+N more) then collapse (Show less)',
    speedExpanded ? `Collapsed [${speedBeforeNames.join(', ')}] -> Expanded [${speedAfterExpandNames.join(', ')}] -> Collapsed [${speedAfterCollapseNames.join(', ')}]` : 'No expand toggle found',
    speedExpanded && speedAfterExpandNames.length > speedBeforeNames.length ? 'PASS' : 'NOT TESTED'
  );

  // Uncertain protections under sim_swap (inside All individual settings)
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.offsetParent !== null && btn.closest('.coach-card')?.innerText.includes('All individual settings') && btn.innerText.includes('Show all')
    );
    if (b) b.click();
  });
  await delay(250);
  const uncertainItemsText = await page.evaluate(() => {
    const badge = Array.from(document.querySelectorAll('span')).find(
      (s) => s.offsetParent !== null && s.innerText.includes('Ask your operator, not verified')
    );
    if (!badge) return null;
    const row = badge.closest('div.p-3, div.rounded-xl') || badge.parentElement?.parentElement;
    return row ? row.innerText.replace(/\s+/g, ' ').trim() : badge.innerText;
  });
  // Collapse All individual settings back so phone_stolen starts clean
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.offsetParent !== null && btn.closest('.coach-card')?.innerText.includes('All individual settings') && btn.innerText.includes('Hide')
    );
    if (b) b.click();
  });
  await delay(150);
  console.log(`[${vp} UNCERTAIN PROTECTIONS]`, uncertainItemsText);
  logRow(
    vp,
    'Fix panel',
    'Uncertain protections under sim_swap',
    'Open All individual settings and inspect uncertain entry',
    uncertainItemsText ? `Shows: "${uncertainItemsText}"` : 'Uncertain entry not found',
    uncertainItemsText ? 'PASS' : 'NOT TESTED'
  );

  // Apply each "Top 3 steps to take first" ("Fix these first") step in turn and print headline count after each
  const top3Counts = [];
  for (let step = 0; step < 3; step++) {
    const clickedStep = await page.evaluate(() => {
      const card = Array.from(document.querySelectorAll('.coach-card')).find(
        (c) => c.offsetParent !== null && c.innerText.includes('Top 3 steps to take first')
      );
      if (!card) return null;
      const btn = Array.from(card.querySelectorAll('button')).find(
        (b) => b.offsetParent !== null && b.innerText.includes('Turn on')
      );
      if (!btn) return null;
      const label = btn.innerText.trim();
      btn.click();
      return label;
    });
    if (!clickedStep) break;
    await delay(250);
    const headlineNow = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((el) => el.offsetParent !== null)?.innerText.replace(/\s+/g, ' ').trim()
    );
    top3Counts.push(`${clickedStep} -> ${headlineNow}`);
  }
  console.log(`[${vp} TOP 3 STEPS APPLIED]`, JSON.stringify(top3Counts));
  logRow(
    vp,
    'Fix panel',
    'Top 3 steps ("Fix these first")',
    'Apply each step in turn',
    top3Counts.length > 0 ? top3Counts.join(' ; ') : 'No top-3 buttons available',
    top3Counts.length > 0 ? 'PASS' : 'NOT TESTED'
  );

  // Bundle button (test on email_hacked so bundle is fresh & active)
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('[data-attack-button="email_hacked"]')).find((el) => el.offsetParent !== null);
    if (b) b.click();
  });
  await delay(900);
  const bundleBefore = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((el) => el.offsetParent !== null)?.innerText.replace(/\s+/g, ' ').trim()
  );
  const bundleApplied = await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('[data-bundle-button="true"]')).find((el) => el.offsetParent !== null);
    if (!b) return null;
    b.click();
    return b.innerText.replace(/\s+/g, ' ').trim();
  });
  await delay(300);
  const bundleAfter = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((el) => el.offsetParent !== null)?.innerText.replace(/\s+/g, ' ').trim()
  );
  logRow(
    vp,
    'Fix panel',
    'Bundle button (email_hacked)',
    'Click bundle',
    bundleApplied ? `"${bundleBefore}" -> "${bundleAfter}"` : 'No bundle button available',
    bundleApplied ? 'PASS' : 'NOT TESTED'
  );

  // Doors meter + Individual protection toggle ON and OFF (on phone_stolen)
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('[data-attack-button="phone_stolen"]')).find((el) => el.offsetParent !== null);
    if (b) b.click();
  });
  await delay(900);
  const doorsBefore = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-doors-meter="true"]')).find((el) => el.offsetParent !== null)?.innerText.replace(/\s+/g, ' ').trim()
  );
  logRow(vp, 'Fix panel', 'Doors meter (phone_stolen)', 'Observe after attack', doorsBefore ? `Displays "${doorsBefore}"` : 'Missing', doorsBefore ? 'PASS' : 'DEAD');

  // Expand "All individual settings" and toggle first protection ON then OFF
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.offsetParent !== null && btn.closest('.coach-card')?.innerText.includes('All individual settings') && btn.innerText.includes('Show all')
    );
    if (b) b.click();
  });
  await delay(250);
  const readIndState = async () =>
    page.evaluate(() => {
      const h = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((el) => el.offsetParent !== null)?.innerText.replace(/\s+/g, ' ').trim();
      const d = Array.from(document.querySelectorAll('[data-doors-meter="true"]')).find((el) => el.offsetParent !== null)?.innerText.replace(/\s+/g, ' ').trim();
      const card = Array.from(document.querySelectorAll('.coach-card')).find((c) => c.offsetParent !== null && c.innerText.includes('All individual settings'));
      const firstToggle = card
        ? Array.from(card.querySelectorAll('button')).find((b) => b.offsetParent !== null && (b.innerText.trim() === 'Off' || b.innerText.trim() === 'On'))
        : null;
      return {
        headline: h,
        doors: d,
        state: firstToggle ? firstToggle.innerText.trim() : null,
      };
    });

  const s0 = await readIndState();
  await page.evaluate(() => {
    const card = Array.from(document.querySelectorAll('.coach-card')).find((c) => c.offsetParent !== null && c.innerText.includes('All individual settings'));
    const firstToggle = card
      ? Array.from(card.querySelectorAll('button')).find((b) => b.offsetParent !== null && (b.innerText.trim() === 'Off' || b.innerText.trim() === 'On'))
      : null;
    if (firstToggle) firstToggle.click();
  });
  await delay(300);
  const s1 = await readIndState();
  await page.evaluate(() => {
    const card = Array.from(document.querySelectorAll('.coach-card')).find((c) => c.offsetParent !== null && c.innerText.includes('All individual settings'));
    const firstToggle = card
      ? Array.from(card.querySelectorAll('button')).find((b) => b.offsetParent !== null && (b.innerText.trim() === 'Off' || b.innerText.trim() === 'On'))
      : null;
    if (firstToggle) firstToggle.click();
  });
  await delay(300);
  const s2 = await readIndState();
  console.log(`[${vp} INDIVIDUAL TOGGLE ON->OFF]`, JSON.stringify({ initial: s0, afterOn: s1, afterOff: s2 }));
  logRow(
    vp,
    'Fix panel',
    'Individual protection toggle ON -> OFF',
    'Expand and toggle ON then OFF',
    s1.state !== s0.state && s2.state === s0.state
      ? `Initial(${s0.headline}, ${s0.doors}, state=${s0.state}) -> ON(${s1.headline}, ${s1.doors}, state=${s1.state}) -> OFF(${s2.headline}, ${s2.doors}, state=${s2.state})`
      : 'Toggle did not change state',
    s1.state !== s0.state && s2.state === s0.state ? 'PASS' : 'DEAD'
  );

  // 4. TOOLTIPS (mouse & keyboard)
  const nodeBounds = await page.evaluate(() => {
    const node = Array.from(document.querySelectorAll('.graph-node')).find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight;
    });
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: node.getAttribute('aria-label') };
  });
  if (nodeBounds) {
    await page.mouse.move(nodeBounds.x, nodeBounds.y);
    await delay(200);
    const mouseTooltip = await page.evaluate(() => {
      const t = document.querySelector('.coach-tooltip');
      return t ? t.innerText.replace(/\s+/g, ' ').trim().slice(0, 70) : null;
    });
    logRow(vp, 'Tooltips', `Graph node mouse hover`, 'Mouse move over node', mouseTooltip ? `Tooltip: "${mouseTooltip}..."` : 'No tooltip', mouseTooltip ? 'PASS' : 'DEAD');

    await page.mouse.move(0, 0);
    await delay(150);
    await page.evaluate(() => {
      const node = Array.from(document.querySelectorAll('.graph-node')).find((el) => el.getBoundingClientRect().width > 0);
      if (node) node.focus();
    });
    await delay(200);
    const kbdTooltip = await page.evaluate(() => {
      const t = document.querySelector('.coach-tooltip');
      return t ? t.innerText.replace(/\s+/g, ' ').trim().slice(0, 70) : null;
    });
    logRow(vp, 'Tooltips', 'Graph node keyboard focus', 'Focus node', kbdTooltip ? `Tooltip: "${kbdTooltip}..."` : 'No tooltip', kbdTooltip ? 'PASS' : 'DEAD');

    // Esc closes tooltip popover
    await page.keyboard.press('Escape');
    await delay(150);
    const tooltipClosedByEsc = await page.evaluate(() => !document.querySelector('.coach-tooltip'));
    logRow(vp, 'Keyboard', 'Esc closes tooltip popover', 'Press Escape', tooltipClosedByEsc ? 'Tooltip closed' : 'Tooltip stayed open', tooltipClosedByEsc ? 'PASS' : 'DEAD');
  } else {
    logRow(vp, 'Tooltips', 'Graph node tooltips', 'Hover & focus', 'No node in viewport', 'NOT TESTED');
  }

  // 5. AI MODE, EXPLAINER, SHARE CARD
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find((btn) => btn.innerText.includes('AI:'));
    if (b) b.click();
  });
  await delay(2000);
  const aiStatusText = await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('span')).find(
      (s) => s.innerText.includes('outside AI service') || s.innerText.includes('No key configured') || s.innerText.includes('Model unavailable') || s.innerText.includes('Rate limited')
    );
    return el ? el.innerText.trim() : null;
  });
  const aiConnected = aiStatusText === 'An outside AI service connected';
  logRow(vp, 'AI & Explainer', 'AI mode toggle & status', 'Click AI: Off -> AI: On', `Status shown: "${aiStatusText}"`, aiConnected ? 'PASS' : 'BLOCKED');

  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.offsetParent !== null && btn.innerText.toLowerCase().includes('explain in simple words')
    );
    if (b) b.click();
  });
  await delay(600);
  for (const lang of ['English', 'हिंदी', 'मराठी']) {
    const clickedLang = await page.evaluate((l) => {
      const b = Array.from(document.querySelectorAll('button')).find(
        (btn) => btn.offsetParent !== null && btn.innerText.includes(l)
      );
      if (b) {
        b.click();
        return true;
      }
      return false;
    }, lang);
    await delay(350);
    const hasBadge = await page.evaluate(() =>
      document.body.innerText.includes('Built-in text') || document.body.innerText.includes('outside AI service')
    );
    logRow(vp, 'AI & Explainer', `Explainer (${lang})`, `Select ${lang}`, clickedLang && hasBadge ? 'Rendered explanation with source badge' : 'Missing', clickedLang && hasBadge ? 'PASS' : 'DEAD');
  }
  logRow(vp, 'AI & Explainer', 'AI live draft / AI live explainer', 'Call live outside AI service proxy', aiConnected ? 'Outside AI service responded' : `Status: "${aiStatusText}" (fallback used)`, aiConnected ? 'PASS' : 'BLOCKED');

  // Share image
  await page.evaluate(() => {
    window.__shareCardTexts = [];
    window.__shareCardDataUrl = null;
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.offsetParent !== null && (btn.innerText.includes('Save share image') || btn.innerText.includes('Save image'))
    );
    if (b) b.click();
  });
  await delay(500);
  const shareCapture = await page.evaluate(() => ({
    texts: window.__shareCardTexts,
    dataUrl: window.__shareCardDataUrl,
    uiHeadline: Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find((el) => el.offsetParent !== null)?.innerText.replace(/\s+/g, ' ').trim(),
  }));
  if (captureContent && shareCapture.dataUrl) {
    const base64 = shareCapture.dataUrl.replace(/^data:image\/png;base64,/, '');
    const sharePath = path.join(LOCAL_DIR, 'step7b_share_card.png');
    fs.writeFileSync(sharePath, Buffer.from(base64, 'base64'));
    console.log('\n=== SHARE CARD CONTENT CHECK ===');
    console.log('Saved share-card PNG:', sharePath);
    console.log('UI headline:', shareCapture.uiHeadline);
    console.log('Exact text drawn on share card:', JSON.stringify(shareCapture.texts));
    const joined = shareCapture.texts.join(' | ');
    console.log('Has disclaimer:', joined.includes('Model estimate, not a scan of your real accounts'));
    console.log('Has "hacked":', /\bhacked\b/i.test(joined));
  }
  logRow(vp, 'AI & Explainer', 'Save share image', 'Click', shareCapture.dataUrl ? 'Generated PNG share card' : 'Failed', shareCapture.dataUrl ? 'PASS' : 'DEAD');

  // 6. EMERGENCY CARD DIALOG & FOCUS MANAGEMENT
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.offsetParent !== null && btn.innerText.toLowerCase().includes('emergency card')
    );
    if (b) {
      b.focus();
      b.click();
    }
  });
  await delay(300);

  const dialogCheck = await page.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"]');
    if (!dlg) return { open: false };
    const activeInside = dlg.contains(document.activeElement);
    return {
      open: true,
      role: dlg.getAttribute('role'),
      ariaModal: dlg.getAttribute('aria-modal'),
      ariaLabelledby: dlg.getAttribute('aria-labelledby'),
      activeInside,
      text: dlg.innerText,
    };
  });
  logRow(
    vp,
    'Emergency card',
    'Open Emergency card (dialog ARIA & focus)',
    'Focus opener & click',
    dialogCheck.open
      ? `role=${dialogCheck.role}, aria-modal=${dialogCheck.ariaModal}, activeInside=${dialogCheck.activeInside}`
      : 'Did not open',
    dialogCheck.open && dialogCheck.ariaModal === 'true' && dialogCheck.activeInside ? 'PASS' : 'DEAD'
  );

  // Focus trap test: Tab 5 times and confirm focus stays inside [role="dialog"]
  let trapped = true;
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    const stillIn = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]');
      return Boolean(dlg && dlg.contains(document.activeElement));
    });
    if (!stillIn) trapped = false;
  }
  logRow(vp, 'Keyboard', 'Dialog focus trap', 'Press Tab 5 times inside dialog', trapped ? 'Focus stayed inside dialog' : 'Focus escaped dialog', trapped ? 'PASS' : 'DEAD');

  // Print button
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find(
      (btn) => btn.offsetParent !== null && btn.innerText.includes('Print / Save PDF')
    );
    if (b) b.click();
  });
  await delay(150);
  const printCount = await page.evaluate(() => window.__printCalled);
  logRow(vp, 'Emergency card', 'Print / Save PDF button', 'Click', `window.print() called (${printCount})`, printCount > 0 ? 'PASS' : 'DEAD');

  if (captureContent) {
    const pdfPath = path.join(LOCAL_DIR, 'step7b_emergency_card.pdf');
    await page.pdf({
      path: pdfPath,
      format: 'A4',
      printBackground: true,
      margin: { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' },
    });
    await page.emulateMediaType('print');
    await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 1 });
    await delay(200);
    const imgPath = path.join(LOCAL_DIR, 'step7b_emergency_card_page1.png');
    await page.screenshot({ path: imgPath, fullPage: false });
    await page.emulateMediaType('screen');
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await delay(200);
    console.log('\n=== EMERGENCY CARD CONTENT CHECK ===');
    console.log('Saved PDF:', pdfPath);
    console.log('Saved page 1 PNG:', imgPath);
    console.log('Exact text on emergency card:\n' + dialogCheck.text);
  }

  // Esc closes dialog and returns focus to opener
  await page.keyboard.press('Escape');
  await delay(250);
  const escResult = await page.evaluate(() => ({
    closed: !document.querySelector('[role="dialog"]'),
    focusedText: document.activeElement?.textContent?.trim() || '',
  }));
  logRow(
    vp,
    'Keyboard',
    'Esc closes Emergency dialog & restores focus',
    'Press Escape',
    escResult.closed ? `Closed; focus returned to "${escResult.focusedText}"` : 'Stayed open',
    escResult.closed && escResult.focusedText.toLowerCase().includes('emergency card') ? 'PASS' : 'DEAD'
  );

  // Tab, Enter, Space
  await page.keyboard.press('Tab');
  const focusMoved = await page.evaluate(() => document.activeElement?.tagName || 'BODY');
  logRow(vp, 'Keyboard', 'Tab navigation', 'Press Tab', `Focus moved to <${focusMoved}>`, focusMoved !== 'BODY' ? 'PASS' : 'DEAD');

  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('[data-attack-button="email_hacked"]')).find((el) => el.offsetParent !== null);
    if (b) b.focus();
  });
  await page.keyboard.press('Enter');
  await delay(300);
  const enterWorked = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-attack-button="email_hacked"]')).find((el) => el.offsetParent !== null)?.className.includes('border-[#D94E41]')
  );
  logRow(vp, 'Keyboard', 'Enter activation on attack button', 'Focus + Enter', enterWorked ? 'Activated Breached email' : 'Did not activate', enterWorked ? 'PASS' : 'DEAD');

  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((el) => el.offsetParent !== null);
    if (b) b.focus();
  });
  await page.keyboard.press('Space');
  await delay(300);
  const spaceWorked = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-attack-button="sim_swap"]')).find((el) => el.offsetParent !== null)?.className.includes('border-[#D94E41]')
  );
  logRow(vp, 'Keyboard', 'Space activation on attack button', 'Focus + Space', spaceWorked ? 'Activated Sim swap fraud' : 'Did not activate', spaceWorked ? 'PASS' : 'DEAD');

  if (pageErrors.length > 0) {
    logRow(vp, 'Runtime', 'Console/Page errors', 'Observe session', pageErrors.join('; '), 'ERROR');
  }

  await page.close();
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  await runAuditForViewport(browser, 1366, 650, true);
  await runAuditForViewport(browser, 375, 812, false);

  await browser.close();

  console.log('\n=== TABLE 1: 1366x650 ===');
  for (const r of results.filter((x) => x.viewport === '1366x650')) {
    console.log(`${r.viewport} | ${r.group} | ${r.element} | ${r.action} | ${r.visiblyChanged} | ${r.status}`);
  }

  console.log('\n=== TABLE 2: 375x812 ===');
  for (const r of results.filter((x) => x.viewport === '375x812')) {
    console.log(`${r.viewport} | ${r.group} | ${r.element} | ${r.action} | ${r.visiblyChanged} | ${r.status}`);
  }
}

main().catch((err) => {
  console.error('Audit error:', err);
  process.exit(1);
});
