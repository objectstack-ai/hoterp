import { defineHook } from '@objectstack/spec/data';
import { lineOfDraft, orderLineWrittenByHand, PURCHASE_REQUEST } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';
import { UNIT_ENTERED } from '../posting/units-entered.js';

/**
 * Rule 8 for the lines of a request, their numbers and the base unit they are kept in, which a line without an item does not have. The base quantity is
 * not written here: Submit computes it (rule 46).
 */
export const KeepRequestLineWithDraft = defineHook({
  name: 'erp_purchase_request_line_of_draft',
  label: 'A line changes only while its purchase request is a draft',
  object: 'erp_purchase_request_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: orderLineWrittenByHand('base_quantity', 'ordered_quantity', 'open_quantity'),
  refusals: refusals('REQUEST_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM'),
  runAs: 'system', // the status of the request is read-only for a person
  body: {
    language: 'js',
    // ⛔ The request is taken first.
    source: `${lineOfDraft(PURCHASE_REQUEST)}${UNIT_ENTERED}
      if (ctx.event === 'beforeDelete') return;
      const item = line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : undefined;
      if (item) {
        line.unit ||= item.base_unit;
        await refuseUnitEntered(item);
        Object.assign(ctx.input, { base_unit: item.base_unit, unit: line.unit });
      } else {
        // The platform knows all codes, and would name them all: a word such as "box" gets an answer that helps.
        if (byPerson && ctx.input.unit && !/^[A-Z0-9]{2,3}$/.test(ctx.input.unit))
          throw { code: 'UNIT_NOT_OF_ITEM', reason: 'no_item', params: { unit: String(ctx.input.unit), line: String(line.line_number) } };
        ctx.input.base_unit = null;
      }
`,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same request, for which this one waits.
    timeoutMs: 30_000,
  },
});
