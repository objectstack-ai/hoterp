/**
 * What a person may not change of a line that names a hold, and of its document: rule 214 of docs/stages/06-quality/design.md. Source texts for the hooks of stock movements and
 * receipts, behind `QUANTITIES`. ⛔ Never copy them by hand. Post checks what two people at once could get past them (`takeHeldLines` in held.ts).
 */

/** Call it with the line as it was, as it will be, and its item. Lowering is fine: the rest is still held. */
export const HELD_LINE = `
      const heldLineStays = async (was, will, item) => {
        if (!was?.hold) return;
        const { hold_number: hold } = await ctx.api.object('erp_hold').findOne({ where: { id: was.hold } });
        const params = { line: String(was.line_number), hold };
        if (['item', 'batch', 'order_line', 'stock_movement'].some((field) => (was[field] || null) !== (will[field] || null))) throw { code: 'HELD_LINE_STAYS', params };
        const inBaseUnits = async (line) => {
          const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
          return whole(baseQuantity(line, item, unit).base_quantity || 0);
        };
        const most = was.base_quantity == null ? await inBaseUnits(was) : whole(was.base_quantity);
        if ((await inBaseUnits(will)) > most) throw { code: 'HELD_LINE_STAYS', reason: 'raised', params: { ...params, quantity: inDecimals(most, Number(item.decimals)), item: item.code } };
      };
`;

/** For the hook of the document, before update. `stays` are its fields that the decision gave it. An issue may name another supplier, and not none. */
export const heldDocumentStays = ({ object, field, stays }: { object: string; field: string; stays: string[] }) => `
      const changed = (name) => name in ctx.input && (ctx.input[name] || null) !== (ctx.previous?.[name] || null);
      const reason = ${JSON.stringify(stays)}.some(changed) ? 'document' : changed('supplier') && !ctx.input.supplier ? 'supplier' : undefined;
      if (reason && ctx.event === 'beforeUpdate' && ctx.user && !ctx.session?.isSystem) {
        const [line] = await ctx.api.object('${object}').find({ where: { ${field}: ctx.previous.id, hold: { $ne: null } }, limit: 1 });
        if (line) {
          const { hold_number: hold } = await ctx.api.object('erp_hold').findOne({ where: { id: line.hold } });
          throw { code: 'HELD_LINE_STAYS', reason, params: { line: String(line.line_number), hold } };
        }
      }
`;
