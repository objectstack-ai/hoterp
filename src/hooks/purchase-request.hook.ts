import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { draftOnly, PURCHASE_REQUEST } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/** Rule 8 for a request: a change saved while its writer submits it is either part of that or refused, and so is its deletion. */
export const KeepRequestWithDraft = defineHook({
  name: 'erp_purchase_request_of_draft',
  label: 'A purchase request changes only while it is a draft',
  object: 'erp_purchase_request',
  events: ['beforeUpdate', 'beforeDelete'],
  // What a saved line writes to its request needs none of this. A person cannot pass it by: the field is read-only.
  condition: P`previous == null || record.last_line_number == previous.last_line_number`,
  refusals: refusals('REQUEST_JUST_CHANGED'),
  runAs: 'system', // the status is read-only for a person
  body: { language: 'js', source: draftOnly(PURCHASE_REQUEST), capabilities: ['api.read', 'api.write'], timeoutMs: 5_000 },
});

/**
 * What the notice to the writer of a rejected request is called. A flow has no words in the language of the company, and whoever rejects may have chosen
 * another one, so *Reject* leaves them to this hook.
 */
export const NameRejection = defineHook({
  name: 'erp_rejected_request_words',
  label: 'The notice of a rejected request is written in the language of the company',
  object: 'erp_purchase_request',
  events: ['beforeUpdate'],
  condition: P`previous != null && previous.rejection_reason == null && record.rejection_reason != null`,
  texts: { title: { message: '{{request}} was rejected', params: ['request'] } },
  body: {
    language: 'js',
    source: "ctx.input.rejection_title = await ctx.text('title', { request: ctx.previous.request_number });",
    timeoutMs: 5_000,
  },
});
