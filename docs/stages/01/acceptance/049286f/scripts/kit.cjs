const { chromium, devices, expect } = require('/home/user/r119/node_modules/@playwright/test');
const A = require('/tmp/acc/app.json');
const OUT = '/tmp/acc/pics/';
const call = async (as, method, path, body) => {
  const r = await fetch(A.origin + '/api/v1' + path, { method, headers: { 'content-type': 'application/json', origin: A.origin, authorization: 'Bearer ' + A.users[as].token }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  const e = typeof j.error === 'object' ? j.error : { code: j.code, message: j.message ?? j.error };
  return r.ok && j.success !== false ? { ok: true, data: j.data ?? j } : { ok: false, status: r.status, code: e?.declaredCode ?? e?.code, message: e?.userMessage ?? e?.message };
};
const create = async (as, o, v) => { const a = await call(as, 'POST', '/data/' + o, v); if (!a.ok) throw new Error(JSON.stringify(a)); return a.data.record ?? a.data; };
const { execFileSync } = require('child_process');
const sql = (q) => execFileSync('psql', [A.db, '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
const lines = (mv) => sql(`select l.line_number, i.code, l.quantity::float8, l.unit, l.base_quantity::float8 from erp_stock_movement_line l join erp_item i on i.id=l.item where l.stock_movement='${mv}' order by l.line_number`);
const session = async (size, user, opts = {}) => {
  const browser = await chromium.launch();
  const phone = size === 'phone';
  const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
  const ctx = await browser.newContext({ ...(phone ? iphone : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), ...opts });
  const page = await ctx.newPage(); page.setDefaultTimeout(15000);
  await page.goto(A.origin + '/_console/');
  await page.locator('input[type=email]').fill(A.users[user].email);
  await page.locator('input[type=password]').fill(A.users[user].password);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/apps\//, { timeout: 30000 });
  await expect(page.locator('input[type=password]')).toBeHidden();
  return { browser, page, phone, size,
    go: async (p) => { await page.goto(A.origin + '/_console/apps/app.objectstack.hoterp/' + p); await page.waitForTimeout(2500); },
    shot: async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: OUT + name + '-' + size + '.jpg', type: 'jpeg', quality: 80 }); } };
};
module.exports = { A, call, create, sql, lines, session, expect };
