// A picture on an item and a file on a movement, through the screens. node files.cjs <base url> put|check <dir with picture.png and note.pdf>
const { chromium } = require('playwright'); const { createHash } = require('crypto'); const fs = require('fs'); const [, , B, MODE, DIR] = process.argv; const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16);
(async () => {
  const b = await chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1360, height: 900 } })).newPage(); page.setDefaultTimeout(15000); const wait = (ms) => page.waitForTimeout(ms);
  const go = async (p) => { await page.goto(`${B}/_console/apps/app.objectstack.hoterp/${p}`); await wait(2500); };
  try {
    await page.goto(`${B}/_console/`); await wait(1500); await page.getByRole('textbox', { name: 'Email' }).fill('olive.grant@example.com'); await page.getByRole('textbox', { name: 'Password' }).fill('Maple-Oak-2026'); await page.getByRole('button', { name: 'Sign In', exact: true }).click(); await page.waitForURL(/\/(apps|home)/); await wait(1000);
    if (MODE === 'put') {
      await go('erp_item'); await page.locator('button:visible').filter({ hasText: 'New Item' }).first().click(); await wait(1200); const d = page.getByRole('dialog');
      await d.locator('input[name=code]').fill('frame'); await d.locator('input[name=name]').fill('Picture Frame'); await d.locator('input[type=file]').setInputFiles(`${DIR}/picture.png`); await wait(2000);
      await d.getByRole('combobox', { name: 'Base Unit' }).click(); await wait(500); await page.keyboard.type('piece'); await wait(700); await page.getByRole('option', { name: /piece/ }).first().click(); await d.getByRole('spinbutton', { name: 'Decimals' }).fill('0');
      await d.getByRole('button', { name: 'Create', exact: true }).click(); await wait(2500); console.log('item with a picture created:', (await page.locator('[data-sonner-toast]').allInnerTexts()).join(' '));
      await go('erp_stock_movement'); await page.locator('main').getByText('SM-000001', { exact: true }).first().click(); await wait(2500); await page.getByRole('tab', { name: /^Attachments/ }).click(); await wait(1000); await page.locator('input[type=file]').last().setInputFiles(`${DIR}/note.pdf`); await wait(3000);
    }
    await go('erp_item'); await page.locator('main').getByText('FRAME', { exact: true }).first().click(); await wait(3000); const imgs = await page.locator('main img').evaluateAll((x) => x.map((i) => [i.naturalWidth, i.naturalHeight, i.currentSrc])); await page.screenshot({ path: `${DIR}/item-${MODE}.png` });
    for (const [w, h, src] of imgs) { const r = await page.request.get(src); console.log(`picture on the page of the item: ${w} x ${h}, answered ${r.status()}, ${sha(await r.body()) === sha(fs.readFileSync(`${DIR}/picture.png`)) ? 'the same bytes' : 'OTHER BYTES'}`); } if (!imgs.some((i) => i[0])) console.log('NO PICTURE on the page of the item');
    await go('erp_stock_movement'); await page.locator('main').getByText('SM-000001', { exact: true }).first().click(); await wait(2500); await page.getByRole('tab', { name: /^Attachments/ }).click(); await wait(2000); console.log('Attachments of SM-000001:', (await page.getByRole('tabpanel').last().innerText()).replace(/\s+/g, ' ').slice(0, 200)); await page.screenshot({ path: `${DIR}/movement-${MODE}.png` });
    const [dl, tab] = await Promise.all([page.waitForEvent('download', { timeout: 6000 }).catch(() => null), page.context().waitForEvent('page', { timeout: 6000 }).catch(() => null), page.getByRole('tabpanel').last().getByText('note.pdf').first().click()]);
    if (dl) console.log('a click on the file downloads it:', sha(fs.readFileSync(await dl.path())) === sha(fs.readFileSync(`${DIR}/note.pdf`)) ? 'the same bytes' : 'OTHER BYTES'); else { console.log('a click on the file opens', tab ? tab.url().slice(0, 80) : page.url().slice(0, 80)); }
    const list = await page.evaluate(async () => { const r = await fetch('/api/v1/data/sys_attachment?top=5', { credentials: 'include' }); return JSON.stringify(await r.json()).slice(0, 700); }); console.log('attachment rows', list);
  } catch (e) { console.log('FAILED', e.message.slice(0, 700)); await page.screenshot({ path: `${DIR}/error-${MODE}.png` }); process.exitCode = 1; }
  await b.close();
})();
