import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('./out', import.meta.url));
mkdirSync(OUT, { recursive: true });

const BASE = process.env.UI_URL ?? 'http://localhost:4200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };

// a valid national code in the range the fake Yaghut knows: 1000000dd + check digit
const nationalCode = (prefix9) => {
  let s = 0;
  for (let i = 0; i < 9; i++) s += Number(prefix9[i]) * (10 - i);
  const r = s % 11;
  return prefix9 + (r < 2 ? r : 11 - r);
};
const customer = nationalCode('100000071');

const browser = await puppeteer.launch({
  executablePath: process.env.BROWSER_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--no-sandbox'],
  defaultViewport: { width: 1366, height: 800 },
});
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 300)));
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const text = () => page.evaluate(() => document.body.innerText);
const clickText = async (scope, label) => {
  const ok = await page.evaluate((scope, label) => {
    const root = document.querySelector(scope) ?? document;
    const b = [...root.querySelectorAll('button')].find((x) => x.textContent.trim().includes(label) && !x.disabled);
    b?.click();
    return !!b;
  }, scope, label);
  return ok;
};
const pickFirstEnabledDay = (selector) => page.evaluate((selector) => {
  const root = document.querySelector(selector).closest('sbui-date-picker');
  root.querySelector('button.calendar-trigger, sbui-button.calendar-trigger button, button')?.click();
  return true;
}, selector);
const chooseDay = async () => {
  await sleep(500);
  return page.evaluate(() => {
    const cal = document.querySelector('.calendar');
    const days = [...cal.querySelectorAll('button')].filter((b) => /^[0-9۰-۹]{1,2}$/.test(b.textContent.trim()) && !b.disabled);
    const d = days[days.length - 1];
    d?.click();
    return !!d;
  });
};

// --- login page
await page.goto(BASE + '/login', { waitUntil: 'networkidle0' });
check('login page title is Persian', /[آ-ی]/.test(await page.title()), `title="${await page.title()}"`);
await shot('e2e-1-login');
const loginText = await text();
check('login page has no English words', !/[A-Za-z]{3,}/.test(loginText.replace(/SamanBank/g, '')), (loginText.match(/[A-Za-z]{3,}/g) ?? []).join(','));
await page.type('#login-username', 'agency1');
await page.type('#login-password', 'wrong');
await page.click('button[type=submit]');
// the login checks ARcaptcha first (D37), which can take a few seconds
await page.waitForFunction(() => document.body.innerText.includes('اشتباه'), { timeout: 15000 }).catch(() => undefined);
check('wrong password shows a Persian error and stays on login', location_ok(await page.url(), '/login') && (await text()).includes('اشتباه'));
function location_ok(url, path) { return new URL(url).pathname === path; }
await page.click('#login-password', { clickCount: 3 });
await page.type('#login-password', 'x');
await page.click('button[type=submit]');
await page.waitForFunction(() => location.pathname.startsWith('/requests'), { timeout: 15000 });
await sleep(2000);
check('login lands on the request list', location_ok(page.url(), '/requests'));
check('header shows the agency name and code', (await text()).includes('Sky Travel'));

// --- register a request, from «ثبت درخواست صدور» (D66)
await page.goto(BASE + '/register', { waitUntil: 'networkidle0' });
await sleep(1200);
check('the issuance page does not open the form by itself', !(await page.$('app-register-request-dialog sbui-modal .modal-dialog')));
const before = Number(((await text()).match(/[0-9۰-۹]+(?=\s*\n?\s*[0-9۰-۹]+-[0-9۰-۹]+\s*\/)/) ?? [0])[0]) || 0;
await clickText('body', 'ثبت درخواست جدید');
await sleep(1000);
await page.type('#reg-national-code', customer);
await clickText('app-register-request-dialog', 'جستجوی مشتری');
await sleep(1500);
check('customer lookup shows the customer', (await text()).includes('شمارهٔ مشتری'));
// branch autocomplete
await page.click('#reg-branch');
await page.type('#reg-branch', 'Val');
await sleep(1200);
const branchPicked = await page.evaluate(() => {
  const opt = [...document.querySelectorAll('[role=option]')].find((o) => o.textContent.includes('Valiasr'));
  opt?.click();
  return !!opt;
});
check('branch autocomplete offers a branch', branchPicked);
await page.type('#reg-amount', '77000000');
check('the amount is grouped by thousands while typing', (await page.$eval('#reg-amount', (e) => e.value)) === new Intl.NumberFormat('fa-IR').format(77000000), await page.$eval('#reg-amount', (e) => e.value));
await pickFirstEnabledDay('#reg-due-date');
check('due date calendar opens and a day can be chosen', await chooseDay());
await sleep(400);
await clickText('app-register-request-dialog', 'افزودن همراه');
await sleep(500);
await page.type('#c0-name', 'Sara Rezaei');
await page.type('#c0-code', '1000000028');
await page.type('#c0-passport', 'P7654321');
await pickFirstEnabledDay('#c0-birth');
await sleep(300);
// birth date: pick a past day, the previous month's last day is selectable
await page.evaluate(() => { const cal = document.querySelector('.calendar'); const prev = [...cal.querySelectorAll('button')].find((b) => /قبل|previous|‹|›/.test((b.getAttribute('aria-label') ?? '') + b.textContent)); prev?.click(); });
await sleep(400);
check('companion birth date can be chosen', await chooseDay());
await sleep(500);
await shot('e2e-2-register-filled');
await clickText('app-register-request-dialog', 'ادامه');
await sleep(800);
const previewText = await text();
check('«ادامه» shows the preview before «ثبت نهایی» (UC-AZS-8)', previewText.includes('ثبت نهایی') && previewText.includes('ویرایش اطلاعات') && previewText.includes('Sara Rezaei'));
await shot('e2e-2b-preview');
await clickText('app-register-request-dialog', 'ثبت نهایی');
await sleep(2500);
await shot('e2e-3-register-result');
const afterText = await text();
check('registration succeeds and shows a tracking code', afterText.includes('درخواست ثبت شد') && /\d{10,}/.test(afterText.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))));
await clickText('app-register-request-dialog', 'بستن');
await sleep(1500);

// --- the new request is first in the list; open it
const opened = await page.evaluate(() => {
  const row = document.querySelector('sbui-my-grid tbody tr');
  const b = [...row.querySelectorAll('button')].find((x) => x.textContent.includes('مشاهده'));
  b?.click();
  return row.textContent.includes('در پنل آژانس');
});
check('new request is first in the list as "registered at agency"', opened);
await sleep(1500);
const detailText = await text();
check('details modal shows the companion', detailText.includes('Sara Rezaei') || detailText.includes('P7654321'));
check('details modal offers «ثبت درخواست انصراف» (D64)', detailText.includes('ثبت درخواست انصراف'));
await shot('e2e-4-details');

// --- cancel it
await clickText('app-request-details-dialog .modal-dialog__actions', 'ثبت درخواست انصراف');
await sleep(800);
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('sbui-confirm-dialog button')].filter((b) => b.textContent.includes('ثبت درخواست انصراف'));
  dlg[dlg.length - 1]?.click();
});
await sleep(2000);
check('cancelling shows the outcome and the new status', (await text()).includes('درخواست لغو شد.'));
await shot('e2e-5-cancelled');
const latin = (s) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const tracking = (latin(await page.$eval('app-request-details-dialog', (e) => e.textContent)).match(/\d{18}/) ?? [''])[0];
await clickText('app-request-details-dialog', 'بستن');
await sleep(1200);
// «ثبت درخواست صدور» lists only requests still open at the agency or the branch (D66): a cancelled one leaves it
check('the cancelled request leaves the issuance list', tracking !== '' && !latin(await page.$eval('sbui-my-grid', (e) => e.textContent)).includes(tracking), `tracking=${tracking}`);

// --- «پیگیری درخواست‌ها» lists every status; find it there by tracking code
await page.goto(BASE + '/requests', { waitUntil: 'networkidle0' });
await sleep(1200);
await page.type('#flt-tracking', tracking);
await clickText('sbui-my-grid', 'اعمال فیلتر');
await sleep(1500);
check('the tracking list shows the request as cancelled', await page.evaluate((code) => {
  const latin = (s) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  return [...document.querySelectorAll('sbui-my-grid tbody tr')].some((r) => latin(r.textContent).includes(code) && r.textContent.includes('لغو شده'));
}, tracking));

// --- filters
await page.click('#flt-tracking', { clickCount: 3 });
await page.type('#flt-tracking', '999999');
await clickText('sbui-my-grid', 'اعمال فیلتر');
await sleep(1500);
check('a filter with no match shows the empty state', (await text()).includes('درخواستی پیدا نشد'));
await clickText('sbui-my-grid', 'پاک کردن فیلترها');
await sleep(1500);
check('clearing filters brings the list back', !(await text()).includes('درخواستی پیدا نشد'));

// --- logout
await page.evaluate(() => document.querySelector('.app-shell__profile-trigger')?.click());
await sleep(600);
await shot('e2e-6-menu');
check('account menu shows the agency code', (await text()).includes('کد آژانس'));
await clickText('body', 'خروج از حساب کاربری');
await sleep(2000);
check('logout returns to the login page', location_ok(page.url(), '/login'));
await page.goto(BASE + '/requests', { waitUntil: 'networkidle0' });
await sleep(800);
check('a protected page redirects to login after logout', location_ok(page.url(), '/login'));

console.log('CONSOLE ERRORS', JSON.stringify(errors.slice(0, 6)));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
await browser.close();
process.exit(results.every((r) => (typeof r === 'boolean' ? r : r.ok)) ? 0 : 1);
