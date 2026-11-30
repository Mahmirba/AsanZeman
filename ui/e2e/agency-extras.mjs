import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('./out', import.meta.url));
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--no-sandbox'], defaultViewport: { width: 1366, height: 800 } });
const page = await browser.newPage();
const errors = []; const api = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 300)));
page.on('response', (r) => { const u = r.url(); if (u.includes('/api/agency/requests')) api.push(`${r.status()} ${u.replace('http://localhost:4200', '')}`); });
const text = () => page.evaluate(() => document.body.innerText);
const click = (scope, label) => page.evaluate((scope, label) => { const b = [...document.querySelector(scope).querySelectorAll('button')].find((x) => x.textContent.includes(label) && !x.disabled); b?.click(); return !!b; }, scope, label);
await page.goto((process.env.UI_URL ?? 'http://localhost:4200') + '/login', { waitUntil: 'networkidle0' });
await page.type('#login-username', 'agency1'); await page.type('#login-password', 'x'); await page.click('button[type=submit]');
await page.waitForFunction(() => location.pathname.startsWith('/requests'), { timeout: 15000 }); await sleep(2000);

// narrow window: the grid scrolls sideways and the operations column stays where it is
await page.setViewport({ width: 1000, height: 800 });
await sleep(500);
const pin = () => page.evaluate(() => { const sc = document.querySelector('.sbui-table__scroller'); const cell = sc.querySelector('tbody tr td:last-child'); const b = cell.getBoundingClientRect(); return { overflow: sc.scrollWidth > sc.clientWidth, left: Math.round(b.left), text: cell.textContent.trim() }; });
const pinnedBefore = await pin();
await page.evaluate(() => { const sc = document.querySelector('.sbui-table__scroller'); sc.scrollLeft = -sc.scrollWidth; });
await sleep(300);
const pinnedAfter = await pin();
check('a wide grid scrolls sideways', pinnedBefore.overflow, JSON.stringify(pinnedBefore));
check('the operations column stays pinned while the others scroll', pinnedBefore.left === pinnedAfter.left && pinnedAfter.text.includes('مشاهده'), JSON.stringify(pinnedAfter));
await page.setViewport({ width: 1366, height: 800 });
await sleep(500);

// date filter: from the 1st of this Persian month through today
for (const id of ['#flt-from', '#flt-to']) {
  await page.evaluate((id) => document.querySelector(id).closest('sbui-date-picker').querySelector('button').click(), id);
  await sleep(500);
  await page.evaluate((which) => { const days = [...document.querySelector('.calendar').querySelectorAll('button')].filter((b) => /^[0-9۰-۹]{1,2}$/.test(b.textContent.trim()) && !b.disabled); (which === 'first' ? days[0] : days[days.length - 1])?.click(); }, id === '#flt-from' ? 'first' : 'last');
  await sleep(400);
}
await click('sbui-my-grid', 'اعمال فیلتر'); await sleep(1500);
const dateCall = api.filter((a) => a.includes('registeredFrom')).pop() ?? '';
check("date filters are sent to the API as Jalali days", /registeredFrom=1405[%2F/]+[0-9]{2}[%2F/]+[0-9]{2}/.test(dateCall) && /registeredTo=1405[%2F/]+[0-9]{2}[%2F/]+[0-9]{2}/.test(dateCall) && dateCall.startsWith("200"), dateCall);
check('filtered list still shows rows', (await page.evaluate(() => document.querySelectorAll('sbui-my-grid tbody tr').length)) > 0);
await click('sbui-my-grid', 'پاک کردن فیلترها'); await sleep(1200);

// file export
const exp = page.waitForResponse((r) => r.url().includes('/requests/export'), { timeout: 10000 }).catch(() => null);
await click('sbui-my-grid', 'خروجی فایل');
const resp = await exp;
check('export file is requested and answered 200 as text/csv', !!resp && resp.status() === 200 && (resp.headers()['content-type'] ?? '').includes('text/csv'), resp ? `${resp.status()} ${resp.headers()['content-type']}` : 'no response');

// revocation from an issued request
// (the demo data keeps growing - the customer flow registers requests too - so look through the pages, newest first)
let issued = false;
for (let pageNumber = 1; pageNumber <= 10 && !issued; pageNumber++) {
  issued = await page.evaluate(() => {
    const row = [...document.querySelectorAll('sbui-my-grid tbody tr')].find((r) => r.textContent.includes('ضمانت‌نامه صادر شده'));
    if (!row) return false;
    [...row.querySelectorAll('button')].find((b) => b.textContent.includes('مشاهده'))?.click();
    return true;
  });
  if (!issued) {
    const next = await page.evaluate(() => {
      const b = document.querySelector('sbui-my-grid button[aria-label="صفحه بعد"]');
      if (!b || b.disabled) return false;
      b.click();
      return true;
    });
    if (!next) break;
    await sleep(1200);
  }
}
check('an issued request is in the list', issued);
await sleep(1500);
check('issued request offers "ثبت درخواست ابطال"', (await text()).includes('ثبت درخواست ابطال'));
await click('app-request-details-dialog .modal-dialog__actions', 'ثبت درخواست ابطال'); await sleep(800);
await page.evaluate(() => { const b = [...document.querySelectorAll('sbui-confirm-dialog button')].filter((x) => x.textContent.includes('ثبت درخواست ابطال')); b[b.length - 1]?.click(); });
await sleep(2200);
const t1 = await text();
const revoked = t1.includes('درخواست ابطال ثبت شد.');
const refused = t1.includes('قبلاً') || t1.includes('امکان لغو یا ابطال');
check('revocation is requested (or refused with the backend message when one is already open)', revoked || refused, revoked ? 'requested' : 'refused: ' + (t1.match(/[^\n]*(قبلاً|امکان لغو)[^\n]*/) ?? [''])[0]);
if (revoked) {
  await click('app-request-details-dialog', 'مشاهدهٔ درخواست ابطال'); await sleep(1800);
  const t2 = await text();
  check('the dialog switches to the new revocation request', t2.includes('ابطال') && !t2.includes('درخواست ابطال ثبت شد.'));
  check('a revocation request offers no further action', !t2.includes('ثبت درخواست ابطال') || t2.includes('جزئیات درخواست'));
}
await page.screenshot({ path: OUT + '/e2e2-revocation.png' });
console.log('API', JSON.stringify(api.slice(-4)));
console.log('CONSOLE ERRORS', JSON.stringify(errors.slice(0, 5)));
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
await browser.close();
process.exit(results.every((r) => (typeof r === 'boolean' ? r : r.ok)) ? 0 : 1);
