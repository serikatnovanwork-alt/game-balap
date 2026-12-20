import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args],
  defaultViewport: { width: 760, height: 420 },
});
const page = await browser.newPage();
await page.goto('file:///home/user/game-balap/shots/logo-preview.html', { waitUntil: 'networkidle0', timeout: 30000 }).catch(()=>{});
await new Promise((r) => setTimeout(r, 800));
await page.screenshot({ path: '/home/user/game-balap/shots/logo-preview.png' });
console.log('ok');
await browser.close();
process.exit(0);
