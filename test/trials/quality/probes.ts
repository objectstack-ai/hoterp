import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS } from '../../../src/posting/posting';
import { refusals } from '../../../src/posting/refusals';
import { logicText, POSTS } from '../../kit/logic-texts';

/** What two trials need of *Hold Goods* and the app does not do. ⛔ No rule is built from it, and no example is tested with it. Everything else in these trials is the app's own. */
const row = `const rowOf = ({ item, warehouse, batch, unit }, today, change) => ({ item, warehouse, batch, unit, quantity: 0, date: today, reason: 'other', source: {}, ...change });`;
const today = 'new Date().toISOString().slice(0, 10)';

/** A hold with whom to tell, or nobody, and with \`fail\` a refusal after it is made: for the trial of the notice. Everything else presses the real *Hold Goods*. */
const HOLD = `${row}
const day = ${today};
const balance = ctx.record;
return ctx.api.transaction(async () => {
  let hold;
  await postRows({ today: day, date: day, rows: [rowOf(balance, day, { held: input.quantity })], check: async () => {
    hold = await ctx.api.object('erp_hold').insert({
      kind: 'goods', status: 'open', item: balance.item, warehouse: balance.warehouse, batch: balance.batch, unit: balance.unit, quantity: input.quantity, left_quantity: input.quantity,
      not_ok_quantity: input.quantity, reason: 'damaged_on_the_way', what_is_wrong: input.what, pictures: input.picture ? [input.picture] : null, supplier: input.supplier, responsible: input.responsible,
    });
  } });
  if (input.fail) throw { code: 'DOCUMENT_BUSY', params: { document: hold.hold_number } };
  return { id: hold.id };
}, { require: true });
`;

/** The function of the app that it uses. */
const FUNCTIONS = logicText({ withCtx: { 'stock/posting': ['postRows'] } });
const probe = (name: string, objectName: string, source: string, params: { name: string; type: 'number' | 'text' | 'boolean' }[] = []) => defineAction({
  name, objectName, label: name, type: 'script', locations: ['record'],
  params: params.map((param) => ({ ...param, label: param.name })),
  refusals: refusals(...POSTING_REFUSALS, 'DOCUMENT_BUSY'), body: { ...POSTS, source },
});

export const PROBES = [
  probe('probe_hold', 'erp_stock_balance', FUNCTIONS + HOLD, [{ name: 'quantity', type: 'number' }, { name: 'what', type: 'text' }, { name: 'responsible', type: 'text' }, { name: 'picture', type: 'text' }, { name: 'supplier', type: 'text' }, { name: 'fail', type: 'boolean' }]),
];
