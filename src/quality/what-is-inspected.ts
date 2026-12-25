import type { PostingRow } from '../posting/posting.js';
import type { NewInspection } from './inspecting.js';

/**
 * What a posted receipt or customer's return puts into inspection: rules 202 and 203 of docs/stages/06-quality/design.md. The source text goes behind the posting
 * routine and `MAKE_INSPECTIONS`, in the two bodies that post one. ⛔ Never copy it by hand.
 *
 * ```ts
 * const plans = await plansFor(reason, supplier, items);                  // with the document, after its status has changed
 * const row = { …, quantity, ...waitsBy(plans, item, quantity) };         // for `postRows`
 * const inspections = inspectionsOf(rows, plans, document);
 * …                                                                       // `makeInspections(inspections)` in the `check` of `postRows`
 * return postedAnswer(overtaken, inspections.length);
 * ```
 */
export interface WhatIsInspected {
  /** The plan by which each of these items is inspected, by id. An item that nobody inspects is not in it. `items` are their records, `reason` is the ledger's. */
  plansFor(reason: string | null, supplier: string | null, items: Record<string, unknown>[]): Promise<Map<string, string>>;
  /** What a posting row says when its goods wait: `{ waiting: quantity }`, or nothing. */
  waitsBy(plans: Map<string, string>, item: string, quantity: number): { waiting?: number };
  /** One inspection for each row whose goods wait. `document` names the supplier or the customer. */
  inspectionsOf(rows: PostingRow[], plans: Map<string, string>, document: { supplier?: string | null; customer?: string | null }): NewInspection[];
  /** The answer of Post: how many lines wait, beside what `countAgainAnswer` says. */
  postedAnswer(overtaken: unknown[], waiting: number): Promise<Record<string, unknown>>;
}

const BY_REASON = {
  purchase: { field: 'inspect_when_received', kind: 'received', party: 'supplier' },
  returned_by_customer: { field: 'inspect_when_returned', kind: 'returned_by_customer', party: 'customer' },
};

export const WHAT_IS_INSPECTED = `
const INSPECTED_BY = ${JSON.stringify(BY_REASON)};
const plansFor = async (reason, supplier, items) => {
  const by = INSPECTED_BY[reason];
  const plans = new Map(by ? items.filter((item) => item[by.field] && item.kind !== 'service').map((item) => [item.id, item[by.field]]) : []);
  if (by && by.party === 'supplier' && supplier)
    for (const some of inChunks([...plans.keys()], 100))
      for (const { item } of await ctx.api.object('erp_supplier_item').find({ where: { supplier, item: { $in: some }, received_without_inspection: true }, fields: ['id', 'item'], limit: 100 }))
        plans.delete(item);
  return plans;
};
const waitsBy = (plans, item, quantity) => (plans.has(item) ? { waiting: quantity } : {});
const inspectionsOf = (rows, plans, document) => rows.filter(({ waiting }) => waiting > 0).map(({ item, warehouse, batch, unit, quantity, reason, source }) => {
  const { kind, party } = INSPECTED_BY[reason];
  return {
    kind, quantity, plan: plans.get(item),
    goods: {
      item, warehouse, batch, unit, [party]: document[party], source_object: source.object, source_record: source.record, source_line: source.line,
      source_line_number: source.line_number, source_document_number: source.document_number,
    },
  };
});
const postedAnswer = async (overtaken, waiting) => {
  const again = await countAgainAnswer(overtaken);
  return waiting ? { ...again, outcome: again.outcome ? 'to_inspect_and_count_again' : 'to_inspect', to_inspect: waiting } : again;
};
`;

/** What Post says when something waits. `number` is the field with the number of the document. */
export const toInspectMessages = (number: string) => {
  const posted = `{{ record.${number} }} is posted. Nobody can use the goods of these lines before they are inspected. Lines that wait: {{ result.to_inspect }}.`;
  return {
    to_inspect: posted,
    to_inspect_and_count_again: `${posted} What it moved may already have been part of a count, so count these again: {{ result.count_again }}.`,
  };
};
