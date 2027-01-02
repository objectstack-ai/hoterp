import type { AppObjectName } from '@objectstack/spec/data';
import { accountsClosedThrough } from '../accounts/closed.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { whole } from '../quantities.js';
import { allOf, byId, inChunks } from '../records.js';
import { balanceKey, closedThrough, daysBelowZero, groupKey } from '../stock/posting.js';
import { leftSince } from '../stock/right-receipt.js';
import { namesOf } from '../stock/names.js';

/** The field with the date of each document that can be corrected, and whether it moves goods. */
const DOCUMENTS: Record<string, { dated: string; goods: boolean }> = {
  erp_stock_movement: { dated: 'movement_date', goods: true }, erp_purchase_receipt: { dated: 'receipt_date', goods: true }, erp_delivery: { dated: 'delivery_date', goods: true },
  erp_material_issue: { dated: 'issue_date', goods: true }, erp_sales_bill: { dated: 'bill_date', goods: false }, erp_purchase_bill: { dated: 'bill_date', goods: false },
  erp_customer_payment: { dated: 'payment_date', goods: false }, erp_supplier_payment: { dated: 'payment_date', goods: false },
};

type Balance = { item: string; warehouse: string; batch: string | null; shelf: string | null; on_hand?: number | null; last_counted_at?: string | null; last_stocktake?: string | null };

/** What the window asks for. The platform may put more conditions beside its own. */
const askedFor = (where: unknown, field: string): string | undefined => {
  if (!where || typeof where !== 'object') return undefined;
  const { [field]: value, $and } = where as Row;
  const asked = value?.$eq ?? value;
  return typeof asked === 'string' ? asked : ((($and as unknown[] | undefined) ?? []).map((one) => askedFor(one, field)).find(Boolean));
};

/** What a document moved, by balance: item, warehouse, batch and shelf. And all balances of these goods in these warehouses. */
const movedBy = async (ctx: Ctx, object: string, id: string) => {
  const rows = await ctx.api.object('erp_stock_ledger').find({ where: { source_object: object, source_record: id }, orderBy: [{ field: 'source_line_number', order: 'asc' }], limit: 1000 });
  const warehouses = [...new Set(rows.map(({ warehouse }) => warehouse!))];
  const balances: Balance[] = [];
  for (const some of inChunks([...new Set(rows.map(({ item }) => item!))], 100))
    balances.push(...((await allOf(ctx, 'erp_stock_balance', { item: { $in: some }, warehouse: { $in: warehouses } }, ['item', 'warehouse', 'batch', 'shelf', 'on_hand', 'last_counted_at', 'last_stocktake'])) as Balance[]));
  const there = new Map(balances.map((balance) => [balanceKey(balance), balance]));
  const moved = new Map<string, Pick<Balance, 'item' | 'warehouse' | 'batch' | 'shelf'> & { moved: number; on_hand: number }>();
  for (const row of rows as (typeof rows[number] & Balance)[]) {
    const { item, warehouse, batch, shelf, quantity } = row;
    const key = balanceKey(row);
    const before = moved.get(key)?.moved ?? 0;
    moved.set(key, { item, warehouse, batch: batch ?? null, shelf: shelf ?? null, moved: before + whole(quantity), on_hand: whole(there.get(key)?.on_hand ?? 0) });
  }
  return { moved: [...moved.values()], balances };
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
  const { moved, balances } = kind.goods ? await movedBy(ctx, object, id) : { moved: [], balances: [] };
  const closed = kind.goods ? await closedThrough(ctx) : await accountsClosedThrough(ctx);
  // With what goes back to its place too: goods that only went to another shelf are still in the warehouse, and a day is short by warehouse (rule 390).
  const back = moved.map((row) => ({ ...row, date: day, change: -row.moved, after: row.on_hand - row.moved }));
  const proposed_date = document.accounting_export || (closed && day <= closed) || (await daysBelowZero(ctx, back, false)).length ? today : day;

  // Rule 77 of docs/stages/03/design.md. *Correct* says it again, with what to do, and is refused where that day is closed (rule 408).
  const brings = document.kind === 'receipt' || document.movement_type === 'receipt';
  const left = kind.goods && brings && proposed_date !== day ? await leftSince(ctx, { source_object: object, source_record: id, day }) : [];
  // ⛔ Not the closings of accounts, which a stock manager may not read: stock is closed at least as far (rule 87).
  const refused = Boolean(closed && day <= closed);

  // On whatever shelf: the goods may have been put there since.
  const goods = [...new Set(moved.map(groupKey))];
  const counted = balances.filter((one) => one.last_counted_at && goods.includes(groupKey(one)) && dayOf(ctx, one.last_counted_at) >= day)
    .sort((a, b) => goods.indexOf(groupKey(a)) - goods.indexOf(groupKey(b)));
  const names = await namesOf(ctx, counted);
  const counts = await byId(ctx, 'erp_stock_count', counted.map(({ last_stocktake }) => last_stocktake), ['count_number']);
  const listed = names.map(({ item, batch, warehouse }, i) => `${item}${batch ? ` (${batch})` : ''} @ ${warehouse} (${counts.get(counted[i].last_stocktake!)?.count_number ?? ''})`);
  const some = (all: string[]) => (all.length ? all.slice(0, 10).join(', ') + (all.length > 10 ? ', …' : '') : null);
  ctx.result = [{ document_object: object, document: id, proposed_date, left_since: refused ? null : some(left), left_since_closed: refused ? some(left) : null, counted: some(listed) }];
};
