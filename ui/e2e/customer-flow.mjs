// Real-browser check of the customer panel against the running stack (backend :8080 with the fake services, `npm start`).
// The fake Notifier accepts the code 1234. The script registers its own requests as the demo agency, so every run has
// one request waiting for its inquiries: customer 1000000011 passes all of them, 1000000214 is on the blacklist.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('./out', import.meta.url));
mkdirSync(OUT, { recursive: true });

const BASE = process.env.UI_URL ?? 'http://localhost:4200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };

// --- as the agency (REST): make sure each customer has a request waiting for its inquiries
async function api(path, options = {}) {
  const response = await fetch(BASE + '/api' + path, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) } });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}
const agency = await api('/auth/agency/login', { method: 'POST', body: JSON.stringify({ username: 'agency1', password: 'x', arcaptchaToken: '000000000000000000000000000000' }) });
const bearer = { Authorization: 'Bearer ' + agency.body.accessToken };
const register = (nationalCode) =>
  api('/agency/requests', { method: 'POST', headers: bearer, body: JSON.stringify({ nationalCode, branchCode: '0123', amount: 50000000, dueDate: '1406/01/20' }) });
// the request to open for each customer: the one registered here, or (409) the one already open at the agency.
// Other requests of the same customer (seed data, earlier runs) may share its status with their inquiries already done.
const waiting = {};
for (const code of ['1000000011', '1000000214']) {
  let made = await register(code);
  if (made.status === 409) {
    // a registration for the same customer within the last 10 s (D47) is refused too; wait it out once
    await new Promise((r) => setTimeout(r, 11000));
    made = await register(code);
  }
  check(`agency registered a request for ${code} (or one is open)`, made.status === 201 || made.status === 200 || made.status === 409, `status ${made.status}`);
  if (made.body.trackingCode) waiting[code] = made.body.trackingCode;
  else {
    const open = await api(`/agency/requests?nationalCode=${code}&status=REGISTERED_AT_AGENCY&size=50`, { headers: bearer });
    waiting[code] = open.body.items?.[0]?.trackingCode ?? '';
  }
}
/** Clicks «ادامه عملیات» on the row of the request with this tracking code (digits in any script). */
const openWaiting = (trackingCode) => page.evaluate((code) => {
  const latin = (s) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const row = [...document.querySelectorAll('sbui-my-grid tbody tr')].find((r) => code && latin(r.textContent).includes(code));
  const go = row && [...row.querySelectorAll('button')].find((b) => b.textContent.includes('ادامه عملیات') && !b.disabled);
  go?.click();
  return !!go;
}, trackingCode);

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
const clickText = (scope, label) => page.evaluate((scope, label) => {
  const root = document.querySelector(scope) ?? document;
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent.trim().includes(label) && !x.disabled);
  b?.click();
  return !!b;
}, scope, label);
const typeInto = async (selector, value) => {
  await page.focus(selector);
  await page.$eval(selector, (input) => { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.type(selector, value);
};

async function signIn(username, code = '1234') {
  await page.goto(BASE + '/customer/login', { waitUntil: 'networkidle0' });
  await typeInto('#login-national-code', username);
  await page.click('button[type=submit]');
  await page.waitForSelector('#login-code', { timeout: 15000 });
  await typeInto('#login-code', code);
  await page.click('button[type=submit]');
}

// --- sign in: step 1 shows the code step with a countdown
await page.goto(BASE + '/customer/login', { waitUntil: 'networkidle0' });
check('customer login page is the customer panel', (await text()).includes('پنل مشتریان'));
await typeInto('#login-national-code', '1000000011');
await page.click('button[type=submit]');
await page.waitForSelector('#login-code', { timeout: 15000 });
check('the code step shows a countdown', /زمان باقی‌مانده/.test(await text()));
await shot('c1-code-step');

// --- a wrong code is refused with the backend's Persian message and keeps the page
await typeInto('#login-code', '0000');
await page.click('button[type=submit]');
await sleep(1500);
const afterWrong = await page.evaluate(() => ({ error: document.querySelector('.sbui-login__error')?.textContent?.trim() ?? '', path: location.pathname }));
check('a wrong code shows a Persian error and stays on the page', afterWrong.error.length > 0 && /[\u0600-\u06FF]/.test(afterWrong.error) && afterWrong.path === '/customer/login', afterWrong.error);

// --- the right code opens the customer list
await typeInto('#login-code', '1234');
await page.click('button[type=submit]');
await page.waitForFunction(() => location.pathname === '/customer/requests', { timeout: 15000 });
await sleep(2500);
await shot('c2-list');
const list = await page.evaluate(() => ({
  header: document.querySelector('sbui-page-header')?.textContent ?? '',
  rows: document.querySelectorAll('sbui-my-grid tbody tr').length,
  menu: [...document.querySelectorAll('nav a')].map((a) => a.textContent.trim()),
  profile: document.querySelector('.app-shell__user-name')?.textContent?.trim() ?? '',
}));
check('customer list uses the page header and shows rows', list.header.includes('تکمیل / پیگیری درخواست') && list.rows > 0, `${list.rows} rows`);
check('the page shows the customer name, customer number and national code', await page.evaluate(() => {
  const card = document.querySelector('[aria-label="مشخصات مشتری"]')?.textContent ?? '';
  return card.includes('شمارهٔ مشتری') && card.includes('کد ملی');
}));
check('the menu is the customer menu only', list.menu.some((t) => t.includes('تکمیل / پیگیری درخواست')) && !list.menu.some((t) => t.includes('پیگیری درخواست‌ها')), JSON.stringify(list.menu));
check('the header says مشتری, not an agency', list.profile === 'مشتری', list.profile);

// --- the agency panel is closed to a customer
await page.goto(BASE + '/requests', { waitUntil: 'networkidle0' });
await sleep(1000);
check('a customer cannot open the agency list (sent to their own)', new URL(page.url()).pathname.startsWith('/customer/requests'), page.url());

// --- open the request that waits for its inquiries (a dialog over the list, never another page)
await page.goto(BASE + '/customer/requests', { waitUntil: 'networkidle0' });
await sleep(2000);
const opened = await openWaiting(waiting['1000000011']);
check('there is a request waiting for its inquiries', opened);
await page.waitForSelector('app-customer-request-dialog .modal-dialog', { timeout: 10000 });
await sleep(1000);
check('the request opens in a dialog, URL unchanged', new URL(page.url()).pathname === '/customer/requests');
check('the dialog offers to start the inquiries', await clickText('app-customer-request-dialog', 'شروع استعلام'));
await sleep(600);
await shot('c3-inquiries-running');
check('all nine inquiries are listed', (await page.evaluate(() => document.querySelectorAll('.inquiry__item').length)) === 9);
await page.waitForSelector('app-customer-request-dialog sbui-alert[role=status]', { timeout: 60000 });
await shot('c4-inquiries-done');
const done = await page.evaluate(() => document.querySelector('app-customer-request-dialog sbui-alert[role=status]')?.textContent ?? '');
check('a passing customer is told the inquiries succeeded', done.includes('با موفقیت انجام شد'));
check('every inquiry shows its result', (await page.evaluate(() => [...document.querySelectorAll('.inquiry__item')].filter((i) => /تأیید شد/.test(i.textContent)).length)) === 9);

// --- «شرایط و ضوابط» before the collateral (UC-AZS-9, steps 5 and 6)
await page.waitForFunction(() => document.querySelector('app-customer-request-dialog')?.textContent.includes('شرایط و ضوابط'), { timeout: 20000 });
check('the terms come before the collateral', !(await page.$('app-collateral-panel')));
const continueDisabled = () => page.evaluate(() => [...document.querySelectorAll('app-customer-request-dialog button')].find((b) => b.textContent.trim() === 'ادامه')?.disabled);
check('«ادامه» waits for «قبول شرایط»', (await continueDisabled()) === true);
await page.evaluate(() => [...document.querySelectorAll('app-customer-request-dialog sbui-checkbox')].find((c) => c.textContent.includes('قبول شرایط'))?.querySelector('input')?.click());
await sleep(300);
check('ticking «قبول شرایط» enables «ادامه»', (await continueDisabled()) === false);
await shot('c4a-terms');
await clickText('app-customer-request-dialog', 'ادامه');
await sleep(500);

// --- the collateral step: 20 % cash from the first deposit, the pledge on the expensive one (the fake Yaghut has D-100, D-200, D-300)
await page.waitForSelector('app-collateral-panel .collateral__item', { timeout: 20000 });
await shot('c4b-collateral');
const lists = () => page.evaluate(() => [...document.querySelectorAll('app-collateral-panel .collateral__list')].map((ul) => [...ul.querySelectorAll('li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim())));
const [cashRows, pledgeRows] = await lists();
check('cash lists only the deposits that may give cash', cashRows.length === 2 && !cashRows.some((r) => r.includes('D-300')), JSON.stringify(cashRows));
check('the pledge list has every deposit', pledgeRows.length === 3, JSON.stringify(pledgeRows));
const calculateDisabled = () => page.evaluate(() => [...document.querySelectorAll('app-collateral-panel button')].find((b) => b.textContent.includes('محاسبهٔ وثیقه'))?.disabled);
check('the calculation is not offered before deposits are chosen', await calculateDisabled());
const tick = (listIndex, rowIndex) => page.evaluate((listIndex, rowIndex) => {
  const input = document.querySelectorAll('app-collateral-panel .collateral__list')[listIndex].querySelectorAll('li')[rowIndex].querySelector('input[type=checkbox]');
  input?.click();
  return !!input;
}, listIndex, rowIndex);
check('ticks a cash deposit', await tick(0, 0));
check('ticks a pledge deposit', await tick(1, 2));
await sleep(300);
check('the calculation is offered once the choice is complete', !(await calculateDisabled()));
await clickText('app-collateral-panel', 'محاسبهٔ وثیقه');
await page.waitForFunction(() => document.querySelectorAll('app-collateral-panel tbody tr').length > 0, { timeout: 20000 });
await shot('c4c-collateral-result');
const calculated = await page.evaluate(() => [...document.querySelectorAll('app-collateral-panel tbody tr')].map((tr) => tr.textContent.replace(/\s+/g, ' ').trim()));
check('the result lists a cash row and a pledge row', calculated.some((r) => r.includes('وجه نقد')) && calculated.some((r) => r.includes('توثیق سپرده')), JSON.stringify(calculated));
check('the expensive pledge carries the 1.05 factor', calculated.some((r) => r.includes('توثیق سپرده') && r.includes('۱٫۰۵')));

// --- send to the branch, after a confirmation
check('asks to send the request to the branch', await clickText('app-collateral-panel', 'ارسال درخواست به شعبه'));
await sleep(600);
await shot('c4d-confirm');
check('confirms the sending', await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'ارسال درخواست' && !x.disabled);
  b?.click();
  return !!b;
}));
await page.waitForFunction(() => document.querySelector('app-customer-request-dialog sbui-alert[role=status]')?.textContent.includes('به شعبه ارسال شد'), { timeout: 20000 });
await sleep(800);
await shot('c4e-sent');
check('the dialog shows the new status and the collateral step is gone', (await text()).includes('در انتظار بررسی شعبه') && !(await page.$('app-collateral-panel')));
await clickText('app-customer-request-dialog', 'بستن');
await sleep(1500);
check('the list behind shows the request waiting for the branch', (await text()).includes('در انتظار بررسی شعبه'));

// --- a customer who is blacklisted: the run rejects the request and the list shows it
await page.evaluate(() => sessionStorage.clear());
await signIn('1000000214');
await page.waitForFunction(() => location.pathname === '/customer/requests', { timeout: 15000 });
await sleep(2500);
await openWaiting(waiting['1000000214']);
await page.waitForSelector('app-customer-request-dialog .modal-dialog', { timeout: 10000 });
await sleep(800);
await clickText('app-customer-request-dialog', 'شروع استعلام');
await page.waitForSelector('app-customer-request-dialog sbui-alert[role=status]', { timeout: 60000 });
await sleep(1500);
await shot('c5-rejected');
const rejection = await page.evaluate(() => document.querySelector('app-customer-request-dialog sbui-alert[role=status]')?.textContent?.trim() ?? '');
check('a blacklisted customer is rejected, with the bank\'s message', rejection.length > 0 && !rejection.includes('با موفقیت'), rejection);
check('the dialog no longer offers inquiries for the rejected request', !(await page.evaluate(() => [...document.querySelectorAll('app-customer-request-dialog button')].some((b) => b.textContent.includes('شروع استعلام') || b.textContent.includes('انجام دوبارهٔ')))));
await clickText('app-customer-request-dialog', 'بستن');
await sleep(1500);
check('the list behind shows the new status', (await text()).includes('رد شده'));

// --- sign out goes back to the customer sign-in
await page.click('.app-shell__profile-trigger');
await sleep(500);
await clickText('.app-shell__profile-menu', 'خروج');
await page.waitForFunction(() => location.pathname === '/customer/login', { timeout: 10000 });
check('sign-out returns to the customer sign-in', true);

// the wrong code at the start is refused on purpose: that one 400 is expected
const unexpected = errors.filter((e) => !/status of 400/.test(e));
check('no console errors', unexpected.length === 0, JSON.stringify(unexpected.slice(0, 3)));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
