import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { inChunks } from '../records.js';
import { countAgainAnswer, type Overtaken, type PostingRow } from '../stock/posting.js';
import type { NewInspection } from './inspecting.js';

/**
 * What a posted receipt or customer's return puts into inspection: rules 202 and 203 of docs/stages/06-quality/design.md.
 *
 * ```ts
 * const plans = await plansFor(reason, supplier, items);                  // with the document, after its status has changed
 * const row = { …, quantity, ...waitsBy(plans, item, quantity) };         // for `postRows`
 * const inspections = inspectionsOf(rows, plans, document);
 * …                                                                       // `makeInspections(inspections)` in the `check` of `postRows`
 * return postedAnswer(overtaken, inspections.length);
 * ```
 */

const INSPECTED_BY: Record<string, { field: 'inspect_when_received' | 'inspect_when_returned'; kind: NewInspection['kind']; party: 'supplier' | 'customer' }> = {
  purchase: { field: 'inspect_when_received', kind: 'received', party: 'supplier' },
  returned_by_customer: { field: 'inspect_when_returned', kind: 'returned_by_customer', party: 'customer' },
};

type Item = Pick<AppRecord<'erp_item'>, 'id' | 'kind' | 'inspect_when_received' | 'inspect_when_returned'>;

/** The plan by which each of these items is inspected, by id. An item that nobody inspects is not in it. `items` are their records, `reason` is the ledger's. */
export const plansFor = async (ctx: Ctx, reason: string | null, supplier: string | null, items: Item[]): Promise<Map<string, string>> => {
  const by = INSPECTED_BY[reason ?? ''];
  const plans = new Map(by ? items.filter((item) => item[by.field] && item.kind !== 'service').map((item) => [item.id, item[by.field]!]) : []);
  if (by && by.party === 'supplier' && supplier)
    for (const some of inChunks([...plans.keys()], 100))
      for (const { item } of await ctx.api.object('erp_supplier_item').find({ where: { supplier, item: { $in: some }, received_without_inspection: true }, fields: ['id', 'item'], limit: 100 }))
        plans.delete(item);
  return plans;
};

/** What a posting row says when its goods wait: `{ waiting: quantity }`, or nothing. */
export const waitsBy = (plans: Map<string, string>, item: string, quantity: number): { waiting?: number } => (plans.has(item) ? { waiting: quantity } : {});

/** One inspection for each row whose goods wait. `document` names the supplier or the customer. */
export const inspectionsOf = (rows: PostingRow[], plans: Map<string, string>, document: { supplier?: string | null; customer?: string | null }): NewInspection[] => rows.filter(({ waiting }) => waiting! > 0).map(({ item, warehouse, batch, shelf, unit, quantity, reason, source }) => {
  const { kind, party } = INSPECTED_BY[reason];
  return {
    kind, quantity, plan: plans.get(item)!,
    goods: {
      item, warehouse, batch, shelf, unit, [party]: document[party], source_object: source.object, source_record: source.record, source_line: source.line,
      source_line_number: source.line_number, source_document_number: source.document_number,
    },
  };
});

/** The answer of Post: how many lines wait, beside what `countAgainAnswer` says. */
export const postedAnswer = async (ctx: Ctx, overtaken: Overtaken[], waiting: number): Promise<Record<string, unknown>> => {
  const again = await countAgainAnswer(ctx, overtaken);
  return waiting ? { ...again, outcome: again.outcome ? 'to_inspect_and_count_again' : 'to_inspect', to_inspect: waiting } : again;
};
