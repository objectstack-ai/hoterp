import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { accepting } from './accepting';
import { openInstalled, T, UNITS, type Installed } from './installed';

/** *Order*, *Request*, *Make* and *Plan*: the examples of rules 263 to 265 of docs/stages/05/design.md in the installed app, worked out by hand. The clock stands at noon. */
let app: Installed;
let on: ReturnType<typeof accepting>;
beforeAll(async () => {
  app = await openInstalled();
  on = accepting(app);
});
beforeEach(() => app.begin());
afterEach(() => void vi.useRealTimers());
afterAll(() => app?.close());

const FIRST = [
  'order 20 BOARD for T+15 on T+8',
  'make 26 DESK for T+20 on T+18',
  'order 2.5 GLUE for T+18 on T+14',
  'order 100 LEG for T+18 on T+8',
  'order 200 SCREW for T+18 on T+13',
  'make 16 TOP for T+18 on T+15',
];
const without = (list: string[], ...items: string[]) => list.filter((one) => !items.some((item) => one.includes(` ${item} `)));
const supplier = (code: string | null) => ({ preferred_supplier: code && app.idOf(code) });
const preferred = async (...items: string[]) => {
  for (const item of items) await app.good(app.call('masterData', 'PATCH', `/data/erp_item/${app.idOf(item)}`, supplier('MILL')));
};
/** EX-05-01. "LEG and BOARD have the same preferred supplier", and so have the others here. */
const first = async () => {
  await app.desks();
  await preferred('LEG', 'BOARD', 'SCREW', 'GLUE');
  await app.usualStock();
  await app.sold('S1', [{ item: 'DESK', quantity: 30, promised_on: T(20) }]);
  expect((await app.plans()).suggested).toEqual(FIRST);
};
const pin = (values: Record<string, unknown> = {}) => app.pin({ ...supplier('MILL'), ...values });

describe('Accepting', () => {
  it('EX-05-24, EX-05-75: from a suggestion to a draft, and a deleted draft', async () => {
    await first();
    const made = await on.accept('make', ['DESK']);
    expect([made.yes, made.no]).toEqual([['DESK T+20'], {}]);
    expect(await on.draftOf(made.after[0], 'W1')).toEqual(['draft: 26 DESK from T+18 to T+20 in MAIN']);
    expect((await app.rows('erp_work_order_material', { work_order: app.of('W1') })).map((line) => `${Number(line.planned_quantity)} ${app.codeOf(line.item)}`).sort()).toEqual(['1.3 GLUE', '104 LEG', '26 TOP', '437 SCREW']);

    const ordered = await on.accept('order', ['LEG', 'BOARD']);
    expect([ordered.yes, ordered.no]).toEqual([['BOARD T+15', 'LEG T+18'], {}]);
    expect(ordered.made).toMatchObject([{ supplier: 'Mill', lines: '2', warehouse: 'MAIN' }]);
    expect(new Set(ordered.after.map(({ purchase_order }) => purchase_order)).size).toBe(1);
    expect((await on.draftOf(ordered.after[0], 'P1')).sort()).toEqual(['draft: 100 LEG for T+18 in MAIN', 'draft: 20 BOARD for T+15 in MAIN']);

    const plan = await app.plans();
    expect([plan.suggested, plan.messages]).toEqual([without(FIRST, 'DESK', 'LEG', 'BOARD'), []]);
    // EX-05-75
    await app.good(app.call('purchasing', 'DELETE', `/data/erp_purchase_order/${app.of('P1')}`));
    expect(await on.accept('order', ['SCREW'])).toMatchObject({ yes: ['SCREW T+18'] });
    expect((await app.plans()).suggested).toEqual(without(FIRST, 'DESK', 'SCREW'));
  });

  it('EX-05-25: a late one', async () => {
    await app.desks();
    await preferred('LEG');
    await app.sold('S1', [{ item: 'DESK', quantity: 10, promised_on: T(6) }]);
    const { suggested } = await app.plans();
    const { after } = await on.accept('order', ['LEG']);
    expect(await on.draftOf(after[0], 'P1')).toEqual(['draft: 50 LEG for T+10 in MAIN']);
    const plan = await app.plans();
    expect([plan.suggested, plan.messages]).toEqual([without(suggested, 'LEG'), ['P1/1 needed_earlier T+4']]);
  });

  it('EX-05-26: less is needed by now', async () => {
    await first();
    await app.receive('MAIN', [{ item: 'LEG', quantity: 7 }]);
    expect(await on.accept('order', ['LEG', 'BOARD'])).toMatchObject({ yes: ['BOARD T+15', 'LEG T+18'], no: {} });

    await app.begin();
    await first();
    await app.receive('MAIN', [{ item: 'LEG', quantity: 14 }]);
    expect(await on.accept('order', ['LEG', 'BOARD'])).toMatchObject({ yes: ['BOARD T+15'], no: { changed: `LEG ${T(18)}` } });

    await app.begin();
    await first();
    await app.issue('MAIN', [{ item: 'LEG', quantity: 7 }]);
    expect(await on.accept('order', ['LEG', 'BOARD'])).toMatchObject({ yes: ['BOARD T+15', 'LEG T+18'], no: {} });
  });

  it('EX-05-27, EX-05-28: a second person, and ordered by hand meanwhile', async () => {
    await first();
    const all = await on.open('BOARD', 'GLUE', 'LEG', 'SCREW');
    expect(await on.accept('order', ['BOARD', 'GLUE', 'SCREW'])).toMatchObject({ yes: ['BOARD T+15', 'GLUE T+18', 'SCREW T+18'], no: {} });
    const [order] = await app.rows('erp_purchase_order');
    const taken = await on.press('order', all.filter(({ item_code }) => item_code !== 'LEG').map(({ id }) => id));
    expect(taken).toMatchObject({ ok: false, code: 'SUGGESTIONS_NOT_ACCEPTED' });
    expect(taken.message).toContain(`SCREW for ${T(18)}: this has been accepted already, see ${order.order_number}.`);

    await app.bought('P1', [{ item: 'LEG', quantity: 100, expected_on: T(18) }]);
    expect(await on.accept('order', ['LEG'])).toMatchObject({ yes: [], no: { SUGGESTIONS_NOT_ACCEPTED: expect.stringContaining('Press Calculate') } });
    expect(await app.rows('erp_purchase_order')).toHaveLength(2);
  });

  it.each([['is inactive', { active: false }], ['is planned by level', { planned_by: 'level' }]])('EX-05-130: the product was given up after the run and %s', async (_, given_up) => {
    await app.planned('FRAM', { get_it_by: 'making', active: true });
    await app.planned('BOLT', {});
    await app.bill('FRAM', [['BOLT', 4]]);
    await app.sold('S1', [{ item: 'FRAM', quantity: 30, promised_on: T(20) }]);
    expect((await app.plans()).suggested).toEqual([expect.stringMatching(/^order 120 BOLT /), expect.stringMatching(/^make 30 FRAM for T\+20 /)]);

    await app.good(app.call('masterData', 'PATCH', `/data/erp_item/${app.idOf('FRAM')}`, given_up));
    expect(await on.accept('request', ['BOLT'])).toMatchObject({ yes: [], no: { SUGGESTIONS_NOT_ACCEPTED: expect.stringContaining('or less is needed. Press Calculate.') } });
    expect(await app.rows('erp_purchase_request')).toEqual([]);
    expect((await app.plans()).suggested).toEqual([]);
  });

  it('EX-05-30: the same quantity, another need', async () => {
    await pin({ in_multiples_of: 50 });
    await app.minimum('PIN', 10);
    await app.needs([50, 40]);
    expect((await app.plans()).suggested).toEqual(['order 50 PIN for T+5 on T', 'order 50 PIN for T+40 on T+35']);
    await app.receive('MAIN', [{ item: 'PIN', quantity: 10 }]);
    expect(await on.accept('order', ['PIN T+5'])).toMatchObject({ yes: [], no: { SUGGESTIONS_NOT_ACCEPTED: expect.stringContaining('or less is needed. Press Calculate.') } });

    await app.begin();
    await pin({ in_multiples_of: 10 });
    await app.sold('S1', [{ item: 'PIN', quantity: 3, promised_on: T(-4) }], { order_date: T(-5), reserve_stock: 'by_hand' });
    expect((await app.plans()).suggested).toEqual(['order 10 PIN for T on T']);
    await app.receive('MAIN', [{ item: 'PIN', quantity: 2 }]);
    app.on(1);
    const { yes, after } = await on.accept('order', ['PIN']);
    expect([yes, await on.draftOf(after[0], 'P1')]).toEqual([['PIN T'], ['draft: 10 PIN for T+6 in MAIN']]);

    await app.begin();
    await pin();
    await app.minimum('PIN', 20);
    expect((await app.plans()).suggested).toEqual(['order 20 PIN for T+5 on T']);
    await app.receive('MAIN', [{ item: 'PIN', quantity: 12 }]);
    expect(await on.accept('order', ['PIN'])).toMatchObject({ yes: [], no: { SUGGESTIONS_NOT_ACCEPTED: expect.stringContaining('or less is needed. Press Calculate.') } });
  });

  it('EX-05-62: the earliest first', async () => {
    await pin();
    await app.needs([4, 10], [3, 12], [2, 12], [5, 30]);
    await app.plans();
    expect(await on.accept('order', ['PIN T+30'])).toMatchObject({ yes: [], no: { SUGGESTIONS_NOT_ACCEPTED: expect.stringContaining('an earlier suggestion for PIN in MAIN is still open') } });
    const { yes, after, made } = await on.accept('order', ['PIN T+30', 'PIN T+10', 'PIN T+12']);
    expect([yes, made.length]).toEqual([['PIN T+10', 'PIN T+12', 'PIN T+30'], 1]);
    expect(await on.draftOf(after[0], 'P1')).toEqual(['draft: 4 PIN for T+10 in MAIN', 'draft: 5 PIN for T+12 in MAIN', 'draft: 5 PIN for T+30 in MAIN']);
  });

  it('EX-05-71: by the box', async () => {
    await first();
    const box = (item: string, base_units_per_unit: number) => app.create('masterData', 'erp_item_unit', { item: app.idOf(item), unit: UNITS.box, base_units_per_unit });
    await app.unitHolds('SCREW', UNITS.box, 200);
    const priced = (item: string) => app.create('purchasing', 'erp_supplier_item', { item: app.idOf(item), supplier: app.idOf('MILL'), unit: UNITS.box, price: 9, currency: 'USD' });
    await priced('SCREW');
    const lineOf = async ({ after }: Awaited<ReturnType<typeof on.accept>>) => {
      const [{ quantity, unit, price, amount }] = await app.rows('erp_purchase_order_line', { purchase_order: after[0].purchase_order });
      return [Number(quantity), unit, price == null ? null : Number(price), amount == null ? null : Number(amount)];
    };
    expect(await lineOf(await on.accept('order', ['SCREW']))).toEqual([1, UNITS.box, 9, 9]);

    for (const [code, holds, needed, line] of [['NAIL', 200, 300, [1.5, UNITS.box, 9, 13.5]], ['TACK', 7, 100, [100, UNITS.piece, null, null]]] as const) {
      await app.begin();
      await app.planned(code, { days_to_get_it: 5, ...supplier('MILL') });
      await box(code, holds);
      await priced(code);
      await app.sold('S1', [{ item: code, quantity: needed, promised_on: T(9) }]);
      await app.plans();
      expect(await lineOf(await on.accept('order', [code])), code).toEqual(line);
    }
  });

  it('EX-05-76: a minimum hurries nobody, also when it is made', async () => {
    await app.desks();
    await app.minimum('DESK', 5);
    await app.bought('P1', [{ item: 'LEG', quantity: 50, expected_on: T(30) }]);
    await app.plans();
    const { yes, after } = await on.accept('make', ['DESK']);
    expect([yes, await on.draftOf(after[0], 'W1')]).toEqual([['DESK T+12'], ['draft: 5 DESK from T+10 to T+12 in MAIN']]);
    const plan = await app.plans();
    expect([plan.messages, plan.late, plan.ready.filter((one) => one.includes('late'))]).toEqual([[], [], []]);
  });

  it('EX-05-77: the other one was cancelled', async () => {
    const fromFour = async () => {
      await pin();
      await app.needs([4, 10], [3, 12], [2, 12], [5, 30]);
      await app.plans();
    };
    await fromFour();
    await app.does('erp_sales_order', 'erp_cancel_sales_order', 'S4', 'sales');
    expect(await on.accept('order', ['PIN T+10'])).toMatchObject({ yes: ['PIN T+10'], no: {} });
    expect(await on.accept('order', ['PIN T+12', 'PIN T+30'])).toMatchObject({ yes: ['PIN T+12'], no: { changed: `PIN ${T(30)}` } });

    await app.begin();
    await fromFour();
    await app.does('erp_sales_order', 'erp_cancel_sales_order', 'S1', 'sales');
    expect(await on.accept('order', ['PIN T+10', 'PIN T+12', 'PIN T+30'])).toMatchObject({ yes: ['PIN T+12', 'PIN T+30'], no: { changed: `PIN ${T(10)}` } });
  });

  it('EX-05-80: two levels in one press', async () => {
    await first();
    const both = await on.accept('make', ['DESK', 'TOP']);
    expect(both).toMatchObject({ yes: ['DESK T+20', 'TOP T+18'], no: {}, made: [{ item: 'DESK', quantity: 26, start_on: T(18) }, { item: 'TOP', quantity: 16, start_on: T(15) }] });

    await app.begin();
    await first();
    await app.receive('MAIN', [{ item: 'DESK', quantity: 4 }]);
    expect(await on.accept('make', ['DESK', 'TOP'])).toMatchObject({ yes: ['TOP T+18'], no: { changed: `DESK ${T(20)}` } });

    await app.begin();
    await first();
    await app.receive('MAIN', [{ item: 'TOP', quantity: 12 }]);
    expect(await on.accept('make', ['DESK', 'TOP'])).toMatchObject({ yes: ['DESK T+20'], no: { changed: `TOP ${T(18)}` } });
  });
});

describe('What is made, and what is left alone', () => {
  const patch = (item: string, values: Record<string, unknown>) => app.good(app.call('masterData', 'PATCH', `/data/erp_item/${app.idOf(item)}`, values));

  it('rule 263: one order for each supplier and planning place, the chosen supplier, and a request', async () => {
    await app.warehouse('SHOP', { planned: 'by_itself' });
    await pin();
    await app.planned('NAIL', { days_to_get_it: 5, ...supplier('PAINTCO') });
    await app.sold('S1', [
      { item: 'PIN', quantity: 4, promised_on: T(9) }, { item: 'PIN', quantity: 6, warehouse: 'SHOP', promised_on: T(9) }, { item: 'NAIL', quantity: 7, promised_on: T(9) },
    ]);
    const { suggested } = await app.plans();
    expect(suggested.sort()).toEqual(['order 4 PIN for T+9 on T+4', 'order 6 PIN for T+9 on T+4 in SHOP', 'order 7 NAIL for T+9 on T+4']);
    const ids = (await on.open()).map(({ id }) => id);
    const { made } = await app.good(on.press('order', ids));
    expect(made).toMatchObject([{ supplier: 'Mill', warehouse: 'MAIN' }, { supplier: 'Mill', warehouse: 'SHOP' }, { supplier: 'Paintco', warehouse: 'MAIN' }]);
    expect((await app.rows('erp_purchase_order_line')).map((line) => `${Number(line.quantity)} ${app.codeOf(line.item)} ${app.codeOf(line.warehouse)}`).sort()).toEqual(['4 PIN MAIN', '6 PIN SHOP', '7 NAIL MAIN']);

    await app.begin();
    await pin(supplier(null));
    await app.planned('NAIL', { days_to_get_it: 2, ...supplier('PAINTCO') });
    await app.sold('S1', [{ item: 'PIN', quantity: 4, promised_on: T(9) }, { item: 'NAIL', quantity: 7, promised_on: T(9) }]);
    await app.plans();
    expect(await on.accept('order', ['PIN', 'NAIL'])).toMatchObject({ yes: ['NAIL T+9'], no: { no_supplier: `PIN ${T(9)}` } });
    // Production may ask Purchasing for it.
    const [pinOne] = await on.open('PIN');
    expect(await on.press('request', [pinOne.id], {}, 'production')).toMatchObject({ ok: true });
    const [accepted] = await app.rows('erp_suggestion', { id: pinOne.id });
    expect([(await app.rows('erp_purchase_request')).length, await on.draftOf(accepted, 'R1')]).toEqual([1, ['draft: 4 PIN for T+9 in MAIN']]);

    await app.begin();
    await pin(supplier(null));
    await app.needs([4, 9]);
    await app.plans();
    expect(await on.accept('order', ['PIN'], { supplier: app.idOf('PAINTCO') })).toMatchObject({ yes: ['PIN T+9'], made: [{ supplier: 'Paintco' }] });
  });

  it('rule 263: what is not to be ordered or made, is not planned by need any more, or has no bill', async () => {
    await first();
    const [desk, leg, board, top] = await on.open('DESK', 'LEG', 'BOARD', 'TOP');
    expect((await on.press('order', [desk.id])).message).toContain(`DESK for ${T(20)} is to be made, not to be ordered.`);
    expect((await on.press('make', [leg.id])).message).toContain(`LEG for ${T(18)} is to be ordered, not to be made.`);
    await patch('BOARD', { planned_by: 'level' });
    expect((await on.press('order', [board.id])).message).toContain('BOARD is not planned by need any more.');
    const [bill] = await app.rows('erp_bill_of_materials', { item: app.idOf('TOP'), status: 'active' });
    await app.write('erp_bill_of_materials', bill.id, { status: 'retired' });
    expect((await on.press('make', [top.id])).message).toContain('TOP has no active bill of materials.');
    await patch('LEG', { active: false });
    expect((await on.press('order', [leg.id])).message).toContain('LEG is inactive.');
    await patch('LEG', { active: true });
    expect(await app.rows('erp_purchase_order')).toEqual([]);
    expect(await app.rows('erp_work_order')).toEqual([]);
  });

  it('rule 264: a suggestion is accepted once, and one whose draft was deleted is named', async () => {
    await pin();
    await app.needs([4, 9]);
    await app.plans();
    const [{ id }] = await on.open('PIN');
    const { after } = await on.accept('order', ['PIN']);
    await app.good(app.call('purchasing', 'DELETE', `/data/erp_purchase_order/${after[0].purchase_order}`));
    expect((await on.press('order', [id])).message).toContain('the draft was deleted since. Press Calculate.');
    expect((await app.plans()).suggested).toEqual(['order 4 PIN for T+9 on T+4']);
    expect((await on.press('order', [id])).ok).toBe(false);
  });

  it.each([false, true])('EX-05-132: the product was given up two levels higher, and planned again: %s', async (again) => {
    await app.planned('DESK', { get_it_by: 'making', active: true });
    await app.planned('TOP', { get_it_by: 'making' });
    await app.planned('PIN', { ...supplier('MILL') });
    await app.bill('DESK', [['TOP', 1]]);
    await app.bill('TOP', [['PIN', 2]]);
    await app.sold('S1', [{ item: 'DESK', quantity: 10, promised_on: T(20) }]);
    expect((await app.plans()).suggested).toEqual(['order 20 PIN', 'make 10 DESK', 'make 10 TOP'].sort((a, b) => a.split(' ')[2].localeCompare(b.split(' ')[2])).map((one) => expect.stringContaining(one)));
    await app.good(app.call('masterData', 'PATCH', `/data/erp_item/${app.idOf('DESK')}`, { active: false }));
    if (again) return void expect((await app.plans()).suggested).toEqual([]);
    expect(await on.accept('make', ['TOP'])).toMatchObject({ yes: [], no: { SUGGESTIONS_NOT_ACCEPTED: expect.stringContaining('or less is needed. Press Calculate.') } });
    expect(await app.rows('erp_work_order')).toEqual([]);
    const { yes, after } = await on.accept('order', ['PIN']);
    expect([yes.length, await on.draftOf(after[0], 'P1')]).toEqual([1, [expect.stringMatching(/^draft: 20 PIN /)]]);
  });

  it('EX-05-131: ticked, and gone', async () => {
    for (const code of ['BOLT', 'SCREW']) await app.planned(code, { days_to_get_it: 5, ...supplier('MILL') });
    await app.sold('S1', [{ item: 'BOLT', quantity: 4, promised_on: T(9) }, { item: 'SCREW', quantity: 7, promised_on: T(9) }]);
    await app.plans();
    const old = (await on.open('BOLT', 'SCREW')).map(({ id }) => id);
    await app.bought('P1', [{ item: 'BOLT', quantity: 4, expected_on: T(8) }]);
    expect((await app.plans()).suggested).toEqual(['order 7 SCREW for T+9 on T+4']);
    // The platform says it, before the button of the app is asked, and the screen says how many are gone (test/browser/planning.spec.ts). For a run that ends while the button waits: test/postgres/planning-accepting-too-late.test.ts.
    expect(await on.press('order', old)).toMatchObject({ ok: false, code: 'RECORD_NOT_FOUND' });
    expect(await app.rows('erp_purchase_order')).toHaveLength(1);
    const { yes, after } = await on.accept('order', ['SCREW']);
    expect([yes, await on.draftOf(after[0], 'P2')]).toEqual([['SCREW T+9'], ['draft: 7 SCREW for T+9 in MAIN']]);
  });
});

describe('What else may have changed', () => {
  it('rule 264: a draft that was changed by less than the plan shows counts, and one that was not is no change', async () => {
    await pin();
    await app.create('masterData', 'erp_item_unit', { item: app.idOf('PIN'), unit: 'XPX', base_units_per_unit: 0.5 });
    await app.sold('S1', [{ item: 'PIN', quantity: 10, promised_on: T(10) }]);
    // 2.999995 pieces, so 7.000005 are missing.
    await app.asked('R1', [['PIN', 5.99999, { unit: 'XPX', needed_by: T(1) }]], { submitted: false });
    const { suggested, cover } = await app.plans();
    expect([suggested, cover]).toEqual([['order 8 PIN for T+10 on T+5'], { PIN: 1 }]); // 0.999995
    const change = async (quantity: number) => app.good(app.call('employee', 'PATCH', `/data/erp_purchase_request_line/${app.of('R1/1')}`, { quantity }));
    await change(6);
    // 3 pieces are shown alike, but 7 are enough now.
    expect(await on.accept('request', ['PIN'])).toMatchObject({ yes: [], no: { SUGGESTIONS_NOT_ACCEPTED: expect.stringContaining('or less is needed. Press Calculate.') } });
    await change(5.99999);
    expect(await on.accept('request', ['PIN'])).toMatchObject({ yes: [expect.anything()] });
  });

  it('rule 263: a warehouse that is no longer planned by itself, an inactive supplier that was chosen, and more than 500', async () => {
    await app.good(app.warehouse('SHOP', { planned: 'by_itself' }));
    await pin();
    await app.sold('S1', [{ item: 'PIN', quantity: 4, promised_on: T(9) }, { item: 'PIN', quantity: 6, warehouse: 'SHOP', promised_on: T(9) }]);
    expect((await app.plans()).suggested.sort()).toEqual(['order 4 PIN for T+9 on T+4', 'order 6 PIN for T+9 on T+4 in SHOP']);
    await app.good(app.warehouse('SHOP', { planned: 'with_main' }));
    const ids = (await on.open()).map(({ id }) => id);
    // The 6 for SHOP are needed in MAIN now, so more is needed there than the run knew, and the 4 are accepted.
    const answer = await on.press('order', ids);
    expect(answer).toMatchObject({ ok: true });
    expect((answer.data.result ?? answer.data).not_a_place).toBe(`PIN ${T(9)}`);
    expect((await app.rows('erp_purchase_order_line')).map((line) => `${Number(line.quantity)} ${app.codeOf(line.warehouse)}`)).toEqual(['4 MAIN']);
    expect((await app.plans()).suggested).toEqual(['order 6 PIN for T+9 on T+4']);

    await app.good(app.call('masterData', 'PATCH', `/data/erp_supplier/${app.idOf('PAINTCO')}`, { active: false }));
    const refused = await on.press('order', (await on.open()).map(({ id }) => id), { supplier: app.idOf('PAINTCO') });
    await app.good(app.call('masterData', 'PATCH', `/data/erp_supplier/${app.idOf('PAINTCO')}`, { active: true }));
    expect(refused).toMatchObject({ ok: false, code: 'SUGGESTIONS_NOT_ACCEPTED', message: expect.stringContaining('PAINTCO is inactive') });
    // One that a new plan has taken away since the list was opened: the platform refuses the whole press before the button of the app is asked (written on #380).
    const [one] = await on.open();
    expect(await on.press('order', [one.id, 'no-longer-there'])).toMatchObject({ ok: false, code: 'RECORD_NOT_FOUND' });
    expect(await on.press('order', [one.id])).toMatchObject({ ok: true });

    const { id: _, ...values } = one;
    await app.engine.insert('erp_suggestion', Array.from({ length: 501 }, (_, i) => ({ ...values, id: `many-${i}`, quantity: i + 1 })), { context: { isSystem: true, skipTriggers: true } });
    expect(await on.press('order', Array.from({ length: 501 }, (_, i) => `many-${i}`))).toMatchObject({ ok: false, code: 'TOO_MANY_SUGGESTIONS', message: expect.stringContaining('501 suggestions') });
    expect(await app.rows('erp_purchase_order')).toHaveLength(2);
  });

  it('rule 264: what has happened in one planning place leaves the suggestion for another as it was', async () => {
    // More is missing in MAIN than in SHOP. So with what is there for MAIN, the 4 for SHOP would still look needed.
    for (const [found, comes, ordered] of [['SHOP', 4, '6 MAIN'], ['MAIN', 6, '4 SHOP']] as const) {
      await app.begin();
      await app.good(app.warehouse('SHOP', { planned: 'by_itself' }));
      await pin();
      await app.sold('S1', [{ item: 'PIN', quantity: 6, promised_on: T(9) }, { item: 'PIN', quantity: 4, warehouse: 'SHOP', promised_on: T(9) }]);
      expect((await app.plans()).suggested.sort()).toEqual(['order 4 PIN for T+9 on T+4 in SHOP', 'order 6 PIN for T+9 on T+4']);
      await app.receive(found, [{ item: 'PIN', quantity: comes }]);
      const answer = await app.good(on.press('order', (await on.open()).map(({ id }) => id)));
      expect(answer).toMatchObject({ changed: `PIN ${T(9)}` });
      expect((await app.rows('erp_purchase_order_line')).map((line) => `${Number(line.quantity)} ${app.codeOf(line.warehouse)}`)).toEqual([ordered]);
    }
  });

  it('rule 252: nothing is accepted for any warehouse when Settings name no active main one', async () => {
    await app.good(app.warehouse('SHOP', { planned: 'by_itself' }));
    await pin();
    await app.sold('S1', [{ item: 'PIN', quantity: 4, promised_on: T(9) }, { item: 'PIN', quantity: 6, warehouse: 'SHOP', promised_on: T(9) }]);
    await app.plans();
    const [settings] = await app.rows('erp_settings');
    await app.write('erp_settings', settings.id, { main_warehouse: null });
    const ids = (await on.open()).map(({ id }) => id);
    const answers = [await on.press('order', ids)];
    await app.write('erp_settings', settings.id, { main_warehouse: settings.main_warehouse });
    // Chosen, but closed since, which goes when nobody waits for its goods any more: the same, also when only suggestions for it are ticked.
    await app.does('erp_sales_order', 'erp_cancel_sales_order', 'S1', 'sales');
    await app.write('erp_warehouse', settings.main_warehouse, { active: false });
    for (const { id } of await on.open()) answers.push(await on.press('order', [id]));
    await app.write('erp_warehouse', settings.main_warehouse, { active: true });
    expect(answers).toHaveLength(3);
    for (const answer of answers) {
      expect(answer).toMatchObject({ ok: false, code: 'SUGGESTIONS_NOT_ACCEPTED', message: expect.stringContaining('no active main warehouse for planning is chosen') });
      expect(answer.message).not.toContain('MAIN');
    }
    expect(await app.rows('erp_purchase_order')).toEqual([]);
  });

  it('rule 264: 50 items are planned again in one press, the first by code', async () => {
    const codes = Array.from({ length: 51 }, (_, i) => `M${String(i).padStart(2, '0')}`);
    for (const code of codes) await app.planned(code, { days_to_get_it: 5, in_multiples_of: 10, ...supplier('MILL') });
    await app.sold('S1', codes.map((item) => ({ item, quantity: 5, promised_on: T(9) })), { reserve_stock: 'by_hand' });
    expect((await app.plans()).suggested).toHaveLength(51);
    // With 2 of each there, 3 are missing, and 10 come out again: those of which that is looked at are accepted.
    await app.receive('MAIN', codes.map((item) => ({ item, quantity: 2 })));
    const { yes, no } = await on.accept('order', [...codes].reverse());
    expect([yes, no]).toEqual([codes.slice(0, 50).map((code) => `${code} T+9`), { too_many_changed: `M50 ${T(9)}` }]);
  });
});

describe('Plan on the page of an item', () => {
  it('EX-05-01: what is there, needed, coming and suggested by date', async () => {
    await first();
    expect(await on.planOf('LEG')).toEqual(['T In stock +40 = 40', 'T+18 Suggested +100 = 140', 'T+18 Suggested DESK -104 = 36']);
    expect(await on.planOf('SCREW')).toEqual(['T In stock +500 = 500', 'T+5 Minimum -100 = 400', 'T+18 Suggested +200 = 600', 'T+18 Suggested DESK -437 = 163']);
    const [{ order_number }] = await app.rows('erp_sales_order');
    expect(await on.planOf('DESK')).toEqual(['T In stock +4 = 4', 'T+20 Suggested +26 = 30', `T+20 ${order_number} · 1 -30 = 0`]);
    await on.accept('make', ['DESK']);
    const [{ order_number: work }] = await app.rows('erp_work_order');
    expect(await on.planOf('DESK')).toEqual(['T In stock +4 = 4', `T+20 ${work}, draft +26 = 30`, `T+20 ${order_number} · 1 -30 = 0`]);
    expect(await on.planOf('TOP')).toEqual(['T In stock +10 = 10', 'T+18 Suggested +16 = 26', `T+18 ${work}, draft -26 = 0`]);
  });

  it('what is made from itself since the plan was calculated needs nothing (rule 260)', async () => {
    await pin();
    await app.planned('DESK', { get_it_by: 'making', days_to_get_it: 2 });
    await app.planned('TOP', { get_it_by: 'making', days_to_get_it: 3 });
    await app.bill('DESK', [['TOP', 1], ['PIN', 1]]);
    const bill = await app.bill('TOP', [['PIN', 2], ['BOARD', 1]]);
    await app.sold('S1', [{ item: 'DESK', quantity: 10, promised_on: T(20) }]);
    await app.plans();
    expect(await on.planOf('PIN')).toEqual(['T In stock +0 = 0', 'T+15 Suggested +20 = 20', 'T+15 Suggested TOP -20 = 0', 'T+18 Suggested +10 = 10', 'T+18 Suggested DESK -10 = 0']);
    // Written past the app, which activates no such bill.
    await app.engine.getDriverForObject('erp_bill_of_materials_line').execute(`update "erp_bill_of_materials_line" set "item" = '${app.idOf('DESK')}' where "bill" = '${bill}' and "item" = '${app.idOf('BOARD')}'`);
    expect(await on.planOf('PIN')).toEqual(['T In stock +0 = 0', 'T+15 Suggested +20 = 20', 'T+18 Suggested +10 = 30']);
  });

  it('is not there for an item planned by its level', async () => {
    await pin({ planned_by: 'level', get_it_by: null });
    expect(await app.press('erp_item', 'erp_plan_of_item', app.idOf('PIN'), 'purchasing')).toMatchObject({ ok: false, code: 'ITEM_PLANNED_BY_LEVEL' });
  });
});
