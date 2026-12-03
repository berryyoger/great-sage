const assert = require('node:assert/strict');
const { mkdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

// Use an SVG <image> like the material player. Chromium does not propagate
// reduced-motion through every embedded SVG image context.
async function main() {
  const root = join(__dirname, '../..');
  const names = ['fan-motor-section', 'axial-fan-airflow'];
  const out = process.env.FAN_QA_DIR;
  if (out) mkdirSync(out, { recursive: true });
  const launch = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' };
  const browser = await chromium.launch({ ...launch, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
    await page.route('http://fan.test/**', route => {
      const name = new URL(route.request().url()).pathname.slice(1).replace(/\.svg$/, '');
      if (names.includes(name)) return route.fulfill({
        contentType: 'image/svg+xml', body: readFileSync(join(root, 'assets/references', name + '.svg')),
      });
      return route.fulfill({ contentType: 'text/html', body:
        '<style>*{margin:0}svg{width:100%;height:auto;display:block}</style>' +
        '<svg viewBox="0 0 1440 900"><image id="plate" width="1440" height="900"/></svg>' });
    });
    await page.goto('http://fan.test/');
    for (const name of names) {
      for (const reduced of [false, true]) {
        await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
        const src = '/' + name + '.svg' + (reduced ? '#still' : '');
        await page.locator('#plate').evaluate((el, href) => el.setAttribute('href', href), src);
        await page.waitForTimeout(500);
        const path = out && join(out, name + (reduced ? '-still' : '-animated') + '.png');
        const a = await page.screenshot(path ? { path } : {});
        await page.waitForTimeout(350);
        const b = await page.screenshot();
        assert.equal(a.equals(b), reduced, src + (reduced ? ' must stay still' : ' must animate'));
        console.log(src, reduced ? 'still' : 'animated');
      }
    }
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
