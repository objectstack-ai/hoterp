import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS } from '../../../src/posting/posting';
import { refusals, type RefusalCode } from '../../../src/posting/refusals';
import { logicText, logicTextWith, POSTS, ROOT } from '../../kit/logic-texts';

/**
 * What the functions of src/logic/quality/workshop say that a later card writes, in the design's *Order of writes*, to race it and to measure what it costs. They check only what a
 * trial is about: ⛔ no rule is built from them, and no example is tested with them. A file in the folder `probes` stands in the place of the one with its name there. The card that
 * writes one of them takes its probe out, and the last one this file.
 */
const HERE = join(ROOT, 'test/trials/quality/probes');
const WRITTEN_LATER = ['decisions', 'finish', 'report', 'reversal'];
for (const file of WRITTEN_LATER)
  if (!readFileSync(join(ROOT, `src/logic/quality/workshop/${file}.ts`), 'utf8').includes('⛔ Empty: '))
    throw new Error(`The probe ${file}.ts has to go: a card has written its functions.`);

/** The buttons that these change: the file of each and its function there. */
const PLACES = {
  erp_report_operation: ['src/logic/production/report-buttons.ts', 'reportOperation'],
  erp_reverse_production_report: ['src/logic/production/report-buttons.ts', 'reverseReport'],
  erp_finish_inspection: ['src/logic/quality/inspection-buttons.ts', 'finishInspection'],
  erp_accept_inspections: ['src/logic/quality/inspection-buttons.ts', 'acceptInspections'],
  erp_held_goods_good_after_all: ['src/logic/quality/held-goods.ts', 'goodAfterAll'],
  erp_held_goods_use_as_is: ['src/logic/quality/held-goods.ts', 'useAsIs'],
  erp_held_goods_inspect_again: ['src/logic/quality/held-goods.ts', 'inspectAgain'],
  erp_held_goods_scrap: ['src/logic/quality/held-goods.ts', 'scrapHeld'],
  probe_take_back: [join(HERE, 'decisions.ts'), 'takeBack'],
  erp_post_material_issue: [join(HERE, 'post-held.ts'), 'postIssue, takeHeldLines, decideLines'],
} satisfies Record<string, [file: string, name: string]>;
const texts: Record<string, string> = await logicTextWith(PLACES, (path) => {
  const file = path.split('/src/logic/quality/workshop/')[1]?.replace('.ts', '');
  return file && WRITTEN_LATER.includes(file) ? join(HERE, `${file}.ts`) : path;
});

/** The issue has no place yet for goods off a hold (rule 214), so these go into its script. Each text has to be there exactly once: when it is not, look at this probe. */
const POST_HELD: [text: string, by: string][] = [
  [`quantity: kind === "issue" ? -base_quantity : base_quantity,`, `quantity: kind === 'issue' ? -base_quantity : base_quantity, ...(line.hold ? { held: -base_quantity } : {}),`],
  [`const { today, date, lines, rows, book, last } = await read(now);`, `const { today, date, lines, rows, book, last } = await read(now);\nconst taken = await takeHeldLines(ctx, lines, { stays: true, warehouse: issue.warehouse });`],
  [`for (const { id: added,`, `await decideLines(ctx, taken, { decision: 'rework', decided_on: date, document_object: 'erp_material_issue', document_record: id, document_number: issue.issue_number });\nfor (const { id: added,`],
];
texts.erp_post_material_issue = POST_HELD.reduce((source, [text, by]) => {
  if (source.split(text).length !== 2) throw new Error(`Post of an issue has changed, so this probe has to be looked at: ${text}`);
  return source.replace(text, () => by);
}, texts.erp_post_material_issue);

const sourceOf = (name: keyof typeof PLACES) => `${texts[name]}return logic.${PLACES[name][1].split(',')[0]}(input, ctx);`;

const CODES = [
  ...POSTING_REFUSALS, 'DOCUMENT_BUSY', 'DOCUMENT_NOT_FOUND', 'INSPECTION_CLOSED', 'HOLD_CLOSED', 'HOLD_HAS_LESS', 'BATCH_BLOCKED',
  'QUANTITY_NOT_POSSIBLE', 'WORK_ORDER_NOT_RELEASED', 'MORE_THAN_WANTED', 'HELD_LINE_STAYS', 'HELD_GOODS_GONE',
] satisfies RefusalCode[];
/** What a changed action may refuse with besides its own. */
const MORE_REFUSALS = refusals(...CODES);

/** An action with what a probe puts into it. */
export const probed = <A extends { name: string; handler?: unknown; refusals?: object }>(action: A): A =>
  (action.name in PLACES ? { ...action, handler: undefined, refusals: { ...action.refusals, ...MORE_REFUSALS }, body: { ...POSTS, source: sourceOf(action.name as keyof typeof PLACES) } } : action);

/** Rule 214 for the third of the documents it names: the draft that *Rework* makes, and its posting. */
const REWORK = `
const hold = await ctx.api.object('erp_hold').findOne({ where: { id: ctx.recordId } });
return ctx.api.transaction(async () => {
  const issue = await ctx.api.object('erp_material_issue').insert({ kind: 'issue', work_order: input.work_order, warehouse: hold.warehouse, issue_date: new Date().toISOString().slice(0, 10), last_line_number: 1 });
  await ctx.api.object('erp_material_issue_line').insert({
    material_issue: issue.id, line_number: 1, item: hold.item, batch: hold.batch, unit: hold.unit, base_unit: hold.unit, quantity: input.quantity, base_units_per_unit: 1, base_quantity: input.quantity, hold: hold.id,
  });
  return { issue: issue.id };
}, { require: true });
`;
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
  refusals: MORE_REFUSALS, body: { ...POSTS, source },
});
const quantity = { name: 'quantity', type: 'number' as const };

export const PROBES = [
  probe('probe_hold', 'erp_stock_balance', FUNCTIONS + HOLD, [quantity, { name: 'what', type: 'text' }, { name: 'responsible', type: 'text' }, { name: 'picture', type: 'text' }, { name: 'supplier', type: 'text' }, { name: 'fail', type: 'boolean' }]),
  probe('probe_take_back', 'erp_hold_decision', sourceOf('probe_take_back')),
  probe('probe_rework', 'erp_hold', REWORK, [quantity, { name: 'work_order', type: 'text' }]),
];
