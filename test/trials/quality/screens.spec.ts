import { devices, expect, test } from '@playwright/test';
import { extractText, getDocumentProxy } from 'unpdf';
import type { User } from '../../kit/app';
import { openForm } from '../../browser/line-grid';
import { openAs } from '../../browser/sign-in';
import { runProbes, type Probes } from './room';

// The rows of an inspection with pictures on a phone, and the label of held goods. What came out is in docs/stages/06-quality/trials.md.
let room: Probes;
let inspections: string[];
let picture: string;
let photo: Buffer;

const upload = async (by: User, name: string, content: Buffer) => {
  const { token } = by as unknown as { token: string };
  const { origin } = room.app;
  const { data } = await by.call('POST', '/storage/upload/presigned', { filename: name, mimeType: 'image/png', size: content.length });
  const put = await fetch(new URL(data.uploadUrl, origin), { method: data.method, headers: { origin, authorization: `Bearer ${token}`, ...data.headers }, body: new Uint8Array(content) });
  expect(put.ok, await put.text()).toBe(true);
  expect(await by.call('POST', '/storage/upload/complete', { fileId: data.fileId })).toMatchObject({ ok: true });
  return data.fileId as string;
};

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  room = await runProbes();
  const page = await browser.newPage({ viewport: { width: 600, height: 400 } });
  await page.setContent('<body style="margin:0;background:linear-gradient(45deg,#b58,#58b);font:60px sans-serif;color:#fff"><p style="padding:90px">Surface</p>');
  photo = await page.screenshot();
  await page.close();
  picture = await upload(room.users.qualityManager, 'surface.png', photo);
  const { id } = await room.plan({
    name: 'Desk tops',
    checks: [
      { what: 'Surface without scratches', kind: 'yes_or_no', how_to: 'Hold it against the light and look along the edge.', picture },
      { what: 'Thickness', kind: 'measured', unit: 'mm', lowest: 17.8, highest: 18.2, pieces: 3, device_needed: true },
      { what: 'Label on the back', kind: 'yes_or_no' },
    ],
  });
  room.know('DESKTOPS', id);
  const lines = [{ item: await room.item({ plan: 'DESKTOPS' }), quantity: 40 }, { item: await room.item({ plan: 'DESKTOPS' }), quantity: 40 }];
  inspections = (await room.received(lines)).inspections.map((inspection) => inspection.id);
  for (const inspection of inspections) {
    expect(await room.press('erp_inspection', 'erp_start_inspection', inspection, 'inspector')).toMatchObject({ ok: true });
    expect(await room.checksOf('erp_inspection', inspection)).toHaveLength(5);
  }
});
test.afterAll(() => room?.close());

const iPhone = (({ defaultBrowserType: _, ...phone }) => phone)(devices['iPhone 13']); // a describe block cannot change the browser

for (const [at, screen, use, isMobile] of [[0, 'phone', iPhone, true], [1, 'desktop', {}, false]] as const) {
  test.describe(`on a ${screen}`, () => {
    test.use(use);
    test.setTimeout(180_000);
    test('the rows of an inspection are filled in, with a picture', async ({ page }, info) => {
      const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
      await openAs(page, room.app, room.users.inspector, `erp_inspection/record/${inspections[at]}`);
      await expect(page.getByText('Thickness').first()).toBeVisible({ timeout: 20_000 });
      await shot('page');
      await page.getByText('Thickness').first().scrollIntoViewIfNeeded();
      await shot('page-rows');
      const form = await openForm(page, { isMobile });
      const rows = form.getByRole('row').filter({ has: page.getByRole('combobox', { name: 'Result' }) });
      await expect(rows).toHaveCount(5);
      await rows.first().scrollIntoViewIfNeeded();
      await shot('form');
      console.log(`${screen}: what the first row shows: ${(await rows.first().innerText()).replace(/\s+/g, ' ')}; pictures in it: ${await rows.first().getByRole('img').count()}`);
      const answers = async () => (await room.checksOf('erp_inspection', inspections[at])).map(({ value, result, note, picture: taken }) => [value && Number(value), result, note, !!taken]);
      const clear = () => room.app.database.query(`update erp_inspection_check set value = null, result = null, note = null, picture = null where inspection = '${inspections[at]}'`);
      const fill = async () => {
        await rows.first().getByRole('combobox', { name: 'Result' }).click();
        await page.getByRole('option', { name: 'Not OK', exact: true }).click();
        await rows.first().getByRole('textbox', { name: 'Note' }).fill('A scratch');
        for (const [row, value] of [[1, '18.05'], [2, '17.95'], [3, '18.1']] as const) await rows.nth(row).getByRole('spinbutton', { name: 'Value' }).fill(value);
      };
      const take = () => rows.first().locator('input[type=file]').first().setInputFiles({ name: 'scratch.png', mimeType: 'image/png', buffer: photo });
      const arrived = () => expect(rows.first().getByRole('img').or(rows.first().getByRole('button', { name: /Remove/ })).first()).toBeVisible({ timeout: 10_000 });
      const save = async () => { await form.getByRole('button', { name: 'Update' }).click(); await expect(form).toBeHidden(); };
      // As over the network of a warehouse: a picture takes a second and a half.
      await page.route('**/storage/upload/**', async (route) => { await new Promise((done) => setTimeout(done, 1_500)); await route.continue(); });
      for (const [how, steps] of Object.entries({
        'the picture last, saved once it is there': [fill, take, arrived],
        'the picture first, then the rest': [take, arrived, fill],
        'the rest is typed while the picture is sent': [take, fill, arrived],
        'saved while the picture is sent': [fill, take],
      })) {
        await clear();
        await page.goto('about:blank');
        await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_inspection/record/${inspections[at]}`);
        await expect(page.getByText('Thickness').first()).toBeVisible({ timeout: 20_000 });
        await openForm(page, { isMobile });
        await expect(rows).toHaveCount(5);
        for (const step of steps) await step();
        await shot(how.replace(/\W+/g, '-'));
        await save();
        console.log(`${screen}, ${how}: ${JSON.stringify(await answers())}`);
      }
      await shot('page-after');
      if (!isMobile) return; // there it opens at the side
      // A row on its own: how to do it and what to look at are there, and one form with one row.
      await clear();
      await page.getByText('Surface without scratches').first().click();
      await expect(page.getByText('Hold it against the light')).toBeVisible();
      await page.screenshot({ path: info.outputPath('a-row.png'), fullPage: true });
      const one = await openForm(page, { isMobile });
      await one.getByRole('combobox', { name: 'Result' }).click();
      await page.getByRole('option', { name: 'Not OK', exact: true }).click();
      await one.locator('input[type=file]').first().setInputFiles({ name: 'scratch.png', mimeType: 'image/png', buffer: photo });
      await one.getByRole('textbox', { name: 'Note' }).fill('A scratch');
      await shot('a-row-form');
      const update = one.getByRole('button', { name: 'Update' });
      console.log(`${screen}, a row on its own, while the picture is sent Update is ${(await update.isEnabled()) ? 'enabled' : 'disabled'}`);
      await update.click();
      await expect(one).toBeHidden();
      console.log(`${screen}, a row on its own: ${JSON.stringify((await answers())[0])}`);
    });
  });
}

test('the label and the complaint of held goods', async ({ page }, info) => {
  const item = await room.item({ plan: null });
  await room.receive('MAIN', [{ item, quantity: 40 }]);
  const [{ id: balance }] = await room.rows('erp_stock_balance', { item: room.idOf(item) });
  const taken = await upload(room.users.clerk, 'scratch.png', photo);
  const { data: { id: hold } } = await room.press('erp_stock_balance', 'probe_hold', balance, 'clerk', { quantity: 8, what: 'Scratched on the front', picture: taken, supplier: room.idOf('MILL'), responsible: room.people.Ana });
  const print = async (user: User | undefined, button: string, name: string, ready: RegExp) => {
    await (user ? openAs(page, room.app, user, `erp_hold/record/${hold}`) : page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_hold/record/${hold}`));
    const [direct, more] = [page.getByRole('button', { name: button }), page.getByRole('button', { name: 'More actions', exact: true })];
    await expect(async () => {
      await page.keyboard.press('Escape'); // a menu that was opened before the buttons were there hides them
      if (!(await direct.isVisible())) await more.click({ timeout: 2_000 });
      await direct.or(page.getByRole('menuitem', { name: button })).click({ timeout: 2_000 });
    }).toPass();
    await expect(page).toHaveURL(/\/page\//);
    await expect(page.getByRole('main')).toContainText(ready, { timeout: 20_000 });
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
    const pdf = await getDocumentProxy(new Uint8Array(await page.pdf({ path: info.outputPath(`${name}.pdf`), preferCSSPageSize: true })));
    const { text } = await extractText(pdf, { mergePages: false });
    const [, , width, height] = (await pdf.getPage(1)).view;
    console.log(`${name}: ${text.length} sheet of ${Math.round(width)} x ${Math.round(height)} points: ${text.join(' | ').replace(/\s+/g, ' ')}`);
  };
  await print(room.users.clerk, 'Print Label', 'label', /HELD/);
  await print(undefined, 'Print Complaint', 'complaint', /Scratched/);
});
