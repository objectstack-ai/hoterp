import { deflateSync } from 'node:zlib';
import { devices, expect, test, type Page } from '@playwright/test';
import { extractText, getDocumentProxy } from 'unpdf';
import type { Role } from '../fixtures/stock-company';
import { runHeldRoom } from '../quality/held-room';
import { openInItsLanguage } from './sign-in';

/** *Screens* in docs/stages/06-quality/design.md: what the pages of receipts show, the overview, the two reports and the four papers. */
let room: Awaited<ReturnType<typeof runHeldRoom>>;
let movement: string;
let receipt: string;
let inspection: string;
let hold: string;
let cancelled: string;
/** On no page of quality and on no paper, whoever opens it. */
const COST = 4321.99;

/** A picture that is as large as those of a phone's camera, because a small one would be drawn small. */
const photo = (width: number, height: number) => {
  const crc = (bytes: Buffer) => ~bytes.reduce((sum, byte) => { sum ^= byte; for (let bit = 0; bit < 8; bit++) sum = sum & 1 ? (sum >>> 1) ^ 0xedb88320 : sum >>> 1; return sum; }, ~0) >>> 0;
  const number = (value: number) => { const bytes = Buffer.alloc(4); bytes.writeUInt32BE(value); return bytes; };
  const part = (name: string, data: Buffer) => { const named = Buffer.concat([Buffer.from(name), data]); return Buffer.concat([number(data.length), named, number(crc(named))]); };
  const pixels = Buffer.alloc((width + 1) * height, 128);
  for (let row = 0; row < height; row++) pixels[row * (width + 1)] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', Buffer.concat([number(width), number(height), Buffer.from([8, 0, 0, 0, 0])])), part('IDAT', deflateSync(pixels)), part('IEND', Buffer.alloc(0)),
  ]);
};
const uploaded = async (name: string) => {
  const body = photo(1200, 900);
  const { fileId, uploadUrl, method, headers } = (await room.call('inspector', 'POST', '/storage/upload/presigned', { filename: name, mimeType: 'image/png', size: body.length })).data;
  const { pathname, search } = new URL(uploadUrl, room.app.origin);
  expect((await fetch(room.app.origin + pathname + search, { method, headers, body: new Uint8Array(body) })).ok).toBe(true);
  await room.call('inspector', 'POST', '/storage/upload/complete', { fileId });
  return fileId as string;
};

test.beforeAll(async () => {
  test.setTimeout(240_000);
  room = await runHeldRoom('objectstack.config.ts');
  // 100 PANEL are inspected and 8 of them rejected, with three pictures. 30 PANEL of the same receipt still wait.
  const came = await room.receive('MAIN', [{ item: 'PANEL', quantity: 100, unit_cost: COST }, { item: 'PANEL', quantity: 30, unit_cost: COST }], { supplier: room.idOf('BOARDMILL') });
  movement = came.id;
  const [first, second] = await room.inspections({ source_record: movement });
  inspection = first.id;
  expect(second.quantity).toBe(30);
  await room.start(inspection);
  await room.fillAll(inspection, true);
  const pictures = [await uploaded('1.png'), await uploaded('2.png'), await uploaded('3.png')];
  hold = (await room.finish(inspection, { rejected: 8, reason: 'material', what_is_wrong: 'Deep scratches', pictures })).data.hold_id;
  expect(await room.decide(hold, 'good', 2)).toMatchObject({ ok: true });
  // By hand, for the same reason: it has no inspection.
  expect(await room.hold('PANEL', 5, { what_is_wrong: 'Fell from the van' })).toMatchObject({ ok: true });
  // What is wrong inside the company is not for the supplier.
  expect(await room.call('qualityManager', 'PATCH', `/data/erp_hold/${hold}`, { cause: 'Our driver was careless' })).toMatchObject({ ok: true });

  const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 10, price: COST }] });
  const received = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity: 10 }] });
  receipt = received.id;
  await room.finishedOf(received.lines[0], 4);

  // Held for the same reason and counted nowhere, because the receipt was reversed.
  const reversed = await room.receipt('PANEL', 20);
  cancelled = (await room.finishedOf(reversed.lines[0], 9)).hold;
  expect(await room.press('erp_stock_movement', 'erp_reverse_movement', reversed.id, 'manager')).toMatchObject({ ok: true });
});
test.afterAll(() => room?.close());

const open = (page: Page, who: Role, path: string) => openInItsLanguage(page, room.app, room.users[who], path);
const iPhone = (({ defaultBrowserType: _, ...phone }) => phone)(devices['iPhone 13']); // a describe block cannot change the browser
const LANGUAGES = {
  English: {
    locale: 'en-US', inspections: /^Inspections/, holds: /^Held Goods/, waiting: 'Lines That Wait for Inspection', held: 'HELD', complaint: /Complaint HG-\d+/, sheet: /Inspection IN-\d+/, notOk: /Not OK in the End/, left: /Left\s*6(?!\d)/, cancelled: /Cancelled Complaint HG-\d+/,
    supplier: /Supplier.*Item.*Unit.*Month/s, share: 'Not OK in Percent', material: 'Material', good: 'Good after All',
  },
  Chinese: {
    locale: 'zh-CN', inspections: /^检验单/, holds: /^扣留单/, waiting: '等待检验的明细', held: '已扣留', complaint: /质量投诉 HG-\d+/, sheet: /检验单 IN-\d+/, notOk: /最终不合格数量/, left: /剩余\s*6(?!\d)/, cancelled: /已取消的质量投诉 HG-\d+/,
    supplier: /供应商.*物料.*单位.*月份/s, share: '不合格率', material: '用料', good: '复判合格',
  },
};

for (const [language, words] of Object.entries(LANGUAGES)) {
  for (const [screen, use] of [['a desktop', {}], ['a phone', iPhone]] as const) {
    test.describe(`in ${language} on ${screen}`, () => {
      test.use({ ...use, locale: words.locale });

      test('a clerk finds the inspections and the held goods of a receipt', async ({ page }) => {
        await open(page, 'clerk', `erp_purchase_receipt/record/${receipt}`);
        for (const path of [undefined, `erp_stock_movement/record/${movement}`]) {
          if (path) await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
          await page.getByRole('tab', { name: words.inspections }).click();
          await expect(page.getByRole('main').getByText(/^IN-\d+$/).first()).toBeVisible();
          // On a phone the tabs that do not fit are in a menu.
          const tab = page.getByRole('tab', { name: words.holds });
          if (!(await tab.isVisible())) await page.locator('button[data-record-tab-more]').click();
          await tab.or(page.getByRole('menuitem', { name: words.holds })).filter({ visible: true }).first().click();
          await expect(page.getByRole('main').getByText(/^HG-\d+$/).first()).toBeVisible();
        }
      });

      test('the reports say how good a supplier is, and why goods were held', async ({ page }) => {
        // 110 inspected, 8 and 4 rejected, 2 of them good after all: 10 are 9.1 %.
        await open(page, 'inspector', 'report/erp_supplier_quality');
        const report = page.getByRole('main');
        await expect(report).toContainText(words.supplier);
        for (const text of ['Board Mill', '110', '9.1%', words.share]) await expect(report).toContainText(text);
        // 10 of inspections and 5 by hand.
        await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/report/erp_hold_reasons`);
        await expect(report).toContainText(words.material);
        await expect(report).toContainText('15');
        await expect(page.locator('body')).not.toContainText('4,321');
      });

      test('the papers are in the language of the reader, with large pictures and without a price', async ({ page }) => {
        const paper = page.locator('[data-print-page]');
        const show = async (path: string) => { await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`); await expect(paper).toBeVisible(); };
        await open(page, 'manager', `erp_stock_movement/record/${movement}/page/erp_movement_slip`);
        await expect(paper).toContainText(words.waiting);
        // The line that waits, and not the one that is done.
        await expect(paper.getByText(/IN-\d+/)).toHaveCount(1);
        await expect(paper).toContainText('IN-000002');
        // Not even for a manager, who sees what goods cost.
        await expect(paper).not.toContainText(/4,?321/);

        await show(`erp_inspection/record/${inspection}/page/erp_inspection_sheet`);
        await expect(paper).toContainText(words.sheet);
        await expect(paper).toContainText('A scratch');
        await expect(paper).not.toContainText(/4,?321/);

        await show(`erp_hold/record/${hold}/page/erp_held_label`);
        const held = paper.getByText(words.held, { exact: true });
        await expect(held).toBeVisible();
        expect(await held.evaluate((text) => parseFloat(getComputedStyle(text).fontSize))).toBeGreaterThan(80);
        // 8 were held, and 2 of them were good after all.
        await expect(paper).toContainText(words.left);
        await expect(paper).not.toContainText(/4,?321/);

        await show(`erp_hold/record/${hold}/page/erp_complaint`);
        for (const text of [words.complaint, words.notOk, 'Board Mill', 'Deep scratches']) await expect(paper).toContainText(text);
        const pictures = paper.locator('img');
        await expect(pictures).toHaveCount(3);
        for (const picture of await pictures.all()) {
          await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBe(1200);
          expect((await picture.boundingBox())!.width).toBeGreaterThan(300);
        }
        await expect(paper).not.toContainText('careless');
        await expect(paper).not.toContainText(/4,?321/);
        await expect(paper).not.toContainText(words.cancelled);
        await show(`erp_hold/record/${cancelled}/page/erp_complaint`);
        await expect(paper).toContainText(words.cancelled);
      });
    });
  }
}

test('a complaint is printed on A4, two pictures on a sheet at most, and a label on A5', async ({ page }) => {
  const printed = async (path: string) => {
    await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/${path}`);
    await expect(page.locator('[data-print-page]')).toContainText(/HG-\d+/);
    await expect.poll(() => page.locator('[data-print-page] img').evaluateAll((all) => all.every((one) => (one as HTMLImageElement).naturalWidth > 0))).toBe(true);
    const pdf = await getDocumentProxy(new Uint8Array(await page.pdf({ preferCSSPageSize: true })));
    const { text } = await extractText(pdf, { mergePages: false });
    const [, , width, height] = (await pdf.getPage(1)).view;
    return { size: `${Math.round(width)} x ${Math.round(height)}`, sheets: text };
  };
  await open(page, 'qualityManager', 'dashboard/erp_quality_home');
  await expect(page.getByRole('main')).toContainText('Quality Overview');
  const complaint = await printed(`erp_hold/record/${hold}/page/erp_complaint`);
  expect(complaint.size).toMatch(/^59[45] x 842$/);
  expect(complaint.sheets.length).toBe(2);
  for (const sheet of complaint.sheets) expect(sheet).toContain('Complaint HG-');
  const label = await printed(`erp_hold/record/${hold}/page/erp_held_label`);
  expect(label.size).toMatch(/^59[45] x (419|420)$/);
  expect(label.sheets.length).toBe(1);
});

test('a click on what was held lists exactly the goods that were counted, those held by hand too', async ({ page }) => {
  await open(page, 'qualityManager', 'dashboard/erp_quality_home');
  const row = page.getByRole('main').getByRole('row').filter({ hasText: 'Material' });
  await expect(row).toContainText('15');
  await expect(row).toContainText('3');
  await row.getByRole('cell').last().click();
  await expect(page.getByText(/^HG-\d+$/)).toHaveCount(3);
});

test('the slip of a receipt of which nothing waits has no empty table', async ({ page }) => {
  const opening = await room.holds('LEG', 3);
  await open(page, 'manager', `erp_stock_movement/record/${opening.id}/page/erp_movement_slip`);
  await expect(page.locator('[data-print-page]')).toContainText('LEG');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[data-print-page]')).not.toContainText('Wait for Inspection');
});

test('somebody who sees no inspections opens a receipt and its slip all the same', async ({ page }) => {
  await open(page, 'technician', `erp_stock_movement/record/${movement}`);
  await expect(page.getByRole('main')).toContainText('SM-000001');
  await expect(page.getByRole('main')).not.toContainText(/IN-\d+/);
  await page.goto(`${room.app.origin}/_console/apps/app.objectstack.hoterp/erp_stock_movement/record/${movement}/page/erp_movement_slip`);
  await expect(page.locator('[data-print-page]')).toContainText('SM-000001');
  await expect(page.locator('[data-print-page]')).toContainText('PANEL-18');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[data-print-page]')).not.toContainText(/inspection|permission/i);
});
