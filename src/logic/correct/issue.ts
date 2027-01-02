import type { ActionContext } from '@objectstack/spec/ui';
import type { Row } from '../context.js';
import { takeBackIssue } from '../production/post-issue.js';
import { answerDraft, correct, insertDraft, refuseHeld, taken } from './correcting.js';
import { reserveAgain } from './reserve-again.js';

/** What a person enters on an issue or a return of materials, and on its line. */
export const ISSUE_FIELDS = ['kind', 'work_order', 'warehouse', 'work_order_operation', 'pieces_quantity', 'base_unit', 'note'] as const;
export const ISSUE_LINE_FIELDS = ['line_number', 'material', 'item', 'batch', 'quantity', 'unit', 'base_unit', 'base_units_per_unit', 'base_quantity', 'shelf', 'shelf_place'] as const;

/** The button **Correct** of an issue of materials and of a return. */
export const correctIssue = (input: { date?: string }, ctx: ActionContext<'erp_material_issue', unknown>) => {
  const object = 'erp_material_issue' as const;
  return correct(ctx, { object, dated: 'issue_date', capabilities: ['erp_reverse_movement', 'erp_enter_issues'], wanted: input.date }, (issue_date) =>
    takeBackIssue({ issue_date }, ctx, async (done) => {
      await refuseHeld(ctx, done, 'issue_number');
      const { original, lines, date } = done;
      const draft = await insertDraft(ctx, {
        object, field: 'material_issue', original, header: { ...taken(original, ISSUE_FIELDS), issue_date: date }, lines: () => (lines as Row[]).map((line) => taken(line, ISSUE_LINE_FIELDS)),
      });
      if (original.kind === 'issue') await reserveAgain(ctx, done, 'material');
      return answerDraft(object, draft, 'issue_number', done);
    }));
};
