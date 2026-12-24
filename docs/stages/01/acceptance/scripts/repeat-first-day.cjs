// The README's steps after `docker compose up -d`, in a browser, then a little stock. Usage: node first-day.cjs <base url> <screenshot dir>
const { chromium } = require('playwright');
const [, , B, OUT] = process.argv;
const PASS = 'Maple-Oak-2026';
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const colleague = async (page, nav, shot) => {
  say('3. A colleague: Users & Organization > Users, Create User, the password left empty, then Stock Clerk under Position Holders');
  if (!(await nav.getByRole('link', { name: 'Users', exact: true }).count())) await nav.getByRole('button', { name: 'Users & Organization' }).click();
  await nav.getByRole('link', { name: 'Users', exact: true }).click(); await page.getByRole('button', { name: 'Create User' }).first().click(); const d = page.getByRole('dialog'); await d.waitFor(); await page.waitForTimeout(800);
  await d.getByLabel(/Email/).first().fill('cody.marsh@example.com'); await d.getByLabel(/Name/).first().fill('Cody Marsh'); say('   the form:', (await d.innerText()).replace(/\s+/g, ' ').slice(0, 400)); await shot('3a-create-user');
  await d.getByRole('button', { name: /^(Create User|Create|Confirm|Submit|OK)$/ }).last().click(); await page.waitForTimeout(3000); await shot('3b-password'); const r = page.getByRole('dialog').or(page.getByRole('alertdialog')).last(); const text = (await r.innerText()).replace(/\s+/g, ' '); say('   the answer:', text.replace(/(password\W+)\S+/ig, '$1***').slice(0, 300));
  await r.getByRole('button', { name: /Show|Reveal/i }).first().click(); await page.waitForTimeout(300); say('   buttons there:', (await r.getByRole('button').evaluateAll((x) => x.map((i) => i.getAttribute('aria-label') || i.textContent))).join(', ')); const pass = (await r.innerText()).split('\n').map((v) => v.trim()).filter((v) => /^\S{10,}$/.test(v) && !v.includes('@')).pop(); say('   a password of', (pass || '').length, 'characters'); await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.waitForTimeout(800); if (!(await nav.getByRole('link', { name: 'Position Holders' }).count())) await nav.getByRole('button', { name: 'Access & Sharing' }).click(); await nav.getByRole('link', { name: 'Position Holders' }).click(); await page.getByRole('button', { name: /^Stock Clerk/ }).click(); await page.getByRole('button', { name: 'Add holder' }).click(); await page.getByRole('dialog').getByRole('row', { name: /Cody Marsh/ }).getByRole('checkbox').click(); await page.getByRole('button', { name: 'Confirm' }).click(); await page.getByRole('main').getByText('cody.marsh@example.com').waitFor(); await shot('3c-clerk');
  const c = await page.context().browser().newContext({ viewport: { width: 1360, height: 860 } }); const p = await c.newPage(); await p.goto(`${B}/_console/`); await p.getByRole('textbox', { name: 'Email' }).fill('cody.marsh@example.com'); await p.getByRole('textbox', { name: 'Password' }).fill(pass || ''); await p.getByRole('button', { name: 'Sign In', exact: true }).click(); await p.waitForTimeout(4000); say('   Cody signs in with it:', p.url(), '|', (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 200)); await p.screenshot({ path: `${OUT}/3d-colleague.png` }); await c.close();
};
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 860 } })).newPage();
  page.setDefaultTimeout(20000);
  const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
  try {
    say('1. Register at once');
    await page.goto(`${B}/_console/`);
    await page.getByRole('link', { name: 'Create the owner account' }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill('Olive Grant');
    await page.getByRole('textbox', { name: 'Email' }).fill('olive.grant@example.com');
    for (const p of await page.locator('input[type=password]').all()) await p.fill(PASS);
    await page.getByRole('button', { name: 'Create Account' }).click();
    await page.getByRole('button', { name: 'All apps' }).waitFor();
    await shot('1-registered');
    say('   registered, at', page.url());

    say('2. Give yourself the positions: All apps, Setup, Access & Sharing > Position Holders');
    await page.getByRole('button', { name: 'All apps' }).click();
    await page.getByRole('link', { name: /Setup/ }).or(page.getByRole('button', { name: /Setup/ })).first().click();
    await page.getByRole('link', { name: 'Position Holders' }).click();
    await page.getByRole('button', { name: /^HotERP Administrator/ }).click();
    await page.getByRole('button', { name: 'Add holder' }).click();
    await page.getByRole('dialog').getByRole('row', { name: /Olive Grant/ }).getByRole('checkbox').click();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await page.getByRole('main').getByText('olive.grant@example.com').waitFor();
    await shot('2-position');

    const nav = page.getByRole('navigation', { name: 'App navigation' });
    if (process.argv[4] === 'colleague') await colleague(page, nav, shot);
    say('4. Time zone: Setup, Company Settings > Language & Region');
    await nav.getByRole('button', { name: 'Company Settings' }).click();
    await nav.getByRole('link', { name: 'Language & Region' }).click();
    const zone = page.getByRole('combobox', { name: 'Default timezone' });
    await zone.fill('America/New_York'); await zone.press('Tab');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await page.waitForTimeout(2000); await page.reload();
    await zone.waitFor(); await page.waitForTimeout(1500);
    say('   after a reload the zone is', await zone.inputValue());
    await shot('3-time-zone');

    say('5. A little stock, over the same API the screens use');
    const cookie = async (method, path, body) => page.evaluate(async ([m, p, b]) => {
      const r = await fetch(`/api/v1${p}`, { method: m, headers: { 'content-type': 'application/json' }, credentials: 'include', body: b && JSON.stringify(b) });
      return { status: r.status, body: await r.json() };
    }, [method, path, body]);
    const make = async (object, values) => { const a = await cookie('POST', `/data/${object}`, values); const r = a.body.data?.record ?? a.body.record ?? a.body.data ?? a.body; if (!r.id) throw new Error(`${object}: ${JSON.stringify(a).slice(0, 400)}`); return r.id; };
    const me = (await cookie('GET', '/data/sys_user')).body; const users = me.data?.records ?? me.records ?? me.data;
    const keeper = users.find((u) => u.email === 'olive.grant@example.com').id;
    const main = await make('erp_warehouse', { code: 'main', name: 'Main Warehouse', keeper });
    const shop = await make('erp_warehouse', { code: 'shop', name: 'Shop', keeper });
    const chair = await make('erp_item', { code: 'chair', name: 'Oak Chair', base_unit: 'H87', decimals: 0 });
    const glue = await make('erp_item', { code: 'glue', name: 'Hide Glue', base_unit: 'KGM', decimals: 3, batch_tracked: true });
    const batch = await make('erp_batch', { item: glue, batch_number: 'g-1' });
    const move = async (head, lines) => {
      const id = await make('erp_stock_movement', head);
      for (const line of lines) await make('erp_stock_movement_line', { stock_movement: id, ...line });
      const a = await cookie('POST', `/actions/erp_stock_movement/erp_post_movement/${id}`, { params: {} });
      say('   post', head.movement_type, a.status, JSON.stringify(a.body).slice(0, 160));
    };
    await move({ movement_type: 'receipt', reason: 'opening_stock', to_warehouse: main }, [{ item: chair, quantity: 47 }, { item: glue, batch, quantity: 12.345 }]);
    await move({ movement_type: 'transfer', from_warehouse: main, to_warehouse: shop }, [{ item: chair, quantity: 11 }]);
    await move({ movement_type: 'issue', reason: 'sale', from_warehouse: shop }, [{ item: chair, quantity: 4 }]);
    await page.goto(`${B}/_console/apps/app.objectstack.hoterp/erp_stock_balance`);
    await page.getByText('Oak Chair').first().waitFor(); await shot('4-on-hand');
    say('done');
  } catch (e) { await shot('error'); say('FAILED', e.message); process.exitCode = 1; }
  await browser.close();
})();
