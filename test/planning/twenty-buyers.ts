import { expect } from 'vitest';
import type { Answer, User } from '../kit/app';
import { runOrderroom } from '../orders/orderroom';

export const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
export const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
export const ITEMS = Array.from({ length: 50 }, (_, i) => `N${String(i).padStart(2, '0')}`);
/** So many others have a minimum only, so that a run has something to read and to write. */
const OTHERS = 600;

/**
 * Twenty people of Purchasing in front of 50 suggestions, in the built app on PostgreSQL, for rules 263 to 265 of docs/stages/05/design.md. Whatever they and others do, what is ordered and what
 * is still suggested are together what is needed.
 */
export const twentyBuyers = async () => {
  /** What customers have ordered of each of the 50. */
  let needed = 0;
  const room = await runOrderroom('test/planning/every-second.config.ts');
  const buyers = await room.app.users(20, 'erp_purchasing');
  const [{ id }] = await room.rows('erp_settings');
  expect(await room.call('masterData', 'PATCH', `/data/erp_settings/${id}`, { main_warehouse: room.idOf('MAIN') })).toMatchObject({ ok: true });
  const item = { base_unit: 'H87', decimals: 0 };
  room.know('STEER', (await room.create('masterData', 'erp_item', { ...item, code: 'STEER', name: 'How the calculation goes' })).id);
  for (const code of ITEMS)
    room.know(code, (await room.create('masterData', 'erp_item', { ...item, code, name: code, planned_by: 'need', get_it_by: 'buying', days_to_get_it: 5, preferred_supplier: room.idOf('MILL') })).id);
  // Written past the app, like test/fixtures/volume.ts.
  const by = 'insert into %s (id, organization_id, created_by, updated_by, ';
  const from = `from generate_series(1, ${OTHERS}) i, (select id as main, organization_id, keeper from erp_warehouse where code = 'MAIN') w`;
  await room.app.database.query(`${by.replace('%s', 'erp_item')} code, name, base_unit, decimals, batch_tracked, active, planned_by, get_it_by, days_to_get_it, days_together)
    select 'other-' || i, organization_id, keeper, keeper, 'O' || i, 'Other ' || i, 'H87', 0, false, true, 'need', 'buying', 5, 0 ${from}`);
  await room.app.database.query(`${by.replace('%s', 'erp_reorder_level')} item, item_code, warehouse, unit, minimum, target)
    select 'other-l' || i, organization_id, keeper, keeper, 'other-' || i, 'O' || i, main, 'H87', 10, 10 ${from}`);

  const run = async () => {
    expect(await buyers[0].action('erp_suggestion', 'erp_calculate_plan', {})).toMatchObject({ ok: true });
    for (const until = Date.now() + 60_000; Date.now() < until; await later(30)) {
      const [last] = await room.app.database.query<Record<string, any>>('select * from erp_planning_run order by run_number desc limit 1');
      if (last.slot) continue;
      expect(last, last.why_it_failed).toMatchObject({ status: 'done' });
      return;
    }
    throw new Error('The run does not end');
  };
  /** Days pass between two runs, so that the days of all that is there for a minimum are written again. */
  const daysLater = async (days: number) =>
    expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('STEER')}`, { description: JSON.stringify({ later: days }) })).toMatchObject({ ok: true });
  let order = '';
  /** A customer needs so many more of each, and a run suggests them. Answers the ids of the suggestions by item. */
  const suggested = async (quantity: number) => {
    if (order) {
      // Written past the app: to enter and confirm 50 lines takes longer than what is tried here.
      const more = `quantity = quantity + ${quantity}, base_quantity = base_quantity + ${quantity}, ordered_quantity = ordered_quantity + ${quantity}, open_quantity = open_quantity + ${quantity}`;
      await room.app.database.query(`update erp_sales_order_line set ${more}, amount = price * (quantity + ${quantity}) where sales_order = '${order}'`);
    } else {
      const { id } = await room.draftOrder('sales', { with: 'NORTH', lines: ITEMS.map((item) => ({ item, quantity, promised_on: inDays(60) })) });
      expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales')).toMatchObject({ ok: true });
      order = id;
    }
    needed += quantity;
    await run();
    const rows = await room.app.database.query<{ code: string; id: string; quantity: number }>(
      `select item_code as code, id, quantity::float as quantity from erp_suggestion where status = 'open' and item_code like 'N%' order by 1`,
    );
    expect(rows.map(({ code, quantity }) => [code, quantity])).toEqual(ITEMS.map((code) => [code, quantity]));
    return rows.map(({ id }) => id);
  };
  const byItem = async (what: string) => Object.fromEntries((await room.app.database.query<{ code: string; quantity: number }>(what)).map(({ code, quantity }) => [code, quantity]));
  const ordered = () => byItem(`select i.code, sum(l.quantity)::float as quantity from erp_purchase_order_line l join erp_item i on i.id = l.item group by 1`);
  const everything = () => byItem(`select code, sum(quantity)::float as quantity from (
    select i.code, l.quantity from erp_purchase_order_line l join erp_item i on i.id = l.item
    union all select item_code, quantity from erp_suggestion where status = 'open' and item_code like 'N%') all_of_it group by 1`);
  const asNeeded = () => Object.fromEntries(ITEMS.map((item) => [item, needed]));
  const press = (by: User, ids: string[]) => room.pressTicked('erp_suggestion', 'erp_order_suggestions', ids, by);
  const linesOf = (answers: Answer[]) => answers.filter(({ ok }) => ok).flatMap(({ data }) => (data.result ?? data).made as { lines: string }[]).map(({ lines }) => Number(lines));
  return { room, buyers, run, daysLater, suggested, ordered, everything, asNeeded, order: press, linesOf };
};
