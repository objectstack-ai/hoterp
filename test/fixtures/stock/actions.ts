import { defineAction } from '@objectstack/spec/ui';

// Each action issues every line of `lines` ([{ stock, quantity }]) in one transaction, or none of them.

/** ⛔ The mistake: checks the quantity it read and then writes, whatever happened in between. */
const issueNaive = `
  return await ctx.api.transaction(async () => {
    for (const line of input.lines) {
      const stock = await ctx.api.object('fix_item_stock').findOne({ where: { id: line.stock } });
      if (stock.on_hand < line.quantity) throw { code: 'NOT_ENOUGH_STOCK' };
      await ctx.api.object('fix_item_stock').update({ id: stock.id, on_hand: stock.on_hand - line.quantity });
      await ctx.api.object('fix_stock_ledger').insert({ name: 'Issue', item_stock: stock.id, quantity: -line.quantity });
    }
    return { issued: input.lines.length };
  }, { require: true });
`;

/**
 * Writes only where the quantity still is what was read, checks that one row changed, and otherwise reads again.
 * `order` decides in which order the rows are locked: as the document lists them, or always by id.
 */
const issueConditional = (order: 'as_listed' | 'by_id') => `
  const lines = ${order === 'by_id' ? 'input.lines.slice().sort((a, b) => (a.stock < b.stock ? -1 : a.stock > b.stock ? 1 : 0))' : 'input.lines'};
  let retries = 0;
  await ctx.api.transaction(async () => {
    for (const line of lines) {
      for (let attempt = 0; ; attempt++) {
        if (attempt === 60) throw { code: 'STOCK_BUSY' };
        const stock = await ctx.api.object('fix_item_stock').findOne({ where: { id: line.stock } });
        if (stock.on_hand < line.quantity) throw { code: 'NOT_ENOUGH_STOCK' };
        const changed = await ctx.api.object('fix_item_stock').update(
          { on_hand: stock.on_hand - line.quantity },
          { multi: true, where: { id: stock.id, on_hand: stock.on_hand } },
        );
        if (changed === 1) break;
        retries++;
      }
      await ctx.api.object('fix_stock_ledger').insert({ name: 'Issue', item_stock: line.stock, quantity: -line.quantity });
    }
  }, { require: true });
  return { issued: lines.length, retries };
`;

const issueAction = (name: string, label: string, source: string) =>
  defineAction({
    name,
    label,
    objectName: 'fix_item_stock',
    type: 'script',
    locations: [],
    requiredPermissions: ['fix_issue_stock'],
    params: [{ name: 'lines', label: 'Lines', type: 'json', required: true }],
    refusals: {
      NOT_ENOUGH_STOCK: { message: 'There is not enough stock.', status: 409 },
      STOCK_BUSY: { message: 'Others are issuing this item right now. Try again.', status: 409 },
    },
    body: { language: 'js', source, capabilities: ['api.read', 'api.write', 'api.transaction'] },
  });

export const stockActions = [
  issueAction('fix_issue_naive', 'Issue (unsafe)', issueNaive),
  issueAction('fix_issue_as_listed', 'Issue in listed order', issueConditional('as_listed')),
  issueAction('fix_issue_by_id', 'Issue in id order', issueConditional('by_id')),
];
