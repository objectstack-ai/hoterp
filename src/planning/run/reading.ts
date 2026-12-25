/**
 * Rule 253 of docs/stages/05/design.md: `readInput(today, alive)` reads what the calculation takes in, in pages, and answers `{ input }`, or `{ refused }`: the key and the
 * params of the sentence that says why nothing can be planned. The shape is `PlanInput` in src/planning/calculate.ts. A row may carry more than the calculation asks for, and that comes along for
 * whoever writes the plan: the preferred supplier of an item, and the head of the document that a line belongs to (`WITH_ITS_HEAD` in writing.ts).
 *
 * ⛔ **Card 3 of stage 5 (#283) reads the needs, the supplies, the stock and the bills here.** Until then these lists are empty.
 */
export const READING = `
const MOST_ITEMS = 30_000;
const MOST_ROWS = 200_000;
/** Every row that fits, 1,000 at a time in the order of the ids. */
const readAll = async (object, where, fields, alive) => {
  const rows = [];
  for (let last = ''; ;) {
    const page = await ctx.api.object(object).find({ where: { ...where, id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], fields: ['id', ...fields], limit: 1000 });
    rows.push(...page);
    if (page.length < 1000) return rows;
    last = page[page.length - 1].id;
    await alive();
  }
};
const wholeOrNull = (quantity) => (quantity === null || quantity === undefined ? null : whole(quantity));
const readInput = async (today, alive) => {
  const settings = await ctx.api.object('erp_settings').findOne({ where: { key: 'settings' } });
  if (!settings?.main_warehouse) return { refused: ['no_main_warehouse'] };
  const warehouses = (await readAll('erp_warehouse', {}, ['code', 'active', 'planned', 'planned_with'], alive)).map((warehouse) => ({
    ...warehouse, active: warehouse.active !== false, planned: warehouse.planned ?? 'with_main', planned_with: warehouse.planned_with ?? null,
  }));
  const main = warehouses.find(({ id }) => id === settings.main_warehouse);
  if (!main.active) return { refused: ['main_warehouse_inactive', { warehouse: main.code }] };
  const count = await ctx.api.object('erp_item').count({ where: { planned_by: 'need' } });
  if (count > MOST_ITEMS) return { refused: ['too_many_items', { count: String(count), most: String(MOST_ITEMS) }] };
  const items = (await readAll('erp_item', { planned_by: 'need' }, [
    'code', 'active', 'base_unit', 'decimals', 'get_it_by', 'days_to_get_it', 'smallest_order', 'in_multiples_of', 'days_together', 'preferred_supplier',
  ], alive)).map((item) => ({
    ...item, active: item.active !== false, decimals: Number(item.decimals), days_to_get_it: Number(item.days_to_get_it ?? 0), days_together: Number(item.days_together ?? 0),
    smallest_order: wholeOrNull(item.smallest_order), in_multiples_of: wholeOrNull(item.in_multiples_of),
  }));
  const input = {
    today,
    settings: {
      main_warehouse: main.id,
      too_early_days: settings.too_early_days === null || settings.too_early_days === undefined ? null : Number(settings.too_early_days),
      less_needed_percent: Number(settings.less_needed_percent ?? 0),
    },
    warehouses, items, bills: [], bill_lines: [], minimums: [], stock: [], sales_order_lines: [], purchase_order_lines: [], purchase_request_lines: [], work_orders: [], work_order_materials: [],
  };
  const { bill_lines, sales_order_lines, purchase_order_lines, purchase_request_lines, work_orders, work_order_materials } = input;
  const rows = [bill_lines, sales_order_lines, purchase_order_lines, purchase_request_lines, work_orders, work_order_materials].reduce((sum, list) => sum + list.length, 0);
  if (rows > MOST_ROWS) return { refused: ['too_many_rows', { most: String(MOST_ROWS) }] };
  return { input };
};
`;
