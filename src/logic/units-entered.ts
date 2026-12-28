import type { Ctx, LineHook } from './context.js';
import { isByPerson } from './context.js';

/**
 * Whether a value has the form of an international code, two or three capital letters and digits, or is the code of a unit that the company added. The
 * platform refuses a code that has the form and does not exist, so `BOX` passes here. The screens and an import send codes. Somebody who writes through the
 * API may send a word such as "box", or a value that is no text.
 */
export const isUnitCode = async (ctx: Pick<Ctx, 'api'>, unit: unknown) =>
  typeof unit === 'string' && (/^[A-Z0-9]{2,3}$/.test(unit) || Boolean(await ctx.api.object('sys_unit').findOne({ where: { code: unit } })));

/**
 * Refuses a unit that someone enters on a line and the item does not have: the picker in the grid offers every unit there is, so the message
 * says which the item has. It passes their codes, and the sentence shows their names in the reader's language. Who sent a value that is no code is told
 * the codes as well. A unit that the item had and lost stays on the line; Confirm or posting refuses it. For the hooks of lines, and for those of prices
 * and supplier items, which have no number. They declare UNIT_NOT_OF_ITEM. `line` has its number, item and unit as they will be saved.
 */
export const refuseUnitEntered = async (
  ctx: LineHook, line: { unit?: string | null; item?: string | null; line_number?: number | null }, item: { id: string; code: string; base_unit: string },
) => {
  const { unit } = line;
  if (!isByPerson(ctx) || !ctx.input.unit || unit === item.base_unit || (unit === ctx.previous?.unit && line.item === ctx.previous?.item)) return;
  const others = (await ctx.api.object('erp_item_unit').find({ where: { item: item.id }, limit: 100 })).map((other) => other.unit).sort();
  if (others.includes(unit!)) return;
  const units = [item.base_unit, ...others];
  const params = { item: item.code, unit: String(unit), units, codes: units.join(', ') };
  const known = await isUnitCode(ctx, params.unit);
  if (line.line_number == null) throw { code: 'UNIT_NOT_OF_ITEM', reason: known ? 'price' : 'price_no_code', params };
  throw { code: 'UNIT_NOT_OF_ITEM', reason: known ? 'entered' : 'no_code', params: { ...params, line: String(line.line_number) } };
};
