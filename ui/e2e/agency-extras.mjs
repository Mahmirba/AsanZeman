import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('./out', import.meta.url));
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };

// --- the revocation step needs an issued request, and every run uses one up: issue one through the API when none is left
// (as deploy/seed/seed-demo.sh does: agency registers, customer runs the inquiries and collateral, branch issues)
const API = (process.env.UI_URL ?? 'http://localhost:4200') + '/api';
const TEST_CAPTCHA = '000000000000000000000000000000';
async function call(path, token, body, method = body === undefined ? 'GET' : 'POST') {
  const response = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => ({})) };
}
const signIn = async (kind, username) => (await call(`/auth/${kind}/login`, null, { username, password: 'x', arcaptchaToken: TEST_CAPTCHA })).body.accessToken;
async function ensureIssued() {
  const agency = await signIn('agency', 'agency1');
  if ((await call('/agency/requests?status=ISSUED&size=1', agency)).body.total > 0) return 'already there';
  const made = await call('/agency/requests', agency, { nationalCode: '1000000079', branchCode: '0123', amount: 60000000, dueDate: '1406/01/20' });
  if (made.status !== 201) return `register ${made.status}`;
  const challenge = (await call('/auth/customer/login', null, { nationalCode: '1000000079', arcaptchaToken: TEST_CAPTCHA })).body.challengeId;
  const customer = (await call('/auth/customer/otp/verify', null, { challengeId: challenge, code: '1234' })).body.accessToken;
  const run = (await call(`/customer/requests/${made.body.id}/inquiries`, customer, {})).body.runId;
  for (let i = 0; i < 10; i++) {
    await sleep(2000);
    if ((await call(`/customer/requests/${made.body.id}/inquiries/${run}`, customer)).body.status === 'FINISHED') break;
  }
  await call(`/customer/requests/${made.body.id}/collateral`, customer, { cashPercent: 20, cashDeposits: ['D-100'], pledgeDeposits: ['D-300'] });
  const submitted = await call(`/customer/requests/${made.body.id}/submit`, customer, {});
  if (submitted.status !== 200) return `submit ${submitted.status}`;
  const branch = await signIn('bank', 'seed-branch');
  await call(`/branch/requests/${made.body.id}/lock`, branch, {});
  const issued = await call(`/branch/requests/${made.body.id}/issue`, branch, { guaranteeNumber: `G-E2E-${Date.now()}` });
  return issued.status === 200 ? 'issued one' : `issue ${issued.status}`;
}
const issuedSetUp = await ensureIssued();
check('an issued request exists for the revocation step', issuedSetUp === 'already there' || issuedSetUp === 'issued one', issuedSetUp);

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
const revoked = t1.includes('درخواست ابطال ثبت شد');
const refused = t1.includes('قبلاً') || t1.includes('امکان ثبت درخواست');
check('revocation is requested (or refused with the backend message when one is already open)', revoked || refused, revoked ? 'requested' : 'refused: ' + (t1.match(/[^\n]*(قبلاً|امکان لغو)[^\n]*/) ?? [''])[0]);
if (revoked) {
  // D73: the same request moves to its revocation stage, with the same tracking code, and offers nothing more
  const dialog = await page.evaluate(() => document.querySelector('app-request-details-dialog .modal-dialog')?.textContent ?? '');
  const actions = await page.evaluate(() => document.querySelector('app-request-details-dialog .modal-dialog__actions')?.textContent ?? '');
  check('the request now waits for the branch to review its revocation', dialog.includes('در انتظار بررسی درخواست ابطال'));
  check('a request in revocation offers no further action', !actions.includes('ثبت درخواست'), actions.trim());
}
await page.screenshot({ path: OUT + '/e2e2-revocation.png' });
console.log('API', JSON.stringify(api.slice(-4)));
console.log('CONSOLE ERRORS', JSON.stringify(errors.slice(0, 5)));
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
await browser.close();
process.exit(results.every((r) => (typeof r === 'boolean' ? r : r.ok)) ? 0 : 1);
