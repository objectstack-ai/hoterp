import { inCoins } from '../amounts.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { firstBack, firstGone, isBehind, itemsOfDueOrders, lastPosted } from '../costs/waiting.js';
import { OPEN_ITEMS, type MoneySide } from '../money/open-items.js';
import { fromWhole, whole } from '../quantities.js';
import { byId, inChunks, rowsById } from '../records.js';
import type { KindName, Said } from '../../objects/kept-numbers.js';

/**
 * Rule 401 of docs/stages/07/design.md: works every kept number out from its source and puts the two beside each other. It writes nothing and holds nothing.
 *
 * Each family below answers for some records, `which`, a condition on an id: a page of the check, and one record alone when that is looked at once more or rebuilt. So the first look, the second one and *Rebuild* all
 * calculate in the same way. ⛔ Not with the functions that post: a mistake in one of those would be in both numbers. Only what an item is *behind* with is asked of the costing job (`isBehind`).
 */

/** What is looked at: a condition on the id of the record that a family goes by. */
export type Which = { $in: string[] } | { $gt: string; $lte?: string };
/** The organization that the check is for, as a condition. Empty in an installation without one. */
export type Own = { organization_id?: string };

/** One number, as it is kept and as its source gives it. */
export interface Looked {
  kind: KindName;
  /** The same for the same number in every check: the id of the record, and of a balance its item, warehouse, batch and shelf, because its row may be missing. */
  key: string;
  object: string;
  /** Null where there is no such record. */
  record: string | null;
  /** Whole hundred-thousandths, or coins of `currency`. Null where there is no record, or no row. */
  kept: bigint | null;
  worked_out: bigint | null;
  same: boolean;
  item?: string | null;
  warehouse?: string | null;
  batch?: string | null;
  shelf?: string | null;
  customer?: string | null;
  supplier?: string | null;
  unit?: string | null;
  currency?: string | null;
  /** Of a line of a document: what it and its rows say, only where they differ. */
  said?: { kept: Partial<Record<Said, string>>; worked_out: Partial<Record<Said, string>> | null };
}

const count = (quantity: unknown) => BigInt(whole(quantity ?? 0));
const ids = (rows: Row[], field: string) => [...new Set(rows.map((row) => row[field] as string | null).filter((id): id is string => Boolean(id)))];
/** All rows that fit, a thousand at a time. */
const every = async (ctx: Ctx, object: string, where: Record<string, unknown>, fields: string[]) => {
  const found: Row[] = [];
  for (let page: Row[] | undefined; !page || page.length === 1000; found.push(...page))
    page = (await rowsOf(ctx, object).find({
      where: { $and: [where, ...(page ? [{ id: { $gt: page[page.length - 1].id } }] : [])] }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
    })) as Row[];
  return found;
};
/** The sums of a field by some others. A quantity is added up by its unit, which `groupBy` therefore names. */
const sums = async (ctx: Ctx, object: string, where: Record<string, unknown>, groupBy: string[], field: string) =>
  (await rowsOf(ctx, object).aggregate({ where, groupBy, aggregations: [{ function: 'sum', field, alias: 'total' }] })) as (Record<string, any> & { total: number })[];
/** A Map that adds up. */
const adding = () => {
  const totals = new Map<string, bigint>();
  return { of: (key: string) => totals.get(key) ?? 0n, add: (key: string, some: bigint) => { totals.set(key, (totals.get(key) ?? 0n) + some); }, keys: () => totals.keys() };
};

// ---- On hand, waiting and held ----

const POSITIONS = ['on_hand', 'waiting', 'held'] as const;
interface LyingAt { item: string; warehouse: string; batch: string | null; shelf: string | null; unit: string | null }
export const placeKey = ({ item, warehouse, batch, shelf }: Record<string, any>) => `${item}|${warehouse}|${batch || '-'}${shelf ? `|${shelf}` : ''}`;
/** `which` are items. */
export const lookAtStock = async (ctx: Ctx, own: Own, item: Which): Promise<Looked[]> => {
  const by = ['item', 'warehouse', 'batch', 'shelf', 'unit'];
  const [on_hand, waiting, held] = [adding(), adding(), adding()];
  const places = new Map<string, LyingAt>();
  const take = (rows: Awaited<ReturnType<typeof sums>>, into: ReturnType<typeof adding>) => {
    for (const row of rows) {
      const key = placeKey(row);
      into.add(key, count(row.total));
      if (!places.has(key)) places.set(key, { item: row.item, warehouse: row.warehouse, batch: row.batch || null, shelf: row.shelf || null, unit: row.unit });
    }
  };
  take(await sums(ctx, 'erp_stock_ledger', { ...own, item }, by, 'quantity'), on_hand);
  take(await sums(ctx, 'erp_inspection', { ...own, item, warehouse: { $ne: null }, status: { $in: ['open', 'in_progress'] } }, by, 'quantity'), waiting);
  take(await sums(ctx, 'erp_hold', { ...own, item, warehouse: { $ne: null }, status: 'open' }, by, 'left_quantity'), held);
  const looked: Looked[] = [];
  const put = (place: LyingAt, balance: Row | null) => {
    const key = placeKey(place);
    const sources = { on_hand: on_hand.of(key), waiting: waiting.of(key), held: held.of(key) };
    // Goods that came and went have no balance row where somebody deleted it, and are not missed: there is nothing to keep.
    if (!balance && POSITIONS.every((kind) => sources[kind] === 0n)) return;
    for (const kind of POSITIONS) {
      const kept = balance ? count(balance[kind]) : null;
      looked.push({ kind, key, object: 'erp_stock_balance', record: balance?.id ?? null, kept, worked_out: sources[kind], same: kept === sources[kind], ...place });
    }
  };
  for (const balance of await every(ctx, 'erp_stock_balance', { ...own, item }, [...by, ...POSITIONS])) {
    put({ item: balance.item, warehouse: balance.warehouse, batch: balance.batch || null, shelf: balance.shelf || null, unit: balance.unit }, balance);
    places.delete(placeKey(balance));
  }
  for (const place of places.values()) put(place, null);
  return looked;
};

// ---- Lines of orders ----

const ORDERS = {
  sales: { line: 'erp_sales_order_line', goods: 'erp_delivery_line', document: 'delivery', bill_line: 'erp_sales_bill_line', bill: 'sales_bill', party: 'customer' },
  purchase: { line: 'erp_purchase_order_line', goods: 'erp_purchase_receipt_line', document: 'purchase_receipt', bill_line: 'erp_purchase_bill_line', bill: 'purchase_bill', party: 'supplier' },
} as const;
/** What the bills in force have of these goods lines, by the line: rules 56, 57 and 60 of docs/stages/03/design.md. */
const billed = async (ctx: Ctx, own: Own, side: MoneySide, field: 'order_line' | 'movement_line', which: Which) => {
  const { bill_line, bill } = ORDERS[side];
  const total = adding();
  for (const [kind, sign] of [[{ $in: ['bill', 'settled_outside'] }, 1n], ['credit', -1n]] as const)
    for (const row of await sums(ctx, bill_line, { ...own, [field]: which, price_only: { $ne: true }, [bill]: { status: 'posted', kind } }, [field, 'base_unit'], 'base_quantity')) total.add(row[field], sign * count(row.total));
  return total;
};
/** How many pieces of these receipt lines a decision has found bad later and nobody took back: rule 213 of docs/stages/06-quality/design.md. */
const scrappedSince = async (ctx: Ctx, own: Own, receiptLines: string[]) => {
  const scrapped = adding();
  for (const some of inChunks(receiptLines, 100)) {
    const reports = new Map((await every(ctx, 'erp_production_report', { ...own, receipt_line: { $in: some }, status: 'posted' }, ['receipt_line'])).map((report) => [report.id, report.receipt_line as string]));
    for (const part of inChunks([...reports.keys()], 100)) {
      const holds = new Map((await every(ctx, 'erp_hold', { ...own, source_record: { $in: part } }, ['source_record'])).map((hold) => [hold.id, hold.source_record as string]));
      for (const held of inChunks([...holds.keys()], 100))
        for (const { hold, quantity } of await every(ctx, 'erp_hold_decision', { ...own, hold: { $in: held }, decision: 'scrap', taken_back: { $ne: true } }, ['hold', 'quantity']))
          scrapped.add(reports.get(holds.get(hold)!)!, count(quantity));
    }
  }
  return scrapped;
};
/** `which` are lines of orders. */
export const lookAtOrderLines = async (ctx: Ctx, own: Own, side: MoneySide, which: Which): Promise<Looked[]> => {
  const { line: object, goods, document, party } = ORDERS[side];
  const lines = await every(ctx, object, { ...own, id: which }, [
    'item', 'warehouse', 'base_unit', party, 'delivered_quantity', 'returned_quantity', 'to_replace_quantity', 'billed_quantity', ...(side === 'purchase' ? ['work_order_operation', 'scrapped_is_paid'] : []),
  ]);
  const [delivered, returned, to_replace] = [adding(), adding(), adding()];
  const inForce = (kind: string) => ({ ...own, order_line: which, [document]: { status: 'posted', kind } });
  for (const row of await sums(ctx, goods, inForce(document === 'delivery' ? 'delivery' : 'receipt'), ['order_line', 'base_unit'], 'base_quantity')) delivered.add(row.order_line, count(row.total));
  for (const row of await sums(ctx, goods, inForce('return'), ['order_line', 'base_unit', 'replacement_wanted'], 'base_quantity')) {
    returned.add(row.order_line, count(row.total));
    if (row.replacement_wanted) to_replace.add(row.order_line, count(row.total));
  }
  // What a line of outside work keeps: rules 276 and 291 of docs/stages/05/design.md.
  const outside = new Map(lines.filter(({ work_order_operation }) => work_order_operation).map((line) => [line.id, line]));
  for (const some of inChunks([...outside.keys()], 100)) {
    const received = await every(ctx, goods, { ...inForce('receipt'), order_line: { $in: some } }, ['order_line', 'scrapped_quantity']);
    const since = await scrappedSince(ctx, own, received.filter(({ order_line }) => !outside.get(order_line)!.scrapped_is_paid).map(({ id }) => id));
    for (const { id, order_line, scrapped_quantity } of received) delivered.add(order_line, outside.get(order_line)!.scrapped_is_paid ? count(scrapped_quantity) : -since.of(id));
  }
  const bills = await billed(ctx, own, side, 'order_line', which);
  return lines.flatMap((line) => {
    const { id, item, warehouse, base_unit: unit, [party]: whose } = line;
    return ([['delivered', delivered], ['returned', returned], ['to_replace', to_replace], ['billed', bills]] as const).map(([kind, from]): Looked => {
      const [kept, worked_out] = [count(line[`${kind}_quantity`]), from.of(id)];
      return { kind, key: id, object, record: id, kept, worked_out, same: kept === worked_out, item, warehouse, unit, [party]: whose ?? null };
    });
  });
};

/** ⛔ Not *not zero*: the platform finds an empty one with that. */
export const SOMETHING_BILLED = { $or: [{ billed_quantity: { $gt: 0 } }, { billed_quantity: { $lt: 0 } }] };
/** *Billed* on the lines of movements without an order: of those that say something is billed, and of those that a bill has. `which` are lines of stock movements. Nearly all of these have neither, and are not read. */
export const lookAtMovementLines = async (ctx: Ctx, own: Own, which: Which): Promise<Looked[]> => {
  const [sold, bought] = [await billed(ctx, own, 'sales', 'movement_line', which), await billed(ctx, own, 'purchase', 'movement_line', which)];
  const fields = ['item', 'customer', 'supplier', 'billed_quantity'];
  const lines = await every(ctx, 'erp_stock_movement_line', { ...own, id: which, ...SOMETHING_BILLED }, fields);
  const there = new Set(lines.map(({ id }) => id));
  const others = [...new Set([...sold.keys(), ...bought.keys()])].filter((id) => !there.has(id));
  lines.push(...(await rowsById(ctx, 'erp_stock_movement_line', others, fields)).values());
  if (!lines.length) return [];
  const items = await byId(ctx, 'erp_item', ids(lines, 'item'), ['base_unit']);
  return lines.map(({ id, item, customer, supplier, billed_quantity }) => {
    const [kept, worked_out] = [count(billed_quantity), sold.of(id) + bought.of(id)];
    return { kind: 'billed', key: id, object: 'erp_stock_movement_line', record: id, kept, worked_out, same: kept === worked_out, item, unit: items.get(item)?.base_unit, customer: customer ?? null, supplier: supplier ?? null };
  });
};

// ---- Blanket orders ----

const BLANKETS = {
  sales: { object: 'erp_blanket_sales_order_line', line: 'erp_sales_order_line', party: 'customer' },
  purchase: { object: 'erp_blanket_purchase_order_line', line: 'erp_purchase_order_line', party: 'supplier' },
} as const;
/** What orders take of each line (rule 325): of an order line the blanket order line counts that it named when its order was last confirmed. `which` are lines of blanket orders. */
export const lookAtBlanketLines = async (ctx: Ctx, own: Own, side: MoneySide, which: Which): Promise<Looked[]> => {
  const { object, line, party } = BLANKETS[side];
  const taken = adding();
  for (const row of await sums(ctx, line, { ...own, confirmed_blanket_order_line: which }, ['confirmed_blanket_order_line', 'base_unit'], 'takes_quantity')) taken.add(row.confirmed_blanket_order_line, count(row.total));
  const lines = await every(ctx, object, { ...own, id: which }, ['item', 'base_unit', party, 'taken_quantity']);
  const there = new Set(lines.map(({ id }) => id));
  return [
    ...lines.map(({ id, item, base_unit: unit, taken_quantity, [party]: whose }): Looked => {
      const [kept, worked_out] = [count(taken_quantity), taken.of(id)];
      return { kind: 'taken', key: id, object, record: id, kept, worked_out, same: kept === worked_out, item, unit, [party]: whose ?? null };
    }),
    ...[...taken.keys()].filter((id) => !there.has(id) && taken.of(id)).map((id): Looked => ({ kind: 'taken', key: id, object, record: null, kept: null, worked_out: taken.of(id), same: false })),
  ];
};

// ---- Open items ----

/** `which` are receivables or payables. */
export const lookAtOpenItems = async (ctx: Ctx, own: Own, side: MoneySide, which: Which): Promise<Looked[]> => {
  const { party, item: object, link, entry } = OPEN_ITEMS[side];
  const items = await every(ctx, object, { ...own, id: which }, [party, 'kind', 'currency', 'open_amount', 'paid_amount', 'credited_amount', 'written_off_amount']);
  const currencies = new Map(items.map(({ id, currency }) => [id, currency as string]));
  const kinds = new Map(items.map(({ id, kind }) => [id, kind as string]));
  const [open, written_off, paid, credited] = [adding(), adding(), adding(), adding()];
  for (const row of await sums(ctx, entry, { ...own, [link]: which }, [link, 'kind', 'currency'], 'amount')) {
    const coins = inCoins(row.total, row.currency);
    open.add(row[link], coins);
    if (row.kind === 'written_off') written_off.add(row[link], -coins);
    // An open item is never deleted while it has entries. Where the database lost one all the same, its entries still say what was open.
    if (!currencies.has(row[link])) currencies.set(row[link], row.currency);
  }
  // Rule 401: paid where one of the two is money, credited otherwise, and nothing where one of them is a reversal.
  const matches = await every(ctx, entry, { ...own, [link]: which, kind: 'matched' }, [link, 'settled_with', 'amount', 'currency']);
  const others = await rowsById(ctx, object, matches.map(({ settled_with }) => settled_with).filter((id) => !kinds.has(id)), ['kind']);
  for (const match of matches) {
    const both = [kinds.get(match[link]), kinds.get(match.settled_with) ?? others.get(match.settled_with)?.kind];
    if (both.includes(undefined) || both.includes('reversal')) continue;
    (both.some((kind) => kind === 'payment' || kind === 'deposit') ? paid : credited).add(match[link], -inCoins(match.amount, match.currency));
  }
  const numbers = [['open_amount', open], ['paid', paid], ['credited', credited], ['written_off', written_off]] as const;
  const kept = new Set(items.map(({ id }) => id));
  return [
    ...items.flatMap((item) => numbers.map(([kind, from]): Looked => {
      const coins = inCoins(item[kind === 'open_amount' ? kind : `${kind}_amount`] ?? 0, item.currency);
      return { kind, key: item.id, object, record: item.id, kept: coins, worked_out: from.of(item.id), same: coins === from.of(item.id), currency: item.currency, [party]: item[party] };
    })),
    ...[...open.keys()].filter((id) => !kept.has(id)).map((id): Looked => ({ kind: 'open_amount', key: id, object, record: null, kept: null, worked_out: open.of(id), same: false, currency: currencies.get(id) })),
  ];
};

// ---- Costs ----

/** Of these items those whose cost says all that is posted, also by the work orders that make or use them. The costing job may not have been at the others yet, and nobody looks at them (rule 401). */
export const valuedItems = async (ctx: Ctx, own: Own, item: Which): Promise<Row[]> => {
  const costs = await every(ctx, 'erp_item_cost', { ...own, item }, ['item', 'unit', 'quantity', 'value', 'valued_through', 'cost_missing', 'orders_counted', 'returns_counted', 'orders_from']);
  if (!costs.length) return [];
  const last = await lastPosted(ctx, { ...own, item });
  const newest = costs.filter((cost) => cost.valued_through && cost.orders_from == null && !isBehind(cost as never, last.get(cost.item) ?? 0));
  const back = newest.some(({ orders_counted }) => !orders_counted) ? await firstBack(ctx, { ...own, item }) : new Map();
  const gone = await firstGone(ctx, newest.filter(({ returns_counted }) => !returns_counted).map((cost) => cost.item));
  const due = newest.length ? await itemsOfDueOrders(ctx, own, item) : new Set<string>();
  return newest.filter((cost) => !due.has(cost.item) && !(back.has(cost.item) && !cost.orders_counted) && !gone.has(cost.item));
};
/** `which` are items. `currency` is the company's own: without one nothing has a cost. */
export const lookAtCosts = async (ctx: Ctx, own: Own, item: Which, currency: string | null): Promise<Looked[]> => {
  const costs = currency ? await valuedItems(ctx, own, item) : [];
  if (!costs.length) return [];
  const [quantity, value] = [adding(), adding()];
  for (const row of await sums(ctx, 'erp_value_ledger', { ...own, item }, ['item', 'unit'], 'quantity')) quantity.add(row.item, count(row.total));
  for (const row of await sums(ctx, 'erp_value_ledger', { ...own, item }, ['item'], 'amount')) value.add(row.item, inCoins(row.total, currency));
  return costs.flatMap((cost): Looked[] => {
    const of = { key: cost.id, object: 'erp_item_cost', record: cost.id, item: cost.item };
    const [counted, worth] = [count(cost.quantity), inCoins(cost.value ?? 0, currency)];
    return [
      { ...of, kind: 'cost_quantity', kept: counted, worked_out: quantity.of(cost.item), same: counted === quantity.of(cost.item), unit: cost.unit },
      { ...of, kind: 'cost_value', kept: worth, worked_out: value.of(cost.item), same: worth === value.of(cost.item), currency },
    ];
  });
};

// ---- Lines of documents ----

/** The documents whose lines have rows in the stock ledger, one for one. */
export const DOCUMENTS = [
  { line: 'erp_stock_movement_line', document: 'erp_stock_movement', link: 'stock_movement', number: 'movement_number', warehouses: ['from_warehouse', 'to_warehouse'] },
  { line: 'erp_purchase_receipt_line', document: 'erp_purchase_receipt', link: 'purchase_receipt', number: 'receipt_number', warehouses: ['warehouse'] },
  { line: 'erp_delivery_line', document: 'erp_delivery', link: 'delivery', number: 'delivery_number', warehouses: ['warehouse'] },
  { line: 'erp_material_issue_line', document: 'erp_material_issue', link: 'material_issue', number: 'issue_number', warehouses: ['warehouse'] },
] as const;
export type DocumentWithRows = (typeof DOCUMENTS)[number];
const IN_LEDGER = { $in: ['posted', 'reversed', 'reversal'] };
/** What is read of a line. */
export const linesOf = ({ line, link }: DocumentWithRows) => [link, 'item', 'batch', 'base_quantity', ...(line === 'erp_purchase_receipt_line' ? ['order_line'] : [])];
/** Of which documents: with `since`, only of those that were posted from that moment on. */
export const inLedger = ({ link }: DocumentWithRows, since: string | null = null) => ({ [link]: { status: IN_LEDGER, ...(since && { posted_at: { $gte: since } }) } });
/** More rows than a page of lines has, unless something is very wrong. */
const MOST_ROWS = 10_000;
/** The rows of the ledger of these lines, by the line. All lines of a page lie between two ids, and one read by these is much faster than one that names a thousand. */
const rowsOfLines = async (ctx: Ctx, own: Own, document: string, lines: Row[], which: Which | null) => {
  const fields = ['source_line', 'item', 'batch', 'quantity', 'warehouse'];
  let found: Row[] | undefined;
  if (which) found = (await rowsOf(ctx, 'erp_stock_ledger').find({ where: { ...own, source_object: document, source_line: which }, fields: ['id', ...fields], limit: MOST_ROWS })) as Row[];
  if (!found || found.length === MOST_ROWS) {
    found = [];
    for (const some of inChunks(lines, 500)) found.push(...(await every(ctx, 'erp_stock_ledger', { ...own, source_line: { $in: some.map(({ id }) => id) } }, fields)));
  }
  const rows = new Map<string, Row[]>();
  for (const row of found) {
    const others = rows.get(row.source_line);
    if (others) others.push(row);
    else rows.set(row.source_line, [row]);
  }
  return rows;
};
/**
 * `which` are lines of documents of this kind, and `page` these lines where they were read already. A company has millions of these, and nearly all are as they should be: ⛔ so no more than a few comparisons for each of
 * those, and nothing is read for them that is only told of a difference.
 */
export const lookAtDocumentLines = async (ctx: Ctx, own: Own, of: DocumentWithRows, which: Which, page: Row[] | null = null, isWhole = false): Promise<Looked[]> => {
  const { line: object, document, link, warehouses } = of;
  const lines = page ?? (await every(ctx, object, { ...own, id: which, ...inLedger(of) }, linesOf(of)));
  if (!lines.length) return [];
  const heads = await rowsById(ctx, document, ids(lines, link), [...warehouses]);
  const rows = await rowsOfLines(ctx, own, document, lines, isWhole ? which : null);
  const looked: Looked[] = [];
  const others: Row[] = [];
  for (const line of lines) {
    const named = warehouses.map((field) => heads.get(line[link])?.[field] as string | null | undefined).filter(Boolean);
    const its = rows.get(line.id);
    const [row] = its ?? [];
    const isSame = its?.length === 1 && row.item === line.item && (row.batch || null) === (line.batch || null) && Math.abs(row.quantity) === Number(line.base_quantity)
      && named.length === 1 && named[0] === row.warehouse; // A transfer names two, which are the same one where goods only change their shelf, and has two rows.
    if (isSame) looked.push({ kind: 'document_line', key: line.id, object, record: line.id, kept: null, worked_out: null, same: true });
    else others.push(line);
  }
  if (others.length) looked.push(...(await closerAtLines(ctx, own, of, others, heads, rows)));
  return looked;
};
/** The same of the few lines that a single row does not say it of at once: a transfer has two, a service none, and some differ. */
const closerAtLines = async (ctx: Ctx, own: Own, { line: object, link, warehouses }: DocumentWithRows, lines: Row[], heads: Map<string, Row>, rows: Map<string, Row[]>): Promise<Looked[]> => {
  // Without rows: a service, and outside work, whose rows are those of its report.
  const without = lines.filter(({ id }) => !rows.has(id));
  const items = await byId(ctx, 'erp_item', ids(lines, 'item'), ['code', 'kind', 'base_unit']);
  const ordered = await rowsById(ctx, 'erp_purchase_order_line', without.map(({ order_line }) => order_line), ['work_order_operation']);
  const passed = new Set(without.filter(({ item, order_line }) => items.get(item)?.kind === 'service' || ordered.get(order_line)?.work_order_operation).map(({ id }) => id));
  const found = lines.filter(({ id }) => !passed.has(id)).map((line) => {
    const own_rows = rows.get(line.id) ?? [];
    const says = { item: line.item as string, batch: (line.batch || '') as string, quantity: count(line.base_quantity), warehouse: warehouses.map((field) => heads.get(line[link])?.[field]).filter(Boolean).sort().join('|') };
    // What goes out is below zero, and a transfer has one of each.
    const size = (row: Row) => { const quantity = count(row.quantity); return quantity < 0n ? -quantity : quantity; };
    const [first] = own_rows;
    const isEach = (field: 'item' | 'batch') => own_rows.every((row) => (row[field] || '') === (first[field] || ''));
    const other = (field: 'item' | 'batch', said: string) => (own_rows.find((row) => (row[field] || '') !== said)?.[field] || '') as string;
    const ledger = first && {
      item: isEach('item') ? first.item as string : other('item', says.item), batch: isEach('batch') ? (first.batch || '') as string : other('batch', says.batch),
      quantity: own_rows.map(size).find((quantity) => quantity !== says.quantity) ?? says.quantity, warehouse: own_rows.map(({ warehouse }) => warehouse as string).sort().join('|'),
    };
    return { line, says, ledger };
  });
  const differ = found.filter(({ says, ledger }) => !ledger || (Object.keys(says) as Said[]).some((field) => says[field] !== ledger[field]));
  const every_side = differ.flatMap(({ says, ledger }) => [says, ...(ledger ? [ledger] : [])]);
  const [names, batches, places] = [
    await byId(ctx, 'erp_item', every_side.map(({ item }) => item), ['code']), await byId(ctx, 'erp_batch', every_side.map(({ batch }) => batch), ['batch_number']),
    await byId(ctx, 'erp_warehouse', every_side.flatMap(({ warehouse }) => warehouse.split('|')), ['code']),
  ];
  const inWords = (side: (typeof every_side)[number]): Record<Said, string> => ({
    item: names.get(side.item)?.code ?? side.item, batch: side.batch && (batches.get(side.batch)?.batch_number ?? side.batch), quantity: String(fromWhole(Number(side.quantity))),
    warehouse: side.warehouse.split('|').map((id) => places.get(id)?.code ?? id).join(', '),
  });
  const wrong = new Set(differ);
  return found.map((one): Looked => {
    const { line, says, ledger } = one;
    const looked = { kind: 'document_line' as const, key: line.id, object, record: line.id, kept: says.quantity, worked_out: ledger ? ledger.quantity : null, same: !wrong.has(one), item: line.item, batch: line.batch || null, unit: items.get(line.item)?.base_unit };
    if (looked.same) return looked;
    const only = (side: typeof says) => Object.fromEntries(Object.entries(inWords(side)).filter(([field]) => !ledger || says[field as Said] !== ledger[field as Said])) as Partial<Record<Said, string>>;
    return { ...looked, said: { kept: only(says), worked_out: ledger ? only(ledger) : null } };
  });
};
