import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { rowsBy } from '../costs/reading.js';
import { pressedBy } from '../pressed.js';
import { baseQuantity, fromWhole, whole } from '../quantities.js';
import { allOf, byId, inChunks } from '../records.js';
import { NO_PLACE } from '../shelves/shelves.js';

/**
 * The button *Copy* of a conversion: a new draft dated today, with the same items, quantities and shares, for a recipe that is used often. It has no batches, no shelves, no *new batch* and no *expires on*, and refuses nothing
 * that posting would refuse.
 */
export const copyConversion = async (_input: unknown, ctx: ActionContext<'erp_conversion', unknown>) => {
  pressedBy(ctx, 'erp_enter_stock');
  return ctx.api.transaction(async () => {
    const original = await ctx.api.object('erp_conversion').findOne({ where: { id: ctx.recordId! } });
    if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
    const lines = (await allOf(ctx, 'erp_conversion_line', { conversion: original.id })).sort((a, b) => a.line_number! - b.line_number!);
    const items = await byId(ctx, 'erp_item', lines.map(({ item }) => item));
    const units = new Map((await rowsBy(ctx, 'erp_item_unit', 'item', items.keys(), ['item', 'unit', 'base_units_per_unit'])).map((unit) => [`${unit.item} ${unit.unit}`, unit]));
    const { warehouse, share_by, compare_in, note } = original;
    const copy = await ctx.api.object('erp_conversion').insert({ warehouse, share_by, compare_in, note, last_line_number: lines.length });
    const copied = lines.map((line, i): AppRecordWrite<'erp_conversion_line'> => {
      const { side, item, quantity, unit, share } = line;
      const { base_units_per_unit = null, base_quantity = null } = baseQuantity(line, items.get(item!)!, units.get(`${item} ${unit}`));
      return { conversion: copy.id, line_number: i + 1, side, item, quantity, unit, share, base_units_per_unit, base_quantity };
    });
    for (const some of inChunks(copied, 100)) await ctx.api.object('erp_conversion_line').insert(some);
    return { id: copy.id, conversion_number: copy.conversion_number };
  }, { require: true });
};

/**
 * *Convert* on a row of *On hand*: a draft with that item, batch, warehouse and shelf on the side that goes out, and with everything that may be used there (rule 204 of docs/stages/06-quality/design.md). Whoever converts
 * less types it over.
 */
export const convertStock = async (_input: unknown, ctx: ActionContext<'erp_stock_balance', unknown>) => {
  pressedBy(ctx, 'erp_enter_stock');
  const row = (await ctx.api.object('erp_stock_balance').findOne({ where: { id: ctx.recordId! } })) as AppRecord<'erp_stock_balance'> | null;
  if (!row) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { item, warehouse, batch, shelf, on_hand, waiting, held } = row;
  const usable = whole(on_hand) - whole(waiting || 0) - whole(held || 0);
  const { code, base_unit } = (await ctx.api.object('erp_item').findOne({ where: { id: item! }, fields: ['id', 'code', 'base_unit'] }))!;
  const shelf_place = shelf ? (await ctx.api.object('erp_shelf').findOne({ where: { id: shelf }, fields: ['id', 'place'] }))!.place : NO_PLACE;
  if (usable <= 0) throw { code: 'NOTHING_TO_CONVERT', params: { item: code } };
  return ctx.api.transaction(async () => {
    const conversion = await ctx.api.object('erp_conversion').insert({ warehouse, last_line_number: 1 });
    const quantity = fromWhole(usable);
    await ctx.api.object('erp_conversion_line').insert({ conversion: conversion.id, line_number: 1, side: 'out', item, batch, shelf, shelf_place, quantity, unit: base_unit, base_units_per_unit: 1, base_quantity: quantity });
    return { id: conversion.id, conversion_number: conversion.conversion_number };
  }, { require: true });
};
