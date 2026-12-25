import { defineHook } from '@objectstack/spec/data';

/**
 * The sentences that a run writes into the plan, in the language of the company. A job cannot declare `texts`, and a hook on every suggestion would run thousands of
 * times. So this puts each sentence on the run once, when it is asked for, with its holes left open, and the run fills them (`say` in src/planning/run/writing.ts).
 */
const SENTENCES = {
  // What a suggestion is for: the first five needs, a line for each
  sales_order_line: { message: '{{document}}: {{quantity}} on {{day}}', params: ['document', 'quantity', 'day'] },
  work_order_material: { message: '{{document}}: {{quantity}} on {{day}}', params: ['document', 'quantity', 'day'] },
  suggestion: { message: 'Suggested {{item}}: {{quantity}} on {{day}}', params: ['item', 'quantity', 'day'] },
  minimum: { message: 'Minimum: {{quantity}}', params: ['quantity'] },
  more_needs: { message: 'And {{count}} more', params: ['count'] },
  // Which warehouses a place adds up
  place: { message: '{{place}}: {{warehouses}}', params: ['place', 'warehouses'] },
  // Why an item could not be planned
  inactive: { message: 'It is inactive.' },
  made_from_itself: { message: 'It is made from itself, directly or through other items. Change one of the bills of materials.' },
  no_active_bill: { message: 'We make it, and it has no active bill of materials.' },
  other_base_unit: { message: 'Its base unit has changed since its bill of materials was activated. Make a new version of the bill.' },
  misses_need_of: { message: 'Its plan misses what these need, because they could not be planned: {{items}}.', params: ['items'] },
  waits_for_itself: { message: 'These work orders wait for their own product: {{work_orders}}.', params: ['work_orders'] },
  // Why a run failed
  no_main_warehouse: { message: 'No main warehouse for planning is chosen. Choose one in HotERP Settings, then press Calculate.' },
  main_warehouse_inactive: { message: 'The main warehouse for planning, {{warehouse}}, is inactive. Choose another one in HotERP Settings, then press Calculate.', params: ['warehouse'] },
  too_many_items: { message: '{{count}} items are planned by need, and at most {{most}} are possible. Plan cheap things by level.', params: ['count', 'most'] },
  too_many_rows: { message: 'There are more than {{most}} needs, supplies and lines of bills together. Plan cheap things by level.', params: ['most'] },
  too_many_suggestions: { message: 'The plan would have more than {{most}} suggestions. Fill in Needs of How Many Days Together on items that are needed often, so that one suggestion covers many needs. Then plan cheap things that are used all the time by level.', params: ['most'] },
  stopped: { message: 'It was tried three times. The last time it gave no sign of life for ten minutes: the server stopped, or was too busy.' },
  error: { message: 'It was tried three times. The last time it ended with an error: {{error}}', params: ['error'] },
};

export const WriteSentencesOfRun = defineHook({
  name: 'erp_planning_run_words',
  label: 'A run writes the plan in the language of the company',
  object: 'erp_planning_run',
  events: ['beforeInsert'],
  texts: SENTENCES,
  body: {
    language: 'js',
    source: `
      const holes = ${JSON.stringify(Object.fromEntries(Object.entries(SENTENCES).map(([key, sentence]) => [key, 'params' in sentence ? sentence.params : []])))};
      const words = {};
      for (const [key, names] of Object.entries(holes)) words[key] = await ctx.text(key, Object.fromEntries(names.map((name) => [name, '{{' + name + '}}'])));
      ctx.input.words = words;
    `,
    timeoutMs: 5_000,
  },
});
