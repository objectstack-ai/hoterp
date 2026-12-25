import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { outsideOnOrderLine } from '../../../src/outside/ordering';
import { POSTING_REFUSALS } from '../../../src/posting/posting';
import { refusals, type RefusalCode } from '../../../src/posting/refusals';
import { logicTextWith, POSTS, ROOT } from '../../kit/logic-texts';

/**
 * The writes of rules 272 to 278 that are not written yet, in the design's *Order of writes*, to race them and to measure what they cost. They check only what a
 * trial is about: ⛔ no rule is built from them, and no example is tested with them. Those of a file in the folder `probes` stand in the place of the functions with the same names in
 * the same file of src/logic/outside, which do nothing yet. Once cards 7, 8 and 9 have landed, the trials press the real buttons and this goes.
 */
const HERE = join(ROOT, 'test/trials/outside/probes');
for (const file of ['ordering', 'sending', 'receiving'])
  if (!readFileSync(join(ROOT, `src/logic/outside/${file}.ts`), 'utf8').replace(/\n \* /g, ' ').includes('Its functions do nothing yet'))
    throw new Error(`The probe ${file}.ts has to be looked at: a card has written its functions.`);

const CODES = [
  ...POSTING_REFUSALS, 'DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY', 'NOT_ALLOWED', 'WORK_ORDER_NOT_RELEASED', 'LINE_NOT_FOR_OPERATION', 'MORE_SENT_THAN_GIVEN', 'MORE_THAN_GIVEN',
  'MATERIALS_MISSING', 'NO_OUTSIDE_WORK_TO_ORDER',
] satisfies RefusalCode[];
const MORE_REFUSALS = refusals(...CODES);

/** The buttons and hooks that call one of the replaced functions: the file of each and its function there. */
const PLACES: Record<string, [file: string, name: string]> = {
  erp_post_receipt: ['src/logic/goods/post-goods.ts', 'postReceipt'],
  erp_report_operation: ['src/logic/production/report-buttons.ts', 'reportOperation'],
  erp_reverse_production_report: ['src/logic/production/report-buttons.ts', 'reverseReport'],
  erp_post_material_issue: ['src/logic/production/post-issue.ts', 'postIssue'],
  erp_confirm_purchase_order: ['src/logic/orders/confirm-order.ts', 'confirmPurchaseOrder'],
  ...Object.fromEntries((['reopen', 'close', 'cancel'] as const).map((button) => [`erp_${button}_purchase_order`, ['src/logic/orders/end-order.ts', `${button}PurchaseOrder`]])),
  erp_order_outside_work: [join(HERE, 'order-outside-work.ts'), 'orderOutsideWork'],
  erp_material_issue_of_draft: ['src/logic/production/issues-as-saved.ts', 'issueSaved'],
  erp_purchase_receipt_line_of_draft: ['src/logic/goods/receipts-as-saved.ts', 'receiptLineSaved'],
};
const texts = await logicTextWith(PLACES, (path) => /\/src\/logic\/outside\/(ordering|sending|receiving)\.ts$/.test(path) ? join(HERE, path.split('/').pop()!) : path);

/** An action with what a probe puts into it. */
export const probed = <A extends { name: string; handler?: unknown; refusals?: object }>(action: A): A =>
  PLACES[action.name] ? { ...action, handler: undefined, refusals: { ...action.refusals, ...MORE_REFUSALS }, body: { ...POSTS, source: `${texts[action.name]}return logic.${PLACES[action.name][1]}(input, ctx);` } } : action;

/** A hook without the refusal of what a later card checks: here somebody orders, sends and receives. */
export const unchecked = <H extends { name: string; body?: unknown }>(hook: H): H => {
  if (PLACES[hook.name]) return { ...hook, handler: undefined, body: { language: 'js', capabilities: ['api.read', 'api.write'], timeoutMs: 30_000, source: `${texts[hook.name]}return logic.${PLACES[hook.name][1]}(ctx);` } };
  const body = hook.body as { source?: string } | undefined;
  return body?.source?.includes(outsideOnOrderLine) ? { ...hook, body: { ...body, source: body.source.replace(outsideOnOrderLine, '') } } : hook;
};
