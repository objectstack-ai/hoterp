import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../objectstack.config';
import { KIND } from '../../src/logic/checks/kind';
import { KINDS, type KindName } from '../../src/objects/kept-numbers';
import { openCosting, type Costingroom } from '../costs/costing-room';

/** Rules 401 to 405 of docs/stages/07/design.md, on everything that Maple Lane Furniture has: nothing differs, and whatever is spoiled underneath is found. */
describe('The check of what is kept', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let room: Costingroom;
  beforeAll(async () => {
    room = await openCosting({ data: [staff, ...config.data!] });
    for (const { id, code } of await room.rows('erp_item')) room.know(code, id);
  });
  afterAll(() => room?.close());

  /** Asks as somebody who pressed *Check Now*, works the check, and answers it. */
  const checked = async (by: 'manager' | 'accountsManager' = 'manager') => {
    const { ok, data, message } = await room.call(by, 'POST', '/actions/erp_check/erp_check_now', { params: {} });
    expect(ok, message).toBe(true);
    expect(await room.run('erp_work_on_checks')).toBeUndefined();
    return (await room.rows('erp_check', { check_number: data.check }))[0];
  };
  const open = async () => (await room.rows('erp_difference', { status: 'open' })).map(({ kind, record_name, kept, worked_out }) => [kind, record_name, kept, worked_out]);

  it('finds nothing where nothing is wrong', async () => {
    const check = await checked();
    expect(check).toMatchObject({ status: 'done', found: 0, tries: 1, slot: null });
    expect(check.looked).toBeGreaterThan(1000);
    expect(await open()).toEqual([]);
  });

  const OBJECTS: Record<KindName, string> = {
    on_hand: 'erp_stock_balance', waiting: 'erp_stock_balance', held: 'erp_stock_balance', delivered: 'erp_sales_order_line', returned: 'erp_purchase_order_line', to_replace: 'erp_sales_order_line', taken: 'erp_blanket_sales_order_line', billed: 'erp_purchase_order_line',
    open_amount: 'erp_receivable', paid: 'erp_payable', credited: 'erp_receivable', written_off: 'erp_payable', cost_quantity: 'erp_item_cost', cost_value: 'erp_item_cost', document_line: 'erp_stock_movement_line',
  };
  /** Changes one record of each kind of number underneath, by one, and answers what it was. */
  const spoil = async (which = KINDS.map(({ value }) => value as KindName)) => {
    const spoiled: { kind: KindName; object: string; id: string; field: string; was: unknown }[] = [];
    for (const kind of which) {
      const object = OBJECTS[kind];
      const field = KIND[kind].field ?? 'base_quantity';
      const rows = (await room.rows(object)).filter((row) => row[field] != null && !spoiled.some(({ id }) => id === row.id));
      const row = rows[0];
      // An open item refuses that more is taken than is open, and a balance less than waits or is held.
      const change = (by: number) => room.write(object, { id: row.id, [field]: Number(row[field]) + by });
      await change(1).catch(() => change(-1));
      spoiled.push({ kind, object, id: row.id, field, was: row[field] });
    }
    return spoiled;
  };
  it('finds every number that is not what its source gives, once, and says when it is right again', async () => {
    const spoiled = await spoil();
    const found = await checked();
    const seen = await room.rows('erp_difference');
    expect(seen.map(({ kind, record, status }) => `${kind} ${record} ${status}`).sort()).toEqual(spoiled.map(({ kind, id }) => `${kind} ${id} open`).sort());
    expect(found).toMatchObject({ status: 'done', found: KINDS.length });

    // The same ones again are no news.
    await checked();
    expect(await room.rows('erp_difference')).toHaveLength(KINDS.length);

    for (const { object, id, field, was } of spoiled) await room.write(object, { id, [field]: was });
    expect(await checked()).toMatchObject({ found: 0 });
    expect(new Set((await room.rows('erp_difference')).map(({ status, open_key }) => `${status} ${open_key}`))).toEqual(new Set(['gone null']));
  });
  it('rebuilds what is ticked, and leaves to the costing job what it works out', async () => {
    const spoiled = (await spoil()).filter(({ kind }) => kind !== 'document_line');
    await checked();
    const listed = await room.rows('erp_difference', { status: 'open' });
    // The platform reads what is ticked as the caller, so a stock manager cannot even name one of money.
    const press = (by: 'manager' | 'accountsManager' | 'clerk' | 'accounts', whose: 'stock' | 'money', note?: string) =>
      room.call(by, 'POST', '/actions/erp_difference/erp_rebuild', { params: { _selectedIds: listed.filter((one) => one.whose === whose).map(({ id }) => id), ...(note && { note }) } });
    expect(await press('clerk', 'stock', 'Counted')).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
    expect(await press('accounts', 'money', 'Counted')).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
    expect(await press('manager', 'money', 'Counted')).toMatchObject({ ok: false, status: 404 });
    expect(await press('manager', 'stock')).toMatchObject({ ok: false });
    expect((await press('accountsManager', 'stock', 'Counted')).data).toMatchObject({ rebuilt: 0, not_rebuilt: listed.filter(({ whose }) => whose === 'stock').map(() => ({ why: expect.stringContaining('by a stock manager') })) });
    const about = { number: 'Line of a Document', why: expect.stringContaining('neither is a sum') };
    expect((await press('manager', 'stock', 'Counted the shelf')).data).toEqual({ rebuilt: 7, not_rebuilt: [{ where: expect.stringContaining('SM-'), ...about }] });
    expect((await press('accountsManager', 'money', 'Asked the customer for a statement')).data).toEqual({ rebuilt: 5, costs: 2 });
    for (const { kind, object, id, field, was } of spoiled.filter(({ object }) => object !== 'erp_item_cost')) expect([kind, Number((await room.rows(object, { id }))[0][field])]).toEqual([kind, Number(was)]);
    expect(await room.run()).toBeUndefined();
    expect(await room.run('erp_work_on_checks')).toBeUndefined();
    expect((await open()).map(([kind]) => kind)).toEqual(['document_line']);
    expect(await checked()).toMatchObject({ found: 1 });
  });
});
