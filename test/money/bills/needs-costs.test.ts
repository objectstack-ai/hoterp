import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../../fixtures/config';
import type { Role } from '../../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from '../accounts-office';
import { billingFromSuppliers } from './supplier-acts';

/** *Who may do what* of docs/stages/03/design.md: whoever creates or changes a supplier's bill or credit, or one of its lines, holds *Sees costs* beside the right on the document. */
describe("Who enters suppliers' bills sees costs", () => {
  /** A set as a company makes it from one of ours, without *See and enter costs*. */
  const ownOf = (name: string, as: string) => {
    const set = (config.permissions as Record<string, any>[]).find((one) => one.name === name)!;
    return { ...set, name: as, label: as, isDefault: false, systemPermissions: set.systemPermissions.filter((one: string) => one !== 'erp_see_costs') };
  };
  const BILL = 'erp_purchase_bill';
  const REFUSED = { ok: false, status: 403, message: expect.stringContaining('See and enter costs') };
  let office: AccountsOffice;
  let bills: ReturnType<typeof billingFromSuppliers>;
  let without: Role;
  let both: Role;
  let manager: Role;
  beforeAll(async () => {
    office = await openAccountsOffice({ ...config, permissions: [...config.permissions!, ownOf('erp_accounts', 'own_accounts'), ownOf('erp_accounts_manager', 'own_manager')] } as unknown as typeof config);
    bills = billingFromSuppliers(office);
    const holding = async (...sets: string[]) => {
      const email = `${sets.join('-').replaceAll('_', '')}@example.com`;
      (office.tokens as Record<string, unknown>)[email] = await office.stack.signUp(email);
      const [{ id: user_id }] = await office.rows('sys_user', { email });
      for (const permission_set of sets) await office.stack.seed('sys_user_permission_set', [{ user_id, permission_set }]);
      return email as Role;
    };
    [without, both, manager] = [await holding('own_accounts'), await holding('own_accounts', 'erp_sees_costs'), await holding('own_manager')];
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());

  const ask = (by: Role, method: string, path: string, values?: Record<string, unknown>) => office.call(by, method, `/data/${path}`, values);
  const freight = (bill: { id: string }, price = 6) => ({ purchase_bill: bill.id, category: office.idOf('Freight'), quantity: 1, price });

  it.each(['bill', 'credit', 'opening', 'settled_outside'])('a new one of the kind %s is refused without it, and says which right is missing', async (kind) => {
    const values = { kind, supplier: office.idOf('MILL'), ...(kind === 'opening' ? { supplier_bill_number: 'OLD-1', opening_amount: 5 } : {}) };
    expect(await ask(manager, 'POST', BILL, values)).toMatchObject(REFUSED);
    expect(await office.rows(BILL)).toEqual([]);
    expect(await ask('accountsManager', 'POST', BILL, values)).toMatchObject({ ok: true });
  });

  it('so is every change of it, of a line and of the tax, and a new line; another set that holds the right is enough', async () => {
    const draft = await office.draftPurchaseBill({ lines: [{ price: 5, tax: await office.rate(10) }] });
    const [tax] = await office.rows(`${BILL}_tax`, { purchase_bill: draft.id });
    const changes = [
      ['PATCH', `${BILL}/${draft.id}`, { note: 'As agreed' }], ['PATCH', `${BILL}/${draft.id}`, { note: 'By agreement', corrected_by: null }], ['PATCH', `${BILL}/${draft.id}`, { total_on_paper: 5.5 }], ['PATCH', `${BILL}_line/${draft.lines[0]}`, { price: 6 }],
      ['PATCH', `${BILL}_line/${draft.lines[0]}`, { description: 'By lorry' }], ['POST', `${BILL}_line`, freight(draft)], ['PATCH', `${BILL}_tax/${tax.id}`, { tax: 0.61 }],
    ] as const;
    const all = async () => [await office.rows(BILL), await office.rows(`${BILL}_line`), await office.rows(`${BILL}_tax`)];
    const before = await all();
    for (const [method, path, values] of changes) expect(await ask(without, method, path, values), `${method} ${path}`).toMatchObject(REFUSED);
    expect(await all()).toEqual(before);
    for (const [method, path, values] of changes) expect(await ask(both, method, path, values), `${method} ${path}`).toMatchObject({ ok: true });
  });

  it('an import is refused row by row, a new row and a change', async () => {
    const draft = await office.draftPurchaseBill({ lines: [{ price: 5 }] });
    const rows = (by: Role, object: string, body: Record<string, unknown>) => ask(by, 'POST', `${object}/import`, { format: 'json', ...body });
    for (const [object, body] of [
      [BILL, { rows: [{ supplier: office.idOf('MILL') }] }], [`${BILL}_line`, { rows: [freight(draft), freight(draft, 7)] }],
      [`${BILL}_line`, { writeMode: 'update', matchFields: ['id'], rows: [{ id: draft.lines[0], price: 8 }] }],
    ] as const) {
      const refused = await rows(without, object, body);
      expect(refused.data).toMatchObject({ ok: 0, errors: body.rows.length });
      for (const { error } of refused.data.results) expect(error).toContain('See and enter costs');
      expect((await rows(both, object, body)).data).toMatchObject({ ok: body.rows.length, errors: 0 });
    }
  });

  it('reading, posting and deleting ask for the right on the document alone, and a restore for nothing', async () => {
    const [draft, other] = [await office.draftPurchaseBill({ lines: [{ price: 5 }] }), await bills.withPaper(await office.draftPurchaseBill({ lines: [{ price: 5 }] }))];
    expect(await ask(without, 'GET', `${BILL}/${draft.id}`)).toMatchObject({ ok: true });
    expect(await bills.postBill(other, without)).toMatchObject({ ok: true });
    expect(await ask(without, 'DELETE', `${BILL}/${draft.id}`)).toMatchObject({ ok: true });
    // The owner of the installation restores, and holds none of the sets of HotERP: a bill they enter is refused.
    const owner = await office.stack.signIn();
    expect((await office.stack.apiAs(owner, 'POST', `/data/${BILL}`, { supplier: office.idOf('MILL') })).status).toBe(403);
    const [entry] = await office.rows('sys_recycle_bin', { object_name: BILL, record_id: draft.id });
    expect((await office.stack.apiAs(owner, 'POST', `/data/${BILL}/recycle-bin/${entry.id}/restore`, {})).status).toBe(200);
    expect(await office.rows(`${BILL}_line`, { purchase_bill: draft.id })).toHaveLength(1);
  });

  it('Bill and Credit work for whoever may enter a bill, and make nothing for anybody else', async () => {
    const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 4, price: 730 }] });
    const receipt = await bills.came(order.lines[0], 4);
    const presses: Record<string, (by: Role) => ReturnType<typeof bills.bill>> = {
      'an order': (by) => bills.bill(order, by), 'orders': (by) => bills.bill([order], by), 'lines of orders': (by) => bills.bill([order.lines[0]], by), 'a receipt': (by) => bills.billReceipts([receipt], by),
    };
    for (const [on, press] of Object.entries(presses)) {
      // The platform does not offer a button on an order to whoever may not read a field that it names. *Bill* on a line of one names none.
      const refused = await press(without);
      expect(refused, on).toMatchObject(['an order', 'orders'].includes(on) ? { ok: false, status: 404 } : REFUSED);
      expect(await office.rows(BILL), on).toEqual([]);
      const [draft] = await bills.made(press(both));
      expect(Number((await office.rows(BILL, { id: draft.id }))[0].total), on).toBe(2920);
      expect(await ask(both, 'DELETE', `${BILL}/${draft.id}`)).toMatchObject({ ok: true });
    }
    expect(await bills.settle(order.lines, undefined, manager)).toMatchObject({ ok: false, status: 403 });
    expect(await office.rows(BILL)).toEqual([]);

    // Goods that came without an order, on the movement and on its line.
    const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 90 }], { reason: 'purchase', supplier: office.idOf('MILL') });
    const [line] = await office.rows('erp_stock_movement_line', { stock_movement: movement.id });
    expect(await bills.billGoods(movement, without)).toMatchObject(REFUSED);
    expect(await office.pressTicked('erp_stock_movement_line', 'erp_credit_bought_lines', [line.id as string], without)).toMatchObject(REFUSED);
    expect(await office.rows(BILL)).toEqual([]);

    const bill = await bills.billed(order);
    const credit = (by: Role) => office.press(BILL, 'erp_credit_purchase_bill', bill.id, by, { price_only: true });
    expect(await credit(without)).toMatchObject(REFUSED);
    expect(await office.rows(BILL)).toHaveLength(1);
    expect(await credit(both)).toMatchObject({ ok: true });
    const onOrder = (by: Role) => office.press('erp_purchase_order', 'erp_credit_purchase_orders', order.id, by);
    expect(await onOrder(without)).toMatchObject({ ok: false, status: 404 });
    // Everything it billed is here, and that is what the button says to whoever may press it.
    expect(await onOrder(both)).toMatchObject({ ok: false, status: 409, code: 'NOTHING_TO_CREDIT' });
  });

  it('Correct makes a draft for whoever may enter a bill, and reverses nothing for anybody else', async () => {
    const bill = await bills.billed(await bills.bought({ lines: [{ item: 'DESK', quantity: 4, price: 730 }] }).then(async (order) => (await bills.came(order.lines[0], 4), order)));
    const correct = (by: Role) => office.press(BILL, 'erp_correct_purchase_bill', bill.id, by);
    expect(await correct(manager)).toMatchObject({ ...REFUSED, code: 'BILL_NEEDS_COSTS' });
    expect((await office.rows(BILL)).map(({ status }) => status)).toEqual(['posted']);
    expect(await correct('accountsManager')).toMatchObject({ ok: true });
    expect((await office.rows(BILL)).map(({ status }) => status).sort()).toEqual(['draft', 'reversal', 'reversed']);
  });

  it('Post of a bill above its order names the price of the order only to whoever sees costs', async () => {
    const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 730 }] });
    await bills.came(order.lines[0], 1);
    const [draft] = await bills.made(bills.bill(order));
    const [line] = await office.rows(`${BILL}_line`, { purchase_bill: draft.id });
    expect(await bills.editBillLine(line.id as string, { price: 800 })).toMatchObject({ ok: true });
    await bills.withPaper(draft);
    const refused = { ok: false, status: 409, code: 'DIFFERENCE_NOT_ACCEPTED' };
    expect(await bills.postBill(draft, both)).toMatchObject({ ...refused, message: expect.stringContaining('Line 1: 800 for DESK is more than the 730 it was ordered at.') });
    for (const by of [without, manager]) {
      const unseen = await bills.postBill(draft, by);
      expect(unseen).toMatchObject({ ...refused, message: expect.stringContaining('Line 1: 800 for DESK is more than it was ordered at.') });
      expect(JSON.stringify(unseen)).not.toContain('730');
    }
    // What was accepted holds for whoever posts.
    expect(await bills.accept(draft)).toMatchObject({ ok: true });
    const read = async (by: Role) => (await ask(by, 'GET', `${BILL}/${draft.id}`)).data.record;
    expect(await read(both)).toHaveProperty('accepted_differences', { 'price 1': '70000000000' });
    expect(await read(without)).not.toHaveProperty('accepted_differences');
    expect(await read(without)).toHaveProperty('difference_accepted_by');
    expect(await bills.postBill(draft, without)).toMatchObject({ ok: true });
  });

  it('Post of a bill with two lines above their order names neither price of the order to who does not see costs, in both languages', async () => {
    const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 731.25 }, { item: 'LEG', quantity: 4, price: 17.5 }] });
    await bills.came(order.lines[0], 1);
    await bills.came(order.lines[1], 4);
    const [draft] = await bills.made(bills.bill(order));
    const [desk, leg] = (await office.rows(`${BILL}_line`, { purchase_bill: draft.id })).sort((a, b) => a.line_number - b.line_number);
    expect(await bills.editBillLine(desk.id as string, { price: 800 })).toMatchObject({ ok: true });
    expect(await bills.editBillLine(leg.id as string, { price: 19 })).toMatchObject({ ok: true });
    await bills.withPaper(draft);
    const refusal = async (by: Role, language: string) => {
      const answer = await office.stack.raw(`/api/v1/actions/${BILL}/erp_post_purchase_bill/${draft.id}`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${office.tokens[by]}`, 'accept-language': language }, body: JSON.stringify({ params: {} }),
      });
      expect(answer.status).toBe(409);
      return answer.text();
    };
    for (const [language, seen, unseen] of [
      ['en', ['800 for DESK is more than the 731.25 it was ordered at.', '19 for LEG is more than the 17.5 it was ordered at.'], ['800 for DESK is more than it was ordered at.', '19 for LEG is more than it was ordered at.']],
      ['zh-Hans', ['DESK 的价格 800 高于订购时的 731.25。', 'LEG 的价格 19 高于订购时的 17.5。'], ['DESK 的价格 800 高于订购时的价格。', 'LEG 的价格 19 高于订购时的价格。']],
    ] as const) {
      const [toHolder, toOther] = [await refusal(both, language), await refusal(without, language)];
      for (const words of seen) expect(toHolder).toContain(words);
      for (const words of unseen) expect(toOther).toContain(words);
      for (const hidden of ['731.25', '17.5']) expect(toOther).not.toContain(hidden);
    }
  });

  it('every set of HotERP that enters them holds it, and so does whoever accepts a difference', () => {
    const holders = config.permissions!.filter(({ objects, systemPermissions }) => {
      const { allowCreate, allowEdit } = (objects as Record<string, { allowCreate?: boolean; allowEdit?: boolean }>)[BILL] ?? {};
      return allowCreate || allowEdit || systemPermissions?.includes('erp_accept_differences');
    });
    expect(holders.map(({ name }) => name)).toEqual(expect.arrayContaining(['erp_accounts', 'erp_accounts_manager', 'erp_purchasing']));
    for (const { name, systemPermissions } of holders) expect(systemPermissions, name).toContain('erp_see_costs');
  });
});
