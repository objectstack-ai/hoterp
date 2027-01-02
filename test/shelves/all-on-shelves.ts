import assert from 'node:assert/strict';
import type { Answer } from '../kit/app';

type Row = Record<string, any>;
type Rows = (object: string, where?: Row) => Promise<Row[]>;
interface Engine {
  insert(object: string, values: Row, options: object): Promise<Row>;
  update(object: string, values: Row, options: object): Promise<unknown>;
  delete(object: string, options: object): Promise<unknown>;
}

/**
 * `ALL_ON_SHELVES=1` runs a test of stages 1 to 6 once more with every piece of goods on a shelf: docs/stages/07/design.md, part 7E, *For the test kit*. The test itself says nothing of it. Every warehouse
 * gets one shelf, which is the usual one of every item, and a line without a shelf gets it before the button that posts its document: what a clerk would name. So quantities and values have to be the
 * same as in the first run.
 */
export const ALL_ON_SHELVES = process.env.ALL_ON_SHELVES === '1';

/** The code of every shelf of the kit. No test has it, so a message is read without it. */
const SHELF = 'KIT-1';
const said = (text: string) => text.replaceAll(` (${SHELF})`, '').replaceAll(`, ${SHELF})`, ')').replaceAll(` ${SHELF}`, '');
/** A row that says under the one of its warehouse what lies there on the shelf. */
const isOfShelf = (row: unknown) => Boolean(row) && typeof row === 'object' && Object.values(row as Row).some((value) => typeof value === 'string' && value.endsWith(` ${SHELF}`));
const system = { context: { isSystem: true } };
/** The buttons that post, with the lines of their documents. *Fill in Batches* of a conversion beside them: it would split a line over what is on the shelf and the rest, which the first run has in one line. */
const POSTS: Record<string, { object: string; document: string; warehouse: string }> = {
  erp_post_movement: { object: 'erp_stock_movement', document: 'stock_movement', warehouse: 'from_warehouse' },
  erp_post_delivery: { object: 'erp_delivery', document: 'delivery', warehouse: 'warehouse' },
  erp_post_receipt: { object: 'erp_purchase_receipt', document: 'purchase_receipt', warehouse: 'warehouse' },
  erp_post_conversion: { object: 'erp_conversion', document: 'conversion', warehouse: 'warehouse' },
  erp_fill_in_conversion_batches: { object: 'erp_conversion', document: 'conversion', warehouse: 'warehouse' },
  erp_post_material_issue: { object: 'erp_material_issue', document: 'material_issue', warehouse: 'warehouse' },
};

export const allOnShelves = (engine: Engine, rows: Rows) => {
  const shelves = new Map<string, { id: string; place: string }>();
  const usual = new Set<string>();
  /** The demo company has shelves of its own, with its goods on them. Its tests run as they are. */
  let demo: boolean | undefined;
  /** The shelf of every warehouse, and the usual one of every item there. Asked for before every button, because a test makes items too. */
  const setUp = async () => {
    demo ??= (await rows('erp_shelf')).length > 0;
    if (demo) return;
    const warehouses = await rows('erp_warehouse');
    for (const { id, organization_id } of warehouses.filter((row) => !shelves.has(row.id) && row.active !== false)) {
      const made = await engine.insert('erp_shelf', { warehouse: id, code: SHELF, active: true, organization_id }, system);
      shelves.set(id, (await rows('erp_shelf', { id: made.id }))[0] as { id: string; place: string });
    }
    for (const item of (await rows('erp_item')).filter(({ kind }) => kind !== 'service'))
      for (const { id: warehouse, organization_id } of warehouses.filter(({ id }) => shelves.has(id) && !usual.has(`${item.id}|${id}`))) {
        await engine.insert('erp_usual_shelf', { item: item.id, warehouse, shelf: shelves.get(warehouse)!.id, organization_id }, system);
        usual.add(`${item.id}|${warehouse}`);
      }
  };
  const fill = async ({ object, document, warehouse: from }: (typeof POSTS)[string], id: string) => {
    const [head] = await rows(object, { id });
    if (!head || head.status !== 'draft') return;
    const services = new Set((await rows('erp_item')).filter(({ kind }) => kind === 'service').map((item) => item.id));
    // What comes from somewhere else goes to one warehouse. A line of outside work brings nothing in by itself.
    const [out, onto] = object === 'erp_stock_movement' ? [head.from_warehouse ?? head.to_warehouse, head.from_warehouse && head.to_warehouse] : [head[from], null];
    for (const line of await rows(`${object}_line`, { [document]: id })) {
      if (!line.item || line.hold || services.has(line.item) || line.work_order_operation || line.operation) continue;
      const shelf = line.shelf ? null : shelves.get(out);
      const to = line.to_shelf || !onto ? null : shelves.get(onto);
      if (shelf || to)
        await engine.update(`${object}_line`, { id: line.id, ...(shelf ? { shelf: shelf.id, shelf_place: shelf.place } : {}), ...(to ? { to_shelf: to.id } : {}) }, system);
    }
  };
  return {
    /** Before a call of the test: what somebody in a warehouse with shelves would have done as well. */
    async before(method: string, path: string, body: any) {
      // A warehouse with shelves is not deleted. The test does not know of this one.
      const [, warehouse] = (method === 'DELETE' && /^\/data\/erp_warehouse\/(.+)$/.exec(path)) || [];
      if (warehouse && shelves.has(warehouse)) {
        await engine.delete('erp_shelf', { where: { id: shelves.get(warehouse)!.id }, ...system });
        shelves.delete(warehouse);
      }
      if (method !== 'POST') return body;
      if (path === '/data/erp_stock_count_line' && body?.stocktake && body.shelf === undefined) {
        await setUp();
        const [count] = await rows('erp_stock_count', { id: body.stocktake });
        const shelf = shelves.get(count?.warehouse);
        return shelf ? { ...body, shelf: shelf.id } : body;
      }
      if (!path.startsWith('/actions/')) return body;
      await setUp();
      if (demo) return body;
      const [, , , action, id] = path.split('/');
      if (POSTS[action] && id) await fill(POSTS[action], id);
      if (action !== 'erp_probe_posting') return body;
      const posting = JSON.parse(body.params.posting);
      const placed = posting.rows.map((row: Row) => ('shelf' in row || 'up_to' in row ? row : { ...row, shelf: shelves.get(row.warehouse)?.id ?? null }));
      return { ...body, params: { ...body.params, posting: JSON.stringify({ ...posting, rows: placed }) } };
    },
    /** After a button: what came back to a hold of which nothing was left is *not on a shelf* (rule 389), and somebody puts it back with *Move*. */
    async after(path: string, move: (path: string, shelf: string) => Promise<Answer>) {
      if (!path.startsWith('/actions/') || demo) return;
      for (const { id, warehouse, hold_number } of (await rows('erp_hold', { status: 'open' })).filter((hold) => hold.kind === 'goods' && !hold.shelf && shelves.has(hold.warehouse))) {
        const { ok, message } = await move(`/actions/erp_hold/erp_move_held_goods/${id}`, shelves.get(warehouse)!.id);
        assert.ok(ok, `${hold_number}: ${message}`);
      }
    },
    /** What a button or a refusal says, without the shelf. */
    answered(path: string, answer: Answer): Answer {
      if (demo) return answer;
      const texts = (data: unknown) => (path.startsWith('/actions/') && data && typeof data === 'object' && !Array.isArray(data) ? Object.fromEntries(Object.entries(data).map(([key, value]) => [key, typeof value === 'string' ? said(value) : Array.isArray(value) ? value.filter((row) => !isOfShelf(row)) : value])) : data);
      return { ...answer, ...(answer.data ? { data: texts(answer.data) as Answer['data'] } : {}), ...(answer.message ? { message: said(answer.message) } : {}) };
    },
    /** What is stored as a test of the first run reads it: without what `after` moved, and without a row of on hand that is only the lock of an item beside those of its shelves. */
    async rows(object: string, where?: Row) {
      const found = await rows(object, where);
      if (demo) return found;
      if (object === 'erp_stock_ledger') return found.filter(({ reason, source_object }) => reason !== 'moved_within' || source_object !== 'erp_hold');
      if (object !== 'erp_stock_balance' || !found.some(({ shelf }) => shelf)) return found;
      const place = ({ item, warehouse }: Row) => `${item}|${warehouse}`;
      const onShelves = new Set(found.filter(({ shelf, batch }) => shelf && !batch).map(place));
      return found.filter((row) => row.shelf || row.batch || Number(row.on_hand) || !onShelves.has(place(row)));
    },
    /** The shelf of a warehouse, for what a test writes beneath the app. */
    shelfIn: (warehouse: string) => shelves.get(warehouse)?.id ?? null,
    /** The shelves of the kit, and of `ids` those of a test, which `empty` takes away. */
    isOurs: (id: string) => [...shelves.values()].some((shelf) => shelf.id === id),
    /** Goods came onto the shelves: otherwise the second run is the first one again. */
    async allLieThere() {
      const loose = (await rows('erp_stock_balance')).filter(({ shelf, on_hand, warehouse }) => !shelf && Number(on_hand) && shelves.has(warehouse));
      assert.deepEqual(loose.map(({ item, batch, on_hand }) => ({ item, batch, on_hand: Number(on_hand) })), [], 'everything lies on a shelf');
    },
  };
};
