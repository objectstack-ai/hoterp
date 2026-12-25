import { expect } from 'vitest';
import type { Model } from '../oracle/model';
import type { Stage } from '../movements/storyteller';
import { orderOf, requests, workOrders } from '../orders/storyteller';
import type { World } from '../oracle/story';
import { expectSamePlan } from './written-plan';

type Row = Record<string, any>;
const beneath = { context: { isSystem: true, skipTriggers: true } };

/**
 * For the random stories of the stages before: at any moment of one, the app calculates its plan out of the documents that people have entered, confirmed, received and reported by then, and the
 * second calculation out of its own books of the same story. ⛔ Set `OS_AUTOMATION_SCHEDULED_WORK_ENABLED` before the app starts, or no job runs.
 *
 * Every item in stock is planned by need for the moment of the plan only, because the buttons of a story treat it otherwise.
 */
export const planBoth = async ({ room }: Pick<Stage, 'room'>, model: Model, places: World) => {
  const { stack, rows, idOf, codeOf } = room;
  const engine = stack.kernel.getService<any>('objectql');
  const makes = new Set((places.workshop?.bills ?? []).map(({ item }) => item));
  const items = places.items.filter(({ kind = 'stock' }) => kind === 'stock').map(({ code }, i) => ({
    code, by: makes.has(code) ? 'making' as const : 'buying' as const, days: i % 5, ...(i % 3 === 1 ? { multiples: 10 } : {}), ...(i % 4 === 2 ? { smallest: 25 } : {}), ...(i % 5 === 3 ? { together: 7 } : {}),
  }));
  for (const { code, by, days, multiples = null, smallest = null, together = 0 } of items) {
    await engine.update('erp_item', { id: idOf(code), planned_by: 'need', get_it_by: by, days_to_get_it: days, in_multiples_of: multiples, smallest_order: smallest, days_together: together }, beneath);
    expect(model.planning.saveItem({ item: code, by, days, ...(multiples ? { multiples } : {}), ...(smallest ? { smallest } : {}), together })).toEqual({ ok: true });
  }
  let [settings] = await rows('erp_settings');
  if (!settings) [settings] = (await stack.seed('erp_settings', [{ key: 'settings' }])) as Row[];
  await engine.update('erp_settings', { id: settings.id, main_warehouse: idOf(places.warehouses[0]), too_early_days: 7, less_needed_percent: 5 }, beneath);
  model.planning.saveSettings({ main: places.warehouses[0], tooEarly: 7, lessNeeded: 5 });

  expect(await room.call('purchasing', 'POST', '/actions/erp_suggestion/erp_calculate_plan', { params: {} })).toMatchObject({ ok: true });
  await stack.kernel.getService<any>('job').trigger('erp_work_planning_run');
  const run = (await rows('erp_planning_run')).sort((a, b) => (a.run_number < b.run_number ? -1 : 1)).at(-1)!;
  expect(run, run.why_it_failed).toMatchObject({ status: 'done' });

  const orders = new Map<string, string>();
  const lines = new Map<string, string>();
  const nameLines = async (object: string, field: string, heads: Map<string, string>) => {
    for (const { id, line_number, [field]: head } of await rows(object)) if (heads.has(head)) lines.set(id, `${heads.get(head)}/${line_number}`);
  };
  const [sold, bought] = [new Map<string, string>(), new Map<string, string>()];
  for (const name of model.orders()) {
    const { id, side } = orderOf(name);
    (side === 'sales' ? sold : bought).set(id, name);
  }
  const numbered = async (object: string, field: string, heads: Map<string, string>) => {
    for (const row of await rows(object)) if (heads.has(row.id)) for (const key of [row.id, row[field]]) orders.set(key, heads.get(row.id)!);
  };
  await numbered('erp_sales_order', 'order_number', sold);
  await numbered('erp_work_order', 'order_number', new Map([...workOrders].map(([name, id]) => [id, name])));
  await nameLines('erp_sales_order_line', 'sales_order', sold);
  await nameLines('erp_purchase_order_line', 'purchase_order', bought);
  await nameLines('erp_purchase_request_line', 'purchase_request', new Map([...requests].map(([name, id]) => [id, name])));
  const books = model.planning.read();
  await expectSamePlan({ rows, codeOf }, books, { line: (id) => lines.get(id) ?? id, order: (id) => orders.get(id) ?? id });

  for (const { code } of items) {
    await engine.update('erp_item', { id: idOf(code), planned_by: 'level' }, beneath);
    model.planning.saveItem({ item: code, planned: 'by level' });
  }
  return { items: books.items.length, sales: books.sales.length, purchases: books.purchases.length, requests: books.requests.length, workOrders: books.workOrders.length, stock: books.stock.length };
};
