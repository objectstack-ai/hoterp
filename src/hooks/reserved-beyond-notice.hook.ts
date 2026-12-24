import { defineHook } from '@objectstack/spec/data';

/**
 * Rule 42: what the notice says when more of an item is reserved than can be used, in the company's language, as `low-stock-notice.hook.ts` does. Who
 * writes the row (card 10) gives it the item, the warehouse and the keeper. The notice opens the item, where the button is.
 */
export const WriteReservedBeyondNotice = defineHook({
  name: 'erp_reserved_beyond_notice_words',
  label: 'A notice of too much reserved is written in the language of the company',
  object: 'erp_reserved_beyond_notice',
  events: ['beforeInsert'],
  texts: {
    title: { message: 'More {{item}} is reserved in {{warehouse}} than can be used', params: ['item', 'warehouse'] },
    message: { message: 'Press Reserved beyond Stock on the item to see which orders hold it, then decide whose reservation is released.' },
    message_without_keeper: {
      message:
        'Press Reserved beyond Stock on the item to see which orders hold it, then decide whose reservation is released. This goes to the administrators because {{warehouse}} has no keeper who can read it. Choose one.',
      params: ['warehouse'],
    },
  },
  body: {
    language: 'js',
    source: `
      const nameOf = async (object, id) => (await ctx.api.object(object).findOne({ where: { id }, fields: ['id', 'name'] })).name;
      const item = await nameOf('erp_item', ctx.input.item);
      const warehouse = await nameOf('erp_warehouse', ctx.input.warehouse);
      ctx.input.title = await ctx.text('title', { item, warehouse });
      ctx.input.message = ctx.input.keeper ? await ctx.text('message') : await ctx.text('message_without_keeper', { warehouse });
    `,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  },
});
