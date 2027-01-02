import assert from 'node:assert/strict';
import { bootStack } from '../kit/boot';
import config from '../fixtures/config';
import { bootCompany, runCompany, UNITS, type Company, type Role } from '../fixtures/stock-company';
import { startApp, type Answer, type User } from '../kit/app';
import { ALL_ON_SHELVES, allOnShelves } from '../shelves/all-on-shelves';

/** A line as the examples write it: item by code, the base unit when no unit is named. Other fields go to the record as they are. */
export interface LineOf {
  item?: string;
  batch?: string;
  quantity: number;
  unit?: string;
  [field: string]: unknown;
}
export interface MovementOf {
  type: 'receipt' | 'issue' | 'transfer';
  /** A receipt is a purchase and an issue a sale unless the example says otherwise. */
  reason?: string;
  from?: string;
  to?: string;
  date?: string;
  lines: LineOf[];
  /** Other fields of the movement. */
  [field: string]: unknown;
}
export interface OnHand {
  [place: string]: number;
}
/** Makes a call as someone, over HTTP. */
type Call = (as: Role | User, method: string, path: string, body?: unknown) => Promise<Answer>;
type Rows = (object: string, where?: Record<string, unknown>) => Promise<Record<string, any>[]>;

/**
 * The company of the examples, with what a test needs to say "receive 50 DESK into MAIN": codes instead of ids, and a clerk who does
 * the work unless someone else is named.
 */
export const stockroom = (company: Company, call: Call, rows: Rows) => {
  const ids: Record<string, string> = { ...company.items, ...company.warehouses, ...company.customers, ...company.suppliers };
  const codes = new Map(Object.entries(ids).map(([code, id]) => [id, code]));
  const know = (code: string, id: string) => {
    ids[code] = id;
    codes.set(id, code);
  };
  /** The shelves by their id. None in most examples. */
  const shelvesNow = async () => new Map((await rows('erp_shelf')).map((shelf) => [shelf.id as string, shelf]));
  /** A row of on hand or of the ledger: `DESK MAIN`, `GLUE L1 MAIN`, and `DESK MAIN A1` for what lies on a shelf. */
  const placeIn = (shelves: Map<string, Record<string, any>>) => ({ item, batch, warehouse, shelf }: Record<string, any>) =>
    [codeOf(item), codeOf(batch), codeOf(warehouse), shelf && !ALL_ON_SHELVES && (shelves.get(shelf)?.code ?? assert.fail(`No shelf is known for ${shelf}`))].filter(Boolean).join(' ');
  const idOf = (code: string) => ids[code] ?? assert.fail(`Nothing has the code ${code}`);
  const codeOf = (id: unknown) => (id == null ? null : (codes.get(String(id)) ?? assert.fail(`No code is known for ${id}`)));

  const create = async (as: Role | User, object: string, values: Record<string, unknown>): Promise<Record<string, any>> => {
    const answer = await call(as, 'POST', `/data/${object}`, values);
    if (!answer.ok) assert.fail(`create ${object}: ${answer.status} ${answer.code} ${answer.message}`);
    return answer.data.record ?? answer.data;
  };
  /** A batch by its number. Two items may have one of the same number, as when a conversion names both after itself: then it is known by its item too, `GLUE V0001`. */
  const batchOf = (batch: string, item?: string | null) => ids[`${item} ${batch}`] ?? idOf(batch);
  /** Before another story, in which other batches have these numbers. */
  const forgetBatches = () => { for (const code of Object.keys(ids)) if (code.includes(' ')) delete ids[code]; };
  const lineOf = (stock_movement: string, { item, batch, ...line }: LineOf) => ({
    stock_movement,
    ...(item === undefined ? {} : { item: idOf(item) }),
    ...(batch === undefined ? {} : { batch: batchOf(batch, item) }),
    ...line,
  });

  const room = {
    company,
    call,
    rows,
    create,
    know,
    idOf,
    batchOf,
    forgetBatches,
    codeOf,
    /** Saves a draft with its lines. Fails the test when it cannot be saved. */
    async draft({ type, reason, from, to, date, lines, ...others }: MovementOf, by: Role | User = 'clerk') {
      const movement = await create(by, 'erp_stock_movement', {
        movement_type: type,
        ...(type === 'transfer' ? {} : { reason: reason ?? (type === 'receipt' ? 'purchase' : 'sale') }),
        ...(from ? { from_warehouse: idOf(from) } : {}),
        ...(to ? { to_warehouse: idOf(to) } : {}),
        ...(date ? { movement_date: date } : {}),
        ...others,
      });
      const saved: string[] = [];
      for (const line of lines) {
        saved.push((await create(by, 'erp_stock_movement_line', lineOf(movement.id, line))).id);
      }
      return { id: movement.id as string, number: movement.movement_number as string, lines: saved };
    },
    addLine: (movement: string, line: LineOf, by: Role | User = 'clerk') =>
      call(by, 'POST', '/data/erp_stock_movement_line', lineOf(movement, line)),
    post: (movement: string, by: Role | User = 'clerk') =>
      call(by, 'POST', `/actions/erp_stock_movement/erp_post_movement/${movement}`, { params: {} }),
    /** Saves a draft and posts it. Answers what Post answered. */
    async move(movement: MovementOf, by: Role | User = 'clerk') {
      return room.post((await room.draft(movement, by)).id, by);
    },
    /** The same, and fails the test when it is refused: for what an example starts with. */
    async moved(movement: MovementOf, by: Role | User = 'manager') {
      const draft = await room.draft(movement, by);
      const answer = await room.post(draft.id, by);
      if (!answer.ok) assert.fail(`post: ${answer.status} ${answer.code} ${answer.message}`);
      return draft;
    },
    receive: (to: string, lines: LineOf[], others: Partial<MovementOf> = {}) => room.moved({ type: 'receipt', to, lines, ...others }),
    issue: (from: string, lines: LineOf[], others: Partial<MovementOf> = {}) => room.moved({ type: 'issue', from, lines, ...others }),
    async batch(item: string, batch_number: string, expires_on?: string) {
      know(batch_number, (await create('masterData', 'erp_batch', { item: idOf(item), batch_number, expires_on })).id);
    },
    editLine: (line: string, values: Record<string, unknown>, by: Role | User = 'clerk') =>
      call(by, 'PATCH', `/data/erp_stock_movement_line/${line}`, values),
    /** Changes what another unit of an item holds. */
    async unitHolds(item: string, unit: string, base_units_per_unit: number) {
      const [{ id }] = await rows('erp_item_unit', { item: idOf(item), unit });
      const answer = await call('masterData', 'PATCH', `/data/erp_item_unit/${id}`, { base_units_per_unit });
      assert.ok(answer.ok, answer.message);
    },
    closeThrough: (closed_through: string) => create('manager', 'erp_stock_closing', { closed_through }),
    status: async (movement: string) => (await rows('erp_stock_movement', { id: movement }))[0]?.status,
    /** What is on hand, as `{ 'DESK MAIN': 38, 'GLUE L1 MAIN': 5, 'DESK MAIN A1': 12 }`. Like the on-hand list, it leaves out what is at zero. */
    async onHand(): Promise<OnHand> {
      const balances = (await rows('erp_stock_balance')).filter(({ on_hand }) => Number(on_hand) !== 0);
      const place = placeIn(await shelvesNow());
      return Object.fromEntries(balances.map((row): [string, number] => [place(row), Number(row.on_hand)]).sort(([a], [b]) => (a < b ? -1 : 1)));
    },
    /** The ledger rows in the order they were posted, with quantities signed. */
    async ledger() {
      const found = await rows('erp_stock_ledger');
      return found
        .map((row) => ({ ...row, item: codeOf(row.item), warehouse: codeOf(row.warehouse), batch: codeOf(row.batch), quantity: Number(row.quantity) }) as Record<string, any>)
        .sort((a, b) => Number(new Date(a.posted_at)) - Number(new Date(b.posted_at)) || a.source_line_number - b.source_line_number || a.quantity - b.quantity);
    },
    /** What the ledger adds up to at the end of a day, written like `onHand`. */
    async stockOn(date: string): Promise<OnHand> {
      const stock: OnHand = {};
      for (const { item, batch, warehouse, quantity, ledger_date } of await room.ledger()) {
        const place = [item, batch, warehouse].filter(Boolean).join(' ');
        if (String(ledger_date).slice(0, 10) <= date) stock[place] = Math.round(((stock[place] ?? 0) + quantity) * 1e5) / 1e5;
      }
      return stock;
    },
    /** Goods marked to be counted again, each with the number of the count that is overtaken: `{ 'DESK MAIN': 'SC-000001' }` (rule 22a). */
    async toCountAgain(): Promise<Record<string, string>> {
      const counts = new Map((await rows('erp_stock_count')).map(({ id, count_number }) => [id, count_number]));
      const marked = (await rows('erp_stock_balance')).filter(({ count_again_since }) => count_again_since != null);
      const place = placeIn(await shelvesNow());
      return Object.fromEntries(marked.map((row) => [place(row), counts.get(row.last_stocktake)]));
    },
    quantities: async () => (await room.ledger()).map(({ quantity }) => quantity),
    /** AGENTS.md: after every test that posts, on-hand still equals the sum of the ledger. */
    async addsUp() {
      const sums: Record<string, number> = {};
      const place = placeIn(await shelvesNow());
      for (const row of await rows('erp_stock_ledger')) sums[place(row)] = Math.round(((sums[place(row)] ?? 0) + Number(row.quantity)) * 1e5) / 1e5;
      const left = Object.entries(sums).filter(([, sum]) => sum !== 0);
      assert.deepEqual(await room.onHand(), Object.fromEntries(left), 'on hand is the sum of the ledger');
      await room.codesAreRight();
      await room.shelvesAreRight();
    },
    /** *For the test kit* of part 7E of docs/stages/07/design.md: stock lies on used, lowest shelves of its own warehouse, and the place, the path and the full code of every shelf are those of rules 381 and 382. */
    async shelvesAreRight() {
      const shelves = await shelvesNow();
      const above = new Set([...shelves.values()].map(({ stands_in }) => stands_in));
      for (const { shelf, warehouse, on_hand } of await rows('erp_stock_balance')) {
        if (!shelf || !Number(on_hand)) continue;
        const { code, warehouse: its, used } = shelves.get(shelf)!;
        assert.deepEqual([its, above.has(shelf), Boolean(used)], [warehouse, false, true], `stock on ${code}: its warehouse, others in it, used`);
      }
      const codes = new Map((await rows('erp_warehouse')).map(({ id, code }) => [id, code]));
      const part = ({ walk_number, code }: Record<string, any>) => String(walk_number ?? 999_999).padStart(6, '0') + [...Array(code.length).keys()].map((i) => String(code.charCodeAt(i)).padStart(5, '0')).join('') + '00000';
      const way = (shelf: Record<string, any>): Record<string, any>[] => [...(shelf.stands_in ? way(shelves.get(shelf.stands_in)!) : []), shelf];
      for (const shelf of shelves.values())
        assert.deepEqual(
          [shelf.place, shelf.path, shelf.full_code], [way(shelf).map(part).join(''), way(shelf).map(({ code }) => code).join(' / '), `${codes.get(shelf.warehouse)} ${shelf.code}`], `place, path and full code of ${shelf.code}`,
        );
    },
    /** Balances and reorder levels hold a copy of their item's code to be sorted by. */
    async codesAreRight() {
      const items = new Map((await rows('erp_item')).map(({ id, code }) => [id, code]));
      for (const object of ['erp_stock_balance', 'erp_reorder_level'])
        for (const { item, item_code } of await rows(object)) assert.equal(item_code, items.get(item), `the item code on ${object}`);
    },
  };
  return room;
};
export type Stockroom = ReturnType<typeof stockroom>;

// Each before what it names. An inspection and a hold may name each other, so `empty` takes that away first.
// `erp_item_made_from` stays: what was made of what in another story must change nothing (rule 131 of docs/stages/04/design.md).
const EMPTIED = ['erp_sales_margin', 'erp_production_loss', 'erp_outside_cost', 'erp_work_order_cost', 'erp_goods_without_cost', 'erp_cost_entry_line', 'erp_cost_entry', 'erp_value_ledger', 'erp_item_cost', 'erp_purchase_order_cost', 'erp_accounts_closing', 'erp_conversion_line', 'erp_conversion', 'erp_material_issue_line', 'erp_purchase_receipt_line', 'erp_stock_movement_line', 'erp_hold_decision', 'erp_inspection_check', 'erp_hold', 'erp_inspection', 'erp_production_report_cost', 'erp_production_report', 'erp_material_issue', 'erp_work_order_material', 'erp_work_order_operation', 'erp_work_order', 'erp_bill_of_materials_line', 'erp_bill_of_materials_operation', 'erp_bill_of_materials', 'erp_work_center', 'erp_delivery_line', 'erp_delivery', 'erp_purchase_receipt', 'erp_purchase_order_line', 'erp_purchase_order', 'erp_purchase_request_line', 'erp_purchase_request', 'erp_sales_order_line', 'erp_sales_order', 'erp_blanket_sales_order_contract', 'erp_blanket_sales_order_line', 'erp_blanket_sales_order', 'erp_blanket_purchase_order_contract', 'erp_blanket_purchase_order_line', 'erp_blanket_purchase_order', 'erp_sales_price', 'erp_supplier_item', 'erp_customer_address', 'erp_stock_count_line', 'erp_stock_ledger', 'erp_stock_balance', 'erp_stock_count', 'erp_stock_movement', 'erp_stock_closing', 'erp_batch', 'erp_supplier', 'erp_customer'];

/** The stockroom in this process, on an empty database. A test may add to the app what only it needs, such as a permission set. */
export const openStockroom = async (app: Parameters<typeof bootStack>[0] = config) => {
  // Where a test switches scheduled work on, it starts a job itself. ⛔ Never let the clock do it too when the test runs over a full hour.
  const jobs = (app.jobs as typeof config.jobs)?.map((job) => ({ ...job, schedule: { type: 'interval' as const, intervalMs: 86_400_000 } }));
  const stack = await bootStack({ ...app, jobs } as typeof app);
  const company = await bootCompany(stack);
  const answerOf = async (response: Response): Promise<Answer> => {
    const json = await response.json().catch(() => ({}));
    if (response.ok && json.success !== false) return { ok: true, status: response.status, data: json.data ?? json };
    const error = typeof json.error === 'object' ? json.error : { code: json.code, message: json.message ?? json.error };
    return { ok: false, status: response.status, code: error.declaredCode ?? error.code, message: error.userMessage ?? error.message };
  };
  const inTables: Rows = async (object, where = {}) => (await stack.rows(object, where)) as Record<string, any>[];
  const shelved = ALL_ON_SHELVES ? allOnShelves(stack.kernel.getService<any>('objectql'), inTables) : null;
  const call: Call = async (as, method, path, body) => {
    const answer = await answerOf(await stack.apiAs(company.tokens[as as Role], method, path, shelved ? await shelved.before(method, path, body) : body));
    await shelved?.after(path, async (button, shelf) => answerOf(await stack.apiAs(company.tokens.manager, 'POST', button, { params: { shelf } })));
    return shelved ? shelved.answered(path, answer) : answer;
  };
  const rows: Rows = shelved ? shelved.rows : inTables;
  const room = stockroom(company, call, rows);
  /** Every example starts with empty stock and no closing. Nobody can delete these in the app, so the test does it beneath the app. */
  const empty = async (alsoKept: string[] = []) => {
    const engine = stack.kernel.getService<any>('objectql');
    // Those of the examples stay, as the items and the warehouses do.
    const kept = [...Object.values(company.customers), ...Object.values(company.suppliers), ...alsoKept];
    await engine.update('erp_inspection', { hold: null }, { where: { hold: { $ne: null } }, multi: true, context: { isSystem: true } });
    // One that is used stays in the app, and one with others in it is not deleted before them.
    await engine.update('erp_shelf', { used: false }, { where: { used: true }, multi: true, context: { isSystem: true } });
    for (const object of EMPTIED) await engine.delete(object, { where: { id: { $nin: kept } }, multi: true, context: { isSystem: true } });
    for (const { id } of (await rows('erp_shelf')).filter((shelf) => !shelved?.isOurs(shelf.id)).sort((a, b) => b.path.length - a.path.length)) await engine.delete('erp_shelf', { where: { id }, context: { isSystem: true } });
    // An example that changed the box has changed it for its own story only.
    await room.unitHolds('SCREW', UNITS.box, 200);
  };
  const addsUp = async () => {
    await room.addsUp();
    await shelved?.allLieThere();
  };
  return { ...room, addsUp, shelfIn: (warehouse: string) => shelved?.shelfIn(warehouse) ?? null, stack, tokens: company.tokens, empty, close: () => stack.stop() };
};

/** The stockroom in the built app on PostgreSQL, for what several people do at once. */
export const runStockroom = async (configFile = 'objectstack.config.ts') => {
  const app = await startApp(configFile);
  const company = await runCompany(app);
  const call: Call = (as, method, path, body) => (typeof as === 'string' ? company.users[as] : as).call(method, path, body);
  const rows: Rows = async (object, where = {}) => {
    const fields = Object.entries(where).map(([field, value]) => `"${field}" = '${value}'`);
    return app.database.query(`select * from "${object}"${fields.length ? ` where ${fields.join(' and ')}` : ''}`);
  };
  return { ...stockroom(company, call, rows), shelfIn: (() => null) as (warehouse: string) => string | null, app, users: company.users, close: () => app.stop() };
};

export { UNITS };
