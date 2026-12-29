import type { ActionContext } from '@objectstack/spec/ui';
import { counted, fromCoins, fromCounted, inCoins, sum } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { pressedBy } from '../pressed.js';
import { byId } from '../records.js';
import { valueTogether } from './average-days.js';
import { CONVERSION, ownOf } from './average.js';
import { readTogether } from './joined.js';
import { byConversion, conversionsOf, itemsOf } from './lines-of-conversions.js';
import { grouped, inWords, rowsBy, sortedBy } from './reading.js';
import { JOINING } from './ring-days.js';
import { inForce } from './value-rows.js';

/**
 * The window *What It Is Worth* of a conversion: *Screens* and *Who may do what* of part 7D of docs/stages/07/design.md. It is worked out from the value ledger when somebody asks, and nothing of it is stored. An
 * action has the system's rights, so it asks for the right itself.
 */
export const whatAConversionIsWorth = async (_input: unknown, ctx: ActionContext<'erp_conversion', unknown>) => {
  pressedBy(ctx, 'erp_see_stock_value');
  const conversion = await ctx.api.object('erp_conversion').findOne({ where: { id: ctx.recordId! } });
  if (!conversion) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (conversion.status === 'draft') throw { code: 'NOT_POSTED', params: { document: conversion.conversion_number! } };
  const rows = sortedBy(await rowsBy(ctx, 'erp_stock_ledger', 'source_record', [conversion.id], ['item', 'batch', 'unit', 'quantity', 'source_line_number', 'ledger_date'], { source_object: CONVERSION }), (row) => Number(row.source_line_number));
  const force = await inForce(ctx, conversion.organization_id);
  const [items, batches] = [await byId(ctx, 'erp_item', rows.map(({ item }) => item)), await byId(ctx, 'erp_batch', rows.map(({ batch }) => batch))];
  const values = grouped(await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', rows.map(({ id }) => id), ['stock_ledger', 'kind', 'amount']), (row) => row.stock_ledger);
  const coins = (ledger: string, added: boolean) => sum((values.get(ledger) ?? []).filter(({ kind }) => (kind === 'added') === added).map(({ amount }) => inCoins(amount, force!.currency)));

  // The two sides of a reversal are the other way round in the ledger, and its lines keep theirs.
  const reversal = conversion.status === 'reversal';
  const sign = (row: { quantity: unknown }) => (Number(row.quantity) < 0 ? -1n : 1n);
  const sideOf = (out: boolean) => rows.filter((row) => Number(row.quantity) < 0 === (out !== reversal)).map((row) => {
    const [worth, added] = [coins(row.id, false) * sign(row), coins(row.id, true) * sign(row)];
    const quantity = fromCounted(counted(row.quantity) * sign(row));
    return {
      worth, added, line: row.source_line_number, item: items.get(row.item)!.code, ...(row.batch && { batch: batches.get(row.batch)!.batch_number }), quantity,
      ...(values.has(row.id) && { value: inWords(worth, force!.currency), ...(added !== 0n && { extra: inWords(added, force!.currency) }), each: Math.round((fromCoins(worth + added, force!.currency) / quantity) * 1e5) / 1e5 }),
    };
  });
  const valued = rows.length > 0 && rows.every(({ id }) => values.has(id));
  const [out, came] = [sideOf(true), sideOf(false)];
  const [went_out, came_in] = [sum(out.map(({ worth }) => worth)), sum(came.map(({ worth }) => worth))];
  // Only then can it be of an empty ring, and only then is it worth looking.
  const unsure = valued && conversion.status === 'posted' && (went_out === 0n || came_in === 0n || out.some(({ worth }) => worth === 0n));
  const shown = (side: typeof out) => side.map(({ worth: _, added: __, ...line }) => line);
  return {
    ...(valued ? { went_out: inWords(went_out, force!.currency), came_in: inWords(came_in, force!.currency) } : { not_valued: '–' }),
    ...(unsure && (await isOfAnEmptyRing(ctx, conversion.id, dayText(rows[0].ledger_date), rows.map(({ item }) => item), force!)) && { not_known: '–' }),
    out: shown(out), in: shown(came),
  };
};

/** Whether the items of this conversion were converted into each other on its day until nothing was left of them: rule 365. As its day looks now, so without what was reversed since. */
const isOfAnEmptyRing = async (ctx: Ctx, id: string, day: string, items: string[], force: NonNullable<Awaited<ReturnType<typeof inForce>>>) => {
  const all = new Set(items);
  for (let fresh = [...all]; fresh.length;) {
    const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', fresh, ['source_record'], { source_object: CONVERSION, reverses: null, ledger_date: day });
    fresh = (await itemsOf(ctx, [...new Set(rows.map(({ source_record }) => source_record))])).filter((item) => !all.has(item));
    for (const item of fresh) all.add(item);
  }
  const { read, first } = await readTogether(ctx, [...all], day, force, day);
  const lines = byConversion([...read.values()].flatMap(({ ledger }) => [...ledger.values()]), day);
  for (const { reverses } of await rowsBy(ctx, CONVERSION, 'reverses', lines.keys(), ['reverses'])) lines.delete(reverses!);
  const conversions = await conversionsOf(ctx, lines);
  const own = new Set(lines.get(id)?.map((row) => row.id));
  let empty = false;
  valueTogether({ items: new Map([...read].map(([item, some]) => [item, ownOf(some)])), conversions, first, from: day, open: '' }, {
    ...JOINING,
    workOutRing: (unit, on, some) => {
      const changed = JOINING.workOutRing(unit, on, some);
      if (unit.ring.some((conv) => conv.lines.some((row) => own.has(row.id)))) empty = Boolean(unit.empty);
      return changed;
    },
  });
  return empty;
};
