import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS } from '../../src/posting/posting';
import { refusals } from '../../src/posting/refusals';
import config from '../fixtures/config';
import { logicText, POSTS } from '../kit/logic-texts';

/**
 * What the shared posting routine does for documents that stage 1 does not have: one that writes no ledger row, and one that takes goods
 * out of two warehouses, and one that takes up to a quantity, as a production report does. The probe hands the routine what such a document would.
 */
export const Probe = defineAction({
  name: 'erp_probe_posting',
  label: 'Probe',
  objectName: 'erp_stock_movement',
  type: 'script',
  params: [{ name: 'posting', label: 'Posting', type: 'text' }],
  refusals: refusals(...POSTING_REFUSALS),
  body: { ...POSTS, source: `${logicText({ withCtx: { 'stock/posting': ['postRows'] } })}
    let answer;
    const check = async (balances, taken) => { answer = { taken: taken.map(({ asked, taken, there, free }) => ({ asked, taken, most: Math.min(there, free) })) }; };
    const overtaken = await ctx.api.transaction(() => postRows({
      ...JSON.parse(input.posting), check, atPosting: async (posted_at) => { await ctx.api.object('erp_stock_movement').update({ id: ctx.recordId, note: posted_at }); },
    }), { require: true });
    return { ...answer, overtaken: overtaken.length };
  ` },
});

/** The app as it is, with the probe. */
export const withProbe = {
  ...config,
  objects: config.objects!.map((object) => (object.name === 'erp_stock_movement' ? { ...object, actions: [...object.actions!, Probe] } : object)),
  actions: [...config.actions!, Probe],
} as typeof config;
