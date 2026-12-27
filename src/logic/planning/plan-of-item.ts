import type { ActionContext } from '@objectstack/spec/ui';
import type { PlanRow } from '../../planning/calculate.js';
import { dayOf, dayText, later } from '../days.js';
import { pressedBy } from '../pressed.js';
import { fromWhole, rounded, whole } from '../quantities.js';
import { allOf, byId, compare } from '../records.js';
import { holes, filled } from '../texts.js';
import { lookAgain } from './look-again.js';

const MOST_ROWS = 500;

/**
 * The button *Plan* of an item (*Screens* of docs/stages/05/design.md): "a table by date: stock, needs, supplies and suggestions with their document and the balance after each. It is worked out when
 * pressed." It writes and holds nothing.
 *
 * Needs, supplies and days are those of rules 254 and 255 as things are now, and the suggestions are the open ones, on the day on which they would be there if somebody accepted them now
 * (rule 263). So the last balance of a place is the cover that *Order* and *Make* compare with the one of the plan (rule 264).
 */
export const planOfItem = async (_input: unknown, ctx: ActionContext<'erp_item', unknown>) => {
  pressedBy(ctx, 'erp_see_plan');
  const item = await ctx.api.object('erp_item').findOne({ where: { id: ctx.recordId! } });
  if (!item) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (item.planned_by !== 'need') throw { code: 'ITEM_PLANNED_BY_LEVEL', params: { item: item.code } };
  const today = dayOf(ctx, new Date());
  const now = await lookAgain(ctx, [item.id], today);
  if (!now) throw { code: 'ITEM_PLANNED_BY_LEVEL', reason: 'no_main_warehouse' };
  const { input, plan } = now;

  const text = {
    stock: await ctx.text('in_stock'), minimum: await ctx.text('minimum'), suggested: await ctx.text('suggested'),
    draft: await ctx.text('draft', holes('document')), for_suggested: await ctx.text('for_suggested', holes('item')),
  };
  const idMap = <Row extends { id: string }>(rows: Row[]) => new Map(rows.map((row) => [row.id, row]));
  const line = ({ order_number, request_number, line_number }: { order_number?: string; request_number?: string; line_number: number }) => `${order_number ?? request_number} · ${line_number}`;
  const orDraft = (document: string, isDraft: boolean) => (isDraft ? filled(text.draft, { document }) : document);
  const [sales, purchases, requests, workOrders, materials] = [
    idMap(input.sales_order_lines), idMap(input.purchase_order_lines), idMap(input.purchase_request_lines), idMap(input.work_orders), idMap(input.work_order_materials),
  ];
  const makers = idMap(input.items);
  const nameOf: Record<PlanRow['kind'], (id: string) => string> = {
    stock: () => text.stock,
    minimum: () => text.minimum,
    purchase_order_line: (id) => orDraft(line(purchases.get(id)!), !purchases.get(id)!.confirmed),
    purchase_request_line: (id) => orDraft(line(requests.get(id)!), !requests.get(id)!.submitted),
    work_order: (id) => orDraft(workOrders.get(id)!.order_number, !workOrders.get(id)!.released),
    sales_order_line: (id) => line(sales.get(id)!),
    work_order_material: (id) => {
      const order = workOrders.get(materials.get(id)!.work_order)!;
      return orDraft(order.order_number, !order.released);
    },
    suggestion: (id) => filled(text.for_suggested, { item: makers.get(id)!.code }),
  };

  const open = await allOf(ctx, 'erp_suggestion', { item: item.id, status: 'open' }, ['warehouse', 'quantity', 'start_on']);
  const suggestions = open.map(({ warehouse, quantity, start_on }) => {
    const start = dayText(start_on);
    return { place: warehouse!, name: () => text.suggested, quantity: whole(quantity), day: later(start < today ? today : start, Number(item.days_to_get_it ?? 0)), below: 0 };
  });
  const places = await byId(ctx, 'erp_warehouse', [...plan.items.map(({ place }) => place), ...suggestions.map(({ place }) => place)], ['code']);
  // Of a screw that goes into thousands of products only the rows that are shown get their words.
  let count = 0;
  const rows: { day: string; document: string; comes: number | null; needed: number | null; balance: number; warehouse: string }[] = [];
  for (const place of [...places.keys()].sort((a, b) => Number(b === input.settings.main_warehouse) - Number(a === input.settings.main_warehouse) || compare(places.get(a)!.code!, places.get(b)!.code!))) {
    const known = plan.items.find((one) => one.place === place)?.rows ?? [{ kind: 'stock', id: null, quantity: 0, day: today } as PlanRow];
    const named = known.filter(({ kind, quantity, below }) => quantity !== 0 || below || kind === 'stock').map(({ kind, id, quantity, below, day }) => ({ name: () => nameOf[kind](id!), quantity, below, day }));
    const isNeed = ({ quantity }: { quantity: number }) => quantity < 0;
    // On one day what comes stands before what is needed.
    const byDay = [...named.filter((row) => !isNeed(row)), ...suggestions.filter((one) => one.place === place), ...named.filter(isNeed)].sort((a, b) => compare(a.day, b.day));
    // Rule 255: what is shown is rounded, and the balance counts with all decimals.
    let [balance, parts] = [0, 0];
    for (const { day, name, quantity, below = 0 } of byDay) {
      balance += quantity;
      parts += below;
      if (++count > MOST_ROWS) continue;
      rows.push({ day, document: name(), comes: quantity < 0 ? null : fromWhole(rounded(quantity, below)), needed: quantity < 0 ? fromWhole(-quantity) : null, balance: fromWhole(rounded(balance + Math.floor(parts / 1e5), parts % 1e5)), warehouse: places.get(place)!.code! });
    }
  }
  return { rows, more: count > MOST_ROWS ? String(count - MOST_ROWS) : undefined };
};
