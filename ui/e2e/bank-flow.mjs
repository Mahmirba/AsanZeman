// Real-browser check of the bank panel against the running stack (backend :8080 with the fake services, `npm run start:bank`).
// The fake AAA makes any user name with "admin" in it an Admin and anyone else a Branch user; the fake personnel service
// puts them in branch 0123. The script prepares its own requests over REST (as the seed script does): the demo agency
// registers them and the customer completes them, so each run has three fresh requests waiting for branch 0123.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('./out', import.meta.url));
mkdirSync(OUT, { recursive: true });

const BASE = process.env.BANK_URL ?? 'http://localhost:4300';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };

// ---------------------------------------------------------------- setup over REST
async function api(path, { token, body, method = body ? 'POST' : 'GET' } = {}) {
  const response = await fetch(BASE + '/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json().catch(() => ({})) };
}
const login = async (kind, username) =>
  (await api(`/auth/${kind}/login`, { body: { username, password: 'x', arcaptchaToken: '000000000000000000000000000000' } })).body.accessToken;

// A valid national code (D30) from nine digits.
const nationalCode = (nine) => {
  const sum = [...nine].reduce((s, d, i) => s + Number(d) * (10 - i), 0) % 11;
  return nine + (sum < 2 ? sum : 11 - sum);
};
// The fake Yaghut knows 1000000ddd as adult customers; these personas fail an inquiry or are not adults.
const personas = new Set(['1000000028', '1000000036', '1000000044', '1000000125', '1000000141', '1000000214', '1000000281',
  '1000000354', '1000000427', '1000000494', '1000000567', '1000000631', '1000000702']);
const pool = Array.from({ length: 90 }, (_, i) => nationalCode('1000000' + String(i + 10).padStart(2, '0')))
  .filter((code) => !personas.has(code))
  .sort(() => Math.random() - 0.5);

const agency = await login('agency', 'agency1');
if (!agency) {
  console.log('FAIL  agency login over REST: are the backend, the fake services and `npm run start:bank` running?');
  process.exit(1);
}

/** Registers a request for the next free customer and walks it to PENDING_BRANCH_REVIEW as that customer. */
async function pendingRequest() {
  while (pool.length) {
    const code = pool.pop();
    const made = await api('/agency/requests', { token: agency, body: { nationalCode: code, branchCode: '0123', amount: 50000000, dueDate: '1406/01/20' } });
    if (made.status === 409) continue; // this customer already has an open request
    if (made.status !== 201) return { code, error: `register ${made.status}` };
    const { id, trackingCode } = made.body;
    const challenge = (await api('/auth/customer/login', { body: { nationalCode: code, arcaptchaToken: '000000000000000000000000000000' } })).body.challengeId;
    const customer = (await api('/auth/customer/otp/verify', { body: { challengeId: challenge, code: '1234' } })).body.accessToken;
    const run = (await api(`/customer/requests/${id}/inquiries`, { token: customer, method: 'POST' })).body.runId;
    for (let i = 0; i < 15; i++) {
      await sleep(1500);
      if ((await api(`/customer/requests/${id}/inquiries/${run}`, { token: customer })).body.status === 'FINISHED') break;
    }
    const collateral = await api(`/customer/requests/${id}/collateral`, { token: customer, body: { cashPercent: 20, cashDeposits: ['D-100'], pledgeDeposits: ['D-300'] } });
    const submit = await api(`/customer/requests/${id}/submit`, { token: customer, method: 'POST' });
    return { code, id, trackingCode, error: collateral.status === 200 && submit.status === 200 ? '' : `collateral ${collateral.status} submit ${submit.status}` };
  }
  return { error: 'no free customer left in the pool' };
}

const toIssue = await pendingRequest();
const toReject = await pendingRequest();
const heldElsewhere = await pendingRequest();
for (const [name, r] of [['to issue', toIssue], ['to reject', toReject], ['held by another user', heldElsewhere]]) {
  check(`a request ${name} is waiting for the branch`, !r.error, r.error || `${r.trackingCode} (${r.code})`);
}
// another branch-0123 user takes the third one, so it is read-only for ours until an admin frees it
const otherUser = 'e2e-branch-other';
const other = await login('bank', otherUser);
check('another branch user takes the third request', (await api(`/branch/requests/${heldElsewhere.id}/lock`, { token: other, method: 'POST' })).status === 200);

// ---------------------------------------------------------------- the browser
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
const dialogText = () => page.evaluate(() => document.querySelector('app-review-dialog .modal-dialog')?.innerText ?? '');
const clickText = (scope, label, exact = false) => page.evaluate((scope, label, exact) => {
  const root = document.querySelector(scope);
  if (!root) return false;
  const b = [...root.querySelectorAll('button')].find((x) => (exact ? x.textContent.trim() === label : x.textContent.trim().includes(label)) && !x.disabled);
  b?.click();
  return !!b;
}, scope, label, exact);
const typeInto = async (selector, value) => {
  await page.focus(selector);
  await page.$eval(selector, (input) => { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.type(selector, value);
};
/** The action buttons in the dialog's footer, without «بستن». */
const actionButtons = () => page.evaluate(() =>
  [...document.querySelectorAll('app-review-dialog .modal-dialog__actions button')].map((b) => b.textContent.trim()).filter((t) => t !== 'بستن'));
const waitForDone = (part) => page.waitForFunction(
  (part) => document.querySelector('app-review-dialog sbui-alert[role=status]')?.textContent.includes(part), { timeout: 15000 }, part);

async function signIn(username) {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle0' });
  await typeInto('#login-username', username);
  await typeInto('#login-password', 'x');
  await page.click('button[type=submit]');
  await page.waitForFunction(() => location.pathname === '/requests/issuance', { timeout: 15000 });
  await sleep(2000);
}
async function signOut() {
  const signOutButton = () => page.evaluate(() =>
    [...document.querySelectorAll('.app-shell__profile-menu button')].some((b) => b.textContent.trim() === 'خروج از حساب کاربری' && b.offsetParent));
  for (let i = 0; i < 3 && !(await signOutButton()); i++) {
    await page.click('.app-shell__profile-trigger');
    await sleep(600);
  }
  await clickText('.app-shell__profile-menu', 'خروج از حساب کاربری', true);
  await page.waitForFunction(() => location.pathname === '/login', { timeout: 10000 });
}
/** Filters the inbox by tracking code (unique, unlike the national code: a customer may have older requests) and opens the one row. */
async function openRequest({ trackingCode }) {
  await typeInto('#flt-tracking', trackingCode);
  await clickText('sbui-my-grid', 'اعمال فیلتر');
  await sleep(1500);
  const opened = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('sbui-my-grid tbody tr')];
    [...(rows[0]?.querySelectorAll('button') ?? [])].find((b) => /بررسی|مشاهده/u.test(b.textContent))?.click();
    return rows.length;
  });
  await page.waitForSelector('app-review-dialog .modal-dialog dl', { timeout: 10000 });
  await sleep(500);
  return opened;
}
async function closeDialog() {
  await clickText('app-review-dialog .modal-dialog__actions', 'بستن', true);
  await sleep(1000);
}
/** Starts an action from the footer and confirms it in the confirmation dialog. */
async function actAndConfirm(label) {
  const started = await clickText('app-review-dialog .modal-dialog__actions', label, true);
  await page.waitForSelector('sbui-confirm-dialog', { timeout: 5000 });
  await sleep(300);
  return started && clickText('sbui-confirm-dialog', label, true);
}

// --- signing in: an unsigned visitor is sent to the bank sign-in
await page.goto(BASE + '/requests', { waitUntil: 'networkidle0' });
await page.waitForFunction(() => location.pathname === '/login', { timeout: 10000 });
check('an unsigned visitor is sent to the bank sign-in', (await text()).includes('ورود کاربران بانک'));
await shot('b1-login');

await signIn('e2e-branch');
const inbox = await text();
check('a branch user lands on the issuance review queue (UC-AZS-10)', inbox.includes('بررسی درخواست صدور ضمانت‌نامه'));
check('the menu has both review queues and the report', ['بررسی درخواست صدور', 'بررسی درخواست ابطال', 'گزارش درخواست‌ها'].every((t) => inbox.includes(t)));
check('a branch user has no base-data menu', !inbox.includes('اطلاعات پایه'));
await shot('b2-inbox');

// --- issue: take («در حال اقدام» at once, D66), then the Farangin number
check('the inbox finds the request by tracking code', (await openRequest(toIssue)) === 1);
// the review steps are an accordion: only «مشخصات درخواست» starts open
await page.evaluate(() => document.querySelectorAll('app-review-dialog [aria-expanded="false"]').forEach((b) => b.click()));
await sleep(600);
const facts = await dialogText();
check('the dialog shows the customer, the companions and the collateral', facts.includes(toIssue.code) && facts.includes('همراهان') && facts.includes('D-100'));
check('a pending request offers only «اقدام»', JSON.stringify(await actionButtons()) === JSON.stringify(['اقدام']), JSON.stringify(await actionButtons()));
await shot('b3-pending');

check('takes the request after a confirmation', await actAndConfirm('اقدام'));
await waitForDone('در حال اقدام');
check('in action it offers the guarantee number, reject and «لغو اقدام»', JSON.stringify(await actionButtons()) === JSON.stringify(['ثبت شمارهٔ ضمانت‌نامه', 'رد درخواست صدور', 'لغو اقدام']), JSON.stringify(await actionButtons()));
check('the dialog names this user as the holder', (await dialogText()).includes('e2e-branch'));
await shot('b4-under-action');

await clickText('app-review-dialog .modal-dialog__actions', 'ثبت شمارهٔ ضمانت‌نامه', true);
await page.waitForSelector('#review-guarantee', { timeout: 5000 });
await typeInto('#review-guarantee', 'شماره');
await clickText('app-review-dialog .modal-dialog__body', 'ثبت شمارهٔ ضمانت‌نامه', true);
await sleep(500);
check('a guarantee number with Persian letters is refused on screen', (await page.$eval('app-review-dialog .problem', (p) => p.textContent).catch(() => '')).includes('حروف لاتین'));
const guarantee = `E2E-${Date.now()}`;
await typeInto('#review-guarantee', guarantee);
await clickText('app-review-dialog .modal-dialog__body', 'ثبت شمارهٔ ضمانت‌نامه', true);
await waitForDone('ضمانت‌نامه صادر شده');
const issued = await dialogText();
check('the issued request shows its guarantee number and offers nothing more', issued.includes(guarantee) && (await actionButtons()).length === 0);
const guaranteeFont = await page.evaluate((number) => {
  const cell = [...document.querySelectorAll('app-review-dialog dd bdi')].find((e) => e.textContent.trim() === number);
  return cell ? getComputedStyle(cell).fontFamily : 'not found';
}, guarantee);
check('the guarantee number is drawn with Latin digits (not the Farsi-digit font)', !guaranteeFont.includes('IRANYekanXFaNum') && guaranteeFont !== 'not found', guaranteeFont);
await shot('b5-issued');
await closeDialog();
// the inbox shows only what waits for the branch, so the issued request leaves it; the status filter still finds it
const gridRows = () => page.evaluate(() => [...document.querySelectorAll('sbui-my-grid tbody tr')].map((r) => r.textContent));
check('the issued request has left the inbox', !(await gridRows()).some((r) => r.includes(toIssue.trackingCode)));
// the status filter is a multiselect: open it, tick the status, close it
await page.click('#flt-status button.trigger');
await sleep(500);
// the panel lives in the CDK overlay, outside the multiselect
for (const option of await page.$$('.cdk-overlay-container .option')) {
  if ((await option.evaluate((e) => e.textContent.trim())) === 'ضمانت‌نامه صادر شده') { await option.click(); break; }
}
await page.keyboard.press('Escape');
await sleep(300);
await clickText('sbui-my-grid', 'اعمال فیلتر');
await sleep(1500);
check('filtering by «ضمانت‌نامه صادر شده» finds it', (await gridRows()).some((r) => r.includes(toIssue.trackingCode) && r.includes('ضمانت‌نامه صادر شده')));
await clickText('sbui-my-grid', 'پاک کردن فیلترها');
await sleep(1200);

// --- reject: take, then a reason and a comment
await openRequest(toReject);
check('takes the second request', await actAndConfirm('اقدام'));
await waitForDone('در حال اقدام');
await clickText('app-review-dialog .modal-dialog__actions', 'رد درخواست صدور', true);
await page.waitForSelector('#review-reason', { timeout: 5000 });
await sleep(800);
await clickText('app-review-dialog .modal-dialog__body', 'رد درخواست صدور', true);
await sleep(400);
check('rejecting without a reason is refused on screen', !!(await page.$('app-review-dialog .problem')));
await page.click('#review-reason');
await sleep(500);
check('the reason list offers the bank\'s reasons', await page.evaluate(() => {
  const option = document.querySelector('[role=option]');
  option?.click();
  return !!option;
}));
await typeInto('#review-comment', 'مدارک کامل نیست');
await clickText('app-review-dialog .modal-dialog__body', 'رد درخواست صدور', true);
await waitForDone('رد شده');
const rejected = await dialogText();
check('the rejected request shows the reason and the comment', rejected.includes('دلیل رد') && rejected.includes('مدارک کامل نیست'));
await shot('b6-rejected');
await closeDialog();

// --- held by someone else: read-only, no actions
await openRequest(heldElsewhere);
const held = await dialogText();
check('a request held by another user is read-only, naming the holder', held.includes(`در اختیار ${otherUser}`) && (await actionButtons()).length === 0, JSON.stringify(await actionButtons()));
await shot('b7-held-elsewhere');
await closeDialog();

// --- the report (UC-AZS-14): every status by default, the agency list, and the CSV of the current filter
await page.goto(BASE + '/report', { waitUntil: 'networkidle0' });
await sleep(1500);
check('the report lists finished requests too', await page.evaluate((tracking) =>
  [...document.querySelectorAll('sbui-my-grid tbody tr')].some((r) => r.textContent.includes(tracking) && r.textContent.includes('رد شده')), toReject.trackingCode));
await shot('b7b-report');
const exported = page.waitForResponse((r) => r.url().includes('/export'), { timeout: 15000 }).catch(() => null);
await clickText('sbui-my-grid', 'گزارش اکسل');
const report = await exported;
check('the report is requested and answered 200 as text/csv', !!report && report.status() === 200 && (report.headers()['content-type'] ?? '').includes('text/csv'),
  report ? `${report.status()} ${report.headers()['content-type']}` : 'no response');

// --- revocation (UC-AZS-12, D73): the agency asks to revoke the issued request; the same request joins the revocation queue
const revoked = await api(`/agency/requests/${toIssue.id}/cancel`, { token: agency, body: { action: 'REVOKE' } });
check('the agency asks for the revocation of the issued request', revoked.status === 200 && revoked.body.outcome === 'REVOCATION_REQUESTED'
  && revoked.body.requestId === toIssue.id && revoked.body.status === 'REVOCATION_PENDING', JSON.stringify(revoked.body));
const revocation = (await api(`/agency/requests/${toIssue.id}`, { token: agency })).body.request ?? {};
check('the revocation keeps the tracking code', revocation.trackingCode === toIssue.trackingCode, revocation.trackingCode);
await page.goto(BASE + '/requests/revocation', { waitUntil: 'networkidle0' });
await sleep(1200);
check('the revocation queue has its own title', (await text()).includes('بررسی درخواست ابطال ضمانت‌نامه'));
check('the revocation queue finds the request', (await openRequest({ trackingCode: revocation.trackingCode ?? '?' })) === 1);
await shot('b7c-revocation');
check('a waiting revocation offers «اقدام»', JSON.stringify(await actionButtons()) === JSON.stringify(['اقدام']), JSON.stringify(await actionButtons()));
check('takes the revocation after a confirmation', await actAndConfirm('اقدام'));
await waitForDone('در حال اقدام ابطال');
check('in action it offers «تایید ابطال در فرانگین», «رد درخواست ابطال» and «لغو اقدام»',
  JSON.stringify(await actionButtons()) === JSON.stringify(['تایید ابطال در فرانگین', 'رد درخواست ابطال', 'لغو اقدام']), JSON.stringify(await actionButtons()));
await closeDialog();

await signOut();
check('sign-out returns to the bank sign-in', true);

// --- the admin: frees the held request, and sees the reference lists
await signIn('e2e-admin');
check('an admin has the base-data menu', (await text()).includes('اطلاعات پایه'));
await openRequest(heldElsewhere);
check('an admin is offered to free a request someone holds', (await actionButtons()).includes('آزادسازی درخواست'), JSON.stringify(await actionButtons()));
await clickText('app-review-dialog .modal-dialog__actions', 'آزادسازی درخواست', true);
await page.waitForSelector('#review-release', { timeout: 5000 });
await typeInto('#review-release', 'کاربر در مرخصی است');
await clickText('app-review-dialog .modal-dialog__body', 'آزادسازی درخواست', true);
await waitForDone('انجام شد');
await sleep(500);
const freed = await dialogText();
check('the freed request has no holder and can be taken again', !freed.includes(otherUser) && (await actionButtons()).includes('اقدام'), JSON.stringify(await actionButtons()));
await shot('b8-released');
await closeDialog();

for (const [path, title] of [['/admin/agencies', 'تعریف آژانس‌های هواپیمایی مجاز'], ['/admin/reasons/issuance', 'تعریف دلایل رد درخواست صدور'], ['/admin/reasons/revocation', 'تعریف دلایل رد درخواست ابطال']]) {
  await page.goto(BASE + path, { waitUntil: 'networkidle0' });
  await sleep(1500);
  const rows = await page.evaluate(() => document.querySelectorAll('sbui-my-grid tbody tr').length);
  check(`the admin page «${title}» lists rows`, (await text()).includes(title) && rows > 0, `${rows} rows`);
  await shot(`b9-${path.split('/').slice(2).join('-')}`);
}

// --- base data (UC-AZS-6): add a revocation reason, refuse it twice, switch it off after the confirmation
await page.goto(BASE + '/admin/reasons/revocation', { waitUntil: 'networkidle0' });
await sleep(1200);
const reasonText = 'آزمون ' + Date.now().toString().slice(-6);
const addReason = async () => {
  await clickText('sbui-my-grid', 'افزودن دلیل');
  await page.waitForSelector('#reason-text', { timeout: 5000 });
  await page.type('#reason-text', reasonText);
  await clickText('sbui-modal .modal-dialog__actions', 'ثبت', true);
  await sleep(1500);
};
await addReason();
check('the admin adds a revocation reason', (await text()).includes('عملیات با موفقیت انجام شد') && (await text()).includes(reasonText));
await addReason();
check('the same reason twice is refused', (await text()).includes('دلیل رد درخواست تکراری است'));
await clickText('sbui-modal .modal-dialog__actions', 'بستن', true);
await sleep(800);
await page.evaluate((t) => {
  const row = [...document.querySelectorAll('sbui-my-grid tbody tr')].find((r) => r.textContent.includes(t));
  [...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent.includes('فعال/غیرفعال'))?.click();
}, reasonText);
await page.waitForSelector('sbui-confirm-dialog', { timeout: 5000 });
check('switching asks «آیا از فعال/غیرفعال‌سازی مطمئن هستید؟»', (await text()).includes('آیا از فعال/غیرفعال‌سازی مطمئن هستید؟'));
await clickText('sbui-confirm-dialog', 'تأیید', true);
await sleep(1500);
check('the reason is switched off and the page says so', (await text()).includes('عملیات فعال/غیرفعال‌سازی با موفقیت انجام شد') && await page.evaluate((t) =>
  [...document.querySelectorAll('sbui-my-grid tbody tr')].some((r) => r.textContent.includes(t) && r.textContent.includes('غیرفعال')), reasonText));
await shot('b9b-reason-switched-off');

// --- base data (UC-AZS-7, D61): find an agency by its national ID in Yaghut and register it under the next code.
// The fake Yaghut knows every 1010xxxxxxx as a company with customer number 9 + its last three digits; a rerun may
// hit a number already registered, which the page then refuses as a duplicate.
await page.goto(BASE + '/admin/agencies', { waitUntil: 'networkidle0' });
await sleep(1200);
await clickText('sbui-my-grid', 'افزودن آژانس');
await page.waitForSelector('#agency-national-id', { timeout: 5000 });
await page.type('#agency-national-id', '12345678901');
const errorsBeforeUnknown = errors.length;
await clickText('sbui-modal .modal-dialog__body', 'جستجو', true);
await sleep(1500);
check('a national ID the bank does not know is «این مشتری در بانک تعریف نشده است»', (await text()).includes('این مشتری در بانک تعریف نشده است'));
// the browser logs that lookup's 400 as a console error: it is the answer this step expects
errors.splice(errorsBeforeUnknown, errors.length - errorsBeforeUnknown, ...errors.slice(errorsBeforeUnknown).filter((e) => !e.includes('status of 400')));
const agencyId = '1010000' + String(1000 + Math.floor(Math.random() * 9000)).slice(-4);
await typeInto('#agency-national-id', agencyId);
await clickText('sbui-modal .modal-dialog__body', 'جستجو', true);
await sleep(1500);
check('«جستجو» shows the agency Yaghut knows: name, address and contact number (its mobile, D63)', (await text()).includes('آژانس مسافرتی نمونه') && (await text()).includes('0912000' + agencyId.slice(7)));
check('the register form asks for nothing but the national ID (D63)', !(await text()).includes('موبایل (اختیاری)'));
await shot('b9c-agency-found');
await clickText('sbui-modal .modal-dialog__actions', 'ثبت', true);
await sleep(1500);
const registered = await text();
check('«ثبت» stores the agency under a code the system gives it, or refuses one already registered',
  /عملیات با موفقیت انجام شد\. کد آژانس: \d{4}/u.test(registered) || registered.includes('قبلاً ثبت شده است'),
  registered.match(/کد آژانس: \d{4}|قبلاً ثبت شده است/u)?.[0]);
await shot('b9d-agency-registered');
await signOut();

// --- a branch user cannot open an admin page
await signIn('e2e-branch');
await page.goto(BASE + '/admin/agencies', { waitUntil: 'networkidle0' });
await sleep(1000);
check('a branch user is kept out of the admin pages', !(await page.evaluate(() => location.pathname)).startsWith('/admin'), await page.evaluate(() => location.pathname));

check('no console errors', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
