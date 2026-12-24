import { defineHook } from '@objectstack/spec/data';
import { QUANTITIES } from '../posting/quantities.js';

const NUMBERS = 'Usable: {{usable}}. Projected: {{projected}}. Minimum: {{minimum}}. To order: {{to_order}}, up to the target of {{target}}.';
const HOLES = ['usable', 'projected', 'minimum', 'to_order', 'target'];

/**
 * Rule 25: what a low stock notice says, in the company's language. Everybody who gets the notice reads the same stored words, and a job cannot
 * declare `texts`, so the hourly check writes the row without them. The quantities are in the item's base unit and decimals.
 */
export const WriteLowStockNotice = defineHook({
  name: 'erp_low_stock_notice_words',
  label: 'A low stock notice is written in the language of the company',
  object: 'erp_low_stock_notice',
  events: ['beforeInsert'],
  texts: {
    title: { message: '{{item}} runs low in {{warehouse}}', params: ['item', 'warehouse'] },
    message: { message: NUMBERS, params: HOLES },
    message_without_keeper: {
      message: `${NUMBERS} This goes to the administrators because {{warehouse}} has no keeper who can read it. Choose one.`,
      params: [...HOLES, 'warehouse'],
    },
  },
  body: {
    language: 'js',
    source: `${QUANTITIES}
      const level = await ctx.api.object('erp_reorder_level').findOne({ where: { id: ctx.input.level } });
      const item = await ctx.api.object('erp_item').findOne({ where: { id: level.item }, fields: ['id', 'name', 'decimals'] });
      const { name: warehouse } = await ctx.api.object('erp_warehouse').findOne({ where: { id: level.warehouse }, fields: ['id', 'name'] });
      const quantity = (value) => inDecimals(whole(value), Number(item.decimals));
      const numbers = {
        usable: quantity(level.usable_quantity), projected: quantity(level.projected_quantity), minimum: quantity(level.minimum),
        to_order: quantity(level.suggested_quantity), target: quantity(level.target),
      };
      ctx.input.title = await ctx.text('title', { item: item.name, warehouse });
      ctx.input.message = ctx.input.keeper ? await ctx.text('message', numbers) : await ctx.text('message_without_keeper', { ...numbers, warehouse });
    `,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  },
});
