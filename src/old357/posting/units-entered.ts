/**
 * Refuses a unit that someone enters on a line and the item does not have: the picker in the grid offers every unit there is, so the message
 * says which the item has. It names them by their codes, which the picker shows beside the names: the platform knows the names in a reader's
 * language, and a body cannot ask for them. A unit that the item had and lost stays on the line; Confirm or posting refuses it. A source text for the hooks of lines, and for those of prices and supplier items, which have no number. They
 * declare UNIT_NOT_OF_ITEM. It needs `line`, with its number, item and unit as they will be saved, and `byPerson`. ⛔ Never copy it by hand.
 */
export const UNIT_ENTERED = `
      const refuseUnitEntered = async (item) => {
        const { unit } = line;
        if (!byPerson || !ctx.input.unit || unit === item.base_unit || (unit === ctx.previous?.unit && line.item === ctx.previous?.item)) return;
        const others = (await ctx.api.object('erp_item_unit').find({ where: { item: item.id }, limit: 100 })).map((other) => other.unit).sort();
        if (others.includes(unit)) return;
        const units = [item.base_unit, ...others].join(', ');
        const params = { item: item.code, unit: String(unit), units };
        if (line.line_number == null) throw { code: 'UNIT_NOT_OF_ITEM', reason: 'price', params };
        throw { code: 'UNIT_NOT_OF_ITEM', reason: 'entered', params: { ...params, line: String(line.line_number) } };
      };
`;
