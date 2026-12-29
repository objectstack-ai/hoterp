import type { ActionContext } from '@objectstack/spec/ui';
import { pressedBy } from '../pressed.js';

/** *Add Cost* on a posted conversion: a draft of an added cost that names it. Whoever pressed enters the amount or the line of a bill there. Post writes the lines (rule 368 of docs/stages/07/design.md). */
export const addCostToConversion = async (_input: unknown, ctx: ActionContext<'erp_conversion', unknown>) => {
  pressedBy(ctx, 'erp_enter_money');
  const conversion = await ctx.api.object('erp_conversion').findOne({ where: { id: ctx.recordId! }, fields: ['id', 'status', 'conversion_number'] });
  if (!conversion) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (conversion.status !== 'posted') throw { code: 'CONVERSION_NOT_IN_FORCE', params: { document: conversion.conversion_number! } };
  const entry = await ctx.api.object('erp_cost_entry').insert({ kind: 'added_cost', conversion: conversion.id, spread: null });
  return { id: entry.id, entry_number: entry.entry_number };
};
