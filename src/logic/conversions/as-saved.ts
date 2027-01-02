import type { HookContext } from '@objectstack/spec/data';
import type { Saves } from '../context.js';
import { CONVERSION, draftOnly, lineOfDraft } from '../drafts.js';
import { baseQuantity } from '../quantities.js';
import { shelfSavedOnLine, warehouseOfLinesSaved } from '../shelves/shelf-on-line.js';
import { scannedOn } from '../stock/scanned.js';
import { refuseUnitEntered } from '../units-entered.js';

/** A conversion changes only while it is a draft: rule 8 of docs/stages/01/design.md. */
export const conversionSaved = async (ctx: HookContext<'erp_conversion', 'beforeUpdate' | 'beforeDelete'>) => {
  const { before } = await draftOnly(ctx, CONVERSION);
  await warehouseOfLinesSaved(ctx, before, 'erp_conversion_line', 'conversion');
};

/** What only a line for goods that come in has. The hook empties it on any other, because the form no longer shows it there. */
const COMES_IN = ['new_batch', 'expires_on', 'share'] as const;

/**
 * The same for its lines, which are numbered and filled in as those of a stock movement: a barcode is looked up, a line without a unit is in the base unit of its item, a unit that the item does not have and a
 * service are refused, and the quantity in base units is worked out as the line is saved.
 */
export const conversionLineSaved = async (ctx: HookContext<'erp_conversion_line', Saves>) => {
  const taken = await lineOfDraft(ctx, CONVERSION);
  if (!taken || ctx.event === 'beforeDelete') return;
  const { line, before } = taken;
  const params = { line: String(line.line_number) };
  const scanned = await scannedOn(ctx, line, before);
  if (scanned === 'no such item') return; // the platform refuses it
  if (!line.item) throw { code: 'ITEM_MISSING', params };
  const item = scanned ?? (await ctx.api.object('erp_item').findOne({ where: { id: line.item } }));
  if (!item) return;
  if (item.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params: { ...params, item: item.code } };
  if (!line.unit) line.unit = ctx.input.unit = item.base_unit;
  const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: line.item, unit: line.unit } });
  if (!unit) await refuseUnitEntered(ctx, line, item);
  if (line.side === 'out') for (const field of COMES_IN) if (line[field] != null) ctx.input[field] = null;
  const turned = Boolean(ctx.previous) && line.side !== ctx.previous!.side;
  if (!ctx.previous || turned || 'shelf' in ctx.input) {
    const conversion = await ctx.api.object('erp_conversion').findOne({ where: { id: line.conversion }, fields: ['id', 'warehouse'] });
    // A line that turns round keeps its shelf, and goods come only onto an active one.
    if (conversion) await shelfSavedOnLine(ctx, line, { warehouse: conversion.warehouse, comesIn: 'by side' }, { joins: !ctx.previous || turned });
  }
  const { refusal, ...base } = baseQuantity(line, item, unit);
  Object.assign(ctx.input, refusal ? { base_units_per_unit: null, base_quantity: null } : base);
};
