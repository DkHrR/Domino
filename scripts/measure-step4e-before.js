import puppeteer from 'puppeteer-core';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 650, deviceScaleFactor: 1 });
  await page.goto('http://localhost:3001', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 400));

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.offsetParent !== null && b.innerText.toLowerCase().includes('sim swap fraud')
    );
    if (btn) btn.click();
  });
  await new Promise((r) => setTimeout(r, 1000));

  const m = await page.evaluate(() => {
    const header = document.querySelector('header');
    const title = header?.querySelector('h1');
    const tagline = header?.querySelector('p');
    const main = document.querySelector('main');
    const attackSec = document.querySelector('section[aria-label="Attack Vector Selection"]');
    const attackButtonsRow = attackSec?.querySelector('div > div');
    const replayRow = attackSec?.querySelector('button svg.lucide-rotate-ccw')?.closest('div');
    const grid = main?.querySelector('.grid');
    const summaryPanel = Array.from(
      document.querySelectorAll('section[aria-label="Cascade Blast Radius Status"]')
    )
      .find((el) => el.offsetParent !== null)
      ?.querySelector('.glass-panel');
    const headlineEl = Array.from(document.querySelectorAll('[data-cascade-headline="true"]')).find(
      (el) => el.offsetParent !== null
    );
    const box = (el) =>
      el
        ? {
            top: Math.round(el.getBoundingClientRect().top),
            bottom: Math.round(el.getBoundingClientRect().bottom),
            height: Math.round(el.getBoundingClientRect().height),
          }
        : null;
    const cs = (el) => (el ? getComputedStyle(el) : null);

    return {
      header: box(header),
      headerTitle: box(title),
      tagline: box(tagline),
      mainPaddingTop: cs(main)?.paddingTop,
      attackSection: box(attackSec),
      attackButtonsRow: box(attackButtonsRow),
      replayRow: box(replayRow),
      gridTop: box(grid)?.top,
      summaryPanelTop: box(summaryPanel)?.top,
      summaryPanelPaddingTop: cs(summaryPanel)?.paddingTop,
      headline: box(headlineEl),
    };
  });

  console.log('BEFORE_MEASURE_1366x650:', JSON.stringify(m, null, 2));
  await browser.close();
}

run();
