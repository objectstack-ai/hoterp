import { UNIT_NAMES } from '../mappings/units.js';

/**
 * Refuses a unit that someone enters on a line and the item does not have, such as the word "box": the grid of 19.0.0 has no picker for it
 * (objectstack-ai/objectstack#44333), so the message names the codes of the item's units. A unit that the item had and lost stays on the
 * line; Confirm or posting refuses it. A source text for the hooks of lines, and for those of prices and supplier items, which have no number. They
 * declare UNIT_NOT_OF_ITEM. It needs `line`, with its number, item and unit as they will be saved, and `byPerson`. ⛔ Never copy it by hand.
 */
export const UNIT_ENTERED = `
      const refuseUnitEntered = async (item) => {
        const { unit } = line;
        if (!byPerson || !ctx.input.unit || unit === item.base_unit || (unit === ctx.previous?.unit && line.item === ctx.previous?.item)) return;
        const others = (await ctx.api.object('erp_item_unit').find({ where: { item: item.id }, limit: 100 })).map((other) => other.unit).sort();
        if (others.includes(unit)) return;
        const names = ${JSON.stringify(UNIT_NAMES)};
        const units = [item.base_unit, ...others].map((code) => (names[code] ? code + ' (' + names[code] + ')' : code)).join(', ');
        const params = { item: item.code, unit: String(unit), units };
        if (line.line_number == null) throw { code: 'UNIT_NOT_OF_ITEM', reason: 'price', params };
        throw { code: 'UNIT_NOT_OF_ITEM', reason: 'entered', params: { ...params, line: String(line.line_number) } };
      };
`;
