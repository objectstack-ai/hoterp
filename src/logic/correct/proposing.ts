import type { AppObjectName } from '@objectstack/spec/data';
import { accountsClosedThrough } from '../accounts/closed.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { whole } from '../quantities.js';
import { byId, inChunks } from '../records.js';
import { closedThrough, daysBelowZero } from '../stock/posting.js';
import { leftSince } from '../stock/right-receipt.js';
import { namesOf } from '../stock/names.js';

/** The field with the date of each document that can be corrected, and whether it moves goods. */
const DOCUMENTS: Record<string, { dated: string; goods: boolean }> = {
  erp_stock_movement: { dated: 'movement_date', goods: true }, erp_purchase_receipt: { dated: 'receipt_date', goods: true }, erp_delivery: { dated: 'delivery_date', goods: true },
  erp_material_issue: { dated: 'issue_date', goods: true }, erp_sales_bill: { dated: 'bill_date', goods: false }, erp_purchase_bill: { dated: 'bill_date', goods: false },
  erp_customer_payment: { dated: 'payment_date', goods: false }, erp_supplier_payment: { dated: 'payment_date', goods: false },
};

/** What the window asks for. The platform may put more conditions beside its own. */
const askedFor = (where: unknown, field: string): string | undefined => {
  if (!where || typeof where !== 'object') return undefined;
  const { [field]: value, $and } = where as Row;
  const asked = value?.$eq ?? value;
  return typeof asked === 'string' ? asked : ((($and as unknown[] | undefined) ?? []).map((one) => askedFor(one, field)).find(Boolean));
};

/** What a document moved, by item, warehouse and batch, each with its balance. */
const movedBy = async (ctx: Ctx, object: string, id: string) => {
  const rows = await ctx.api.object('erp_stock_ledger').find({ where: { source_object: object, source_record: id }, orderBy: [{ field: 'source_line_number', order: 'asc' }], limit: 1000 });
  const balances: Row[] = [];
  for (const some of inChunks([...new Set(rows.map(({ item }) => item!))], 100))
    balances.push(...(await ctx.api.object('erp_stock_balance').find({ where: { item: { $in: some }, warehouse: { $in: [...new Set(rows.map(({ warehouse }) => warehouse!))] } }, limit: 5000 })));
  const key = ({ item, warehouse, batch }: Row) => [item, warehouse, batch ?? ''].join('|');
  const moved = new Map<string, { item: string; warehouse: string; batch: string | null; moved: number; balance?: Row }>();
  for (const row of rows) {
    const { item, warehouse, batch, quantity } = row;
    const one = moved.get(key(row)) ?? { item: item!, warehouse: warehouse!, batch: batch ?? null, moved: 0, balance: balances.find((balance) => key(balance) === key(row)) };
    moved.set(key(row), { ...one, moved: one.moved + whole(quantity) });
  }
  return [...moved.values()];
};

/**
 * Rule 409, for the window: the day of the document, or today where that day is closed, where that day or a later one would then be short, or where the document is in an export. ⛔ It only says so. *Correct* finds
 * out by itself, by reversing, and answers the date that it took: Reverse has reasons to refuse a day that nobody can tell without doing it.
 *
 * And which of its goods were counted there on that day or later: the count may have found the mistake already.
 */
export const showCorrection = async (ctx: Ctx & { input?: unknown; result?: unknown }) => {
  if (ctx.session?.isSystem || !Array.isArray(ctx.result)) return;
  const where = (ctx.input as { options?: { where?: unknown } } | undefined)?.options?.where;
  const [object, id] = [askedFor(where, 'document_object'), askedFor(where, 'document')];
  const kind = object && DOCUMENTS[object];
  if (!kind || !id) return;
  // As the reader: ⛔ as the system it would answer for a document that they may not open.
  const document = (await rowsOf(ctx, object as AppObjectName).findOne({ where: { id } })) as Row | null;
  if (document?.status !== 'posted') return;
  const [day, today] = [dayText(document[kind.dated]), dayText(document.today)];
  const moved = kind.goods ? await movedBy(ctx, object, id) : [];
  const closed = kind.goods ? await closedThrough(ctx) : await accountsClosedThrough(ctx);
  const back = moved.filter((row) => row.moved > 0).map((row) => ({ ...row, date: day, change: -row.moved, after: whole(row.balance?.on_hand ?? 0) - row.moved }));
  const proposed_date = document.accounting_export || (closed && day <= closed) || (await daysBelowZero(ctx, back)).length ? today : day;

  // Rule 77 of docs/stages/03/design.md, which the answer of *Correct* says again, with what to do.
  const brings = document.kind === 'receipt' || document.movement_type === 'receipt';
  const left = kind.goods && brings && proposed_date !== day ? await leftSince(ctx, { source_object: object, source_record: id, day }) : [];

  const counted = moved.filter(({ balance }) => balance?.last_counted_at && dayOf(ctx, balance.last_counted_at) >= day);
  const names = await namesOf(ctx, counted);
  const counts = await byId(ctx, 'erp_stock_count', counted.map(({ balance }) => balance!.last_stocktake), ['count_number']);
  const listed = names.map(({ item, batch, warehouse }, i) => `${item}${batch ? ` (${batch})` : ''} @ ${warehouse} (${counts.get(counted[i].balance!.last_stocktake)?.count_number ?? ''})`);
  const some = (all: string[]) => (all.length ? all.slice(0, 10).join(', ') + (all.length > 10 ? ', …' : '') : null);
  ctx.result = [{ document_object: object, document: id, proposed_date, left_since: some(left), counted: some(listed) }];
};
