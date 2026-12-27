import type { AppFieldName, AppObjectName, AppRecord, AppWhere, BodyApi } from '@objectstack/spec/data';
import type { PlanInput } from '../../planning/calculate.js';
import type { askedQuantity as AskedQuantity } from '../quantities.js';

/** What the reading takes from src/logic/quantities.ts and src/logic/days.ts, or from the texts that are the same. */
export interface ReadingUses {
  api: BodyApi;
  whole(quantity: unknown): number;
  askedQuantity: typeof AskedQuantity;
  /** The day of a moment where the company is. */
  dayOf(moment: string): string;
}
export type Refused = [key: string, params?: Record<string, string>];
/** With `only`, at most 500 ids of items: what planning these alone takes in (rule 264). */
export type ReadInput = (today: string, alive: () => Promise<unknown>, only?: string[]) => Promise<{ input: PlanInput; refused?: undefined } | { input?: undefined; refused: Refused }>;

/**
 * Rules 252 to 256 of docs/stages/05/design.md: `readInput(today, alive)` reads what the calculation takes in, in pages, and answers `{ input }`, or `{ refused }`: the key and the
 * params of the sentence that says why nothing can be planned. The shape is `PlanInput` in src/planning/calculate.ts. A row may carry more than the calculation asks for, and that comes along for
 * whoever writes the plan: the preferred supplier of an item, and the head of the document that a line belongs to (`WITH_ITS_HEAD` in src/planning/run/writing.ts).
 *
 * The job of the run is still a text, because a function cannot ask for the memory it needs (src/planning/run/reading.ts makes the text out of this). ⛔ So nothing outside of the function can be used in
 * it, except types and what it is given.
 *
 * - **What moves on while it reads** is read in the order in which it moves: requests, purchase orders, work orders, stock, and what needs them last. Goods that arrive meanwhile are then
 *   counted twice rather than not at all, and nothing is suggested that is there. The next run has it right (rule 253).
 * - ⛔ **No condition on another record**, such as the status of the order of a line: for a job the platform may look for those records first, and that ends at a thousand. What has to be asked
 *   of the head is asked with the heads, 500 at a time.
 * - Rows about items that are planned by level are read, let go at once, and not counted.
 * - **For some items alone** (`only`) it reads the rows about these, the open suggestions to make that need them with the lines that say how much, and the items that the bills reach from these down.
 */
export function reading({ api, whole, askedQuantity, dayOf }: ReadingUses): ReadInput {
  const MOST_ITEMS = 30_000;
  const MOST_ROWS = 200_000;
  const TOO_MANY_ROWS = { refused: ['too_many_rows', { most: String(MOST_ROWS) }] as Refused };

  const dayText = (day: unknown) => (day === null || day === undefined || day === '' ? null : (day instanceof Date ? day.toISOString() : String(day)).slice(0, 10));
  const wholeOrNull = (quantity: unknown) => (quantity === null || quantity === undefined ? null : whole(quantity));
  const idOrNull = (id: unknown) => (id ? String(id) : null);

  return async (today, alive, only) => {
    /** Every row that fits and that `keep` keeps, 1,000 at a time in the order of the ids. */
    const readAll = async <O extends AppObjectName>(object: O, where: AppWhere<O>, fields: AppFieldName<O>[], keep: (row: AppRecord<O>) => boolean = () => true) => {
      const rows: AppRecord<O>[] = [];
      for (let last = ''; ;) {
        const query = { where: { ...where, id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], fields: ['id', ...fields], limit: 1000 };
        const page = (await api.object(object).find(query as never)) as AppRecord<O>[];
        for (const row of page) if (keep(row)) rows.push(row);
        if (page.length < 1000) return rows;
        last = page[page.length - 1].id;
        await alive();
      }
    };
    /** Those rows of which `field`, which is not the id, names one of these. */
    const readOf = async <O extends AppObjectName>(object: O, field: Exclude<AppFieldName<O>, 'id'>, ids: Iterable<string>, where: AppWhere<O>, fields: AppFieldName<O>[], keep?: (row: AppRecord<O>) => boolean) => {
      const all = [...new Set(ids)];
      const rows: AppRecord<O>[] = [];
      for (let i = 0; i < all.length; i += 500) {
        for (const row of await readAll(object, { ...where, [field]: { $in: all.slice(i, i + 500) } } as AppWhere<O>, fields, keep)) rows.push(row);
        await alive();
      }
      return rows;
    };
    /** Those with these ids, by id. */
    const byId = async <O extends AppObjectName>(object: O, ids: Iterable<string>, fields: AppFieldName<O>[]) => {
      const all = [...new Set(ids)];
      const rows = new Map<string, AppRecord<O>>();
      for (let i = 0; i < all.length; i += 500) {
        const query = { where: { id: { $in: all.slice(i, i + 500) } }, fields: ['id', ...fields], limit: 500 };
        for (const row of (await api.object(object).find(query as never)) as AppRecord<O>[]) rows.set(row.id, row);
        await alive();
      }
      return rows;
    };
    let counted = 0;
    /** Rule 262: "200,000 needs, supplies and bill lines that it reads". It stops at the first one too many. */
    const count = () => {
      if (++counted > MOST_ROWS) throw TOO_MANY_ROWS;
      return true;
    };
    const madeFor = (row: { sales_order_line?: string | null; work_order_material?: string | null }) => ({ for_sales_order_line: idOrNull(row.sales_order_line), for_material: idOrNull(row.work_order_material) });
    const enteredOn = (row: { created_at?: unknown }) => dayOf(row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at));

    // Rule 252: "a place named after an inactive one is not planned, and neither is anything without a main warehouse in Settings; the run says so."
    const settings = await api.object('erp_settings').findOne({ where: { key: 'settings' } });
    if (!settings?.main_warehouse) return { refused: ['no_main_warehouse'] };
    const warehouses = (await readAll('erp_warehouse', {}, ['code', 'active', 'planned', 'planned_with'])).map((warehouse) => ({
      ...warehouse, active: warehouse.active !== false, planned: (warehouse.planned ?? 'with_main') as PlanInput['warehouses'][number]['planned'], planned_with: idOrNull(warehouse.planned_with),
    }));
    const main = warehouses.find(({ id }) => id === settings.main_warehouse)!;
    if (!main.active) return { refused: ['main_warehouse_inactive', { warehouse: main.code }] };

    const BILL = ['item', 'base_unit', 'makes'] as const;
    const BILL_LINE = ['bill', 'line_number', 'item', 'base_quantity', 'waste_percent'] as const;
    const ITEM = ['code', 'active', 'base_unit', 'decimals', 'get_it_by', 'days_to_get_it', 'smallest_order', 'in_multiples_of', 'days_together', 'preferred_supplier'] as const;
    const planItem = (item: AppRecord<'erp_item'>) => ({
      ...item, active: item.active !== false, get_it_by: item.get_it_by as 'buying' | 'making', decimals: Number(item.decimals), days_to_get_it: Number(item.days_to_get_it ?? 0),
      days_together: Number(item.days_together ?? 0), smallest_order: wholeOrNull(item.smallest_order), in_multiples_of: wholeOrNull(item.in_multiples_of),
    });

    /**
     * Rule 264: "with what the active bills say of the suggestions to make that are still open". Those of what is made from these items, and every item that the bills reach from these down: the days
     * through all levels ask for them.
     *
     * A screw can go into thousands of products, so of what is made from these items only the lines about these are read. The rest of those bills matters for one thing only: what is made from
     * itself is not planned. Whether anything there can be is told by the different materials of each level alone, and only then are those bills read whole as well.
     */
    const readAround = async (ids: string[]) => {
      const usedOn = await readAll('erp_bill_of_materials_line', { item: { $in: ids } }, [...BILL_LINE]);
      const usedBy = [...(await byId('erp_bill_of_materials', usedOn.map(({ bill }) => bill!), [...BILL, 'status'])).values()].filter(({ status }) => status === 'active');
      const standing = (await readOf('erp_suggestion', 'item', usedBy.map(({ item }) => item!), { status: 'open', kind: 'make' }, ['item', 'warehouse', 'quantity', 'start_on', 'minimum_only']))
        .map(({ item, warehouse, quantity, start_on, minimum_only }) => ({ item: item!, place: warehouse!, quantity: whole(quantity), start_on: dayText(start_on)!, minimum_only: Boolean(minimum_only) }));
      const planned = async (some: Iterable<string>) => [...(await byId('erp_item', some, [...ITEM, 'planned_by'])).values()].filter(({ planned_by }) => planned_by === 'need');
      const made = (some: AppRecord<'erp_item'>[]) => some.filter(({ get_it_by }) => get_it_by === 'making').map(({ id }) => id);

      const makers = await planned(standing.map(({ item }) => item));
      const madeOf = new Set(makers.map(({ id }) => id));
      const billsOfMakers = usedBy.filter(({ item }) => madeOf.has(item!));
      /** Whether the bills come to an end below them. In a ring they never do, and nobody makes anything on more levels than this. */
      const comesToAnEnd = async () => {
        const MOST_LEVELS = 20;
        let bills = billsOfMakers.map(({ id }) => id);
        for (let level = 0; bills.length; level++) {
          if (level === MOST_LEVELS) return false;
          const materials = new Set<string>();
          for (let i = 0; i < bills.length; i += 500) {
            const each = { where: { bill: { $in: bills.slice(i, i + 500) } }, groupBy: ['item' as const], aggregations: [{ function: 'count' as const, alias: 'lines' }] };
            for (const { item } of await api.object('erp_bill_of_materials_line').aggregate(each)) materials.add(item!);
          }
          bills = (await readOf('erp_bill_of_materials', 'item', made(await planned(materials)), { status: 'active' }, [])).map(({ id }) => id);
        }
        return true;
      };
      const linesAreEnough = await comesToAnEnd();

      const around = { standing, items: [] as AppRecord<'erp_item'>[], bills: [] as AppRecord<'erp_bill_of_materials'>[], lines: [] as AppRecord<'erp_bill_of_materials_line'>[] };
      // One by one: a call takes 65,534 arguments at most in the sandbox, and there can be more lines than that.
      const add = (items: typeof around.items, bills: typeof around.bills, lines: typeof around.lines) => {
        for (const item of items) around.items.push(item);
        for (const bill of bills) around.bills.push(bill);
        for (const line of lines) around.lines.push(line);
      };
      const seen = new Set<string>();
      for (let next = linesAreEnough ? ids : [...ids, ...madeOf]; next.length;) {
        const level = await planned(next);
        for (const id of next) seen.add(id);
        const bills = await readOf('erp_bill_of_materials', 'item', made(level), { status: 'active' }, [...BILL]);
        const lines = await readOf('erp_bill_of_materials_line', 'bill', bills.map(({ id }) => id), {}, [...BILL_LINE]);
        add(level, bills, lines);
        next = [...new Set(lines.map(({ item }) => item!))].filter((id) => !seen.has(id));
      }
      if (linesAreEnough) {
        const others = billsOfMakers.filter(({ item }) => !seen.has(item!));
        const theirs = new Set(others.map(({ id }) => id));
        add(makers.filter(({ id }) => !seen.has(id)), others, usedOn.filter(({ bill }) => theirs.has(bill!)));
      }
      return around;
    };

    // Rule 251: "An item planned by level is not calculated here". Rule 262: at most 30,000 that are.
    const around = only && (await readAround(only));
    const number = around ? 0 : await api.object('erp_item').count({ where: { planned_by: 'need' } });
    if (number > MOST_ITEMS) return { refused: ['too_many_items', { count: String(number), most: String(MOST_ITEMS) }] };
    const items = (around?.items ?? (await readAll('erp_item', { planned_by: 'need' }, [...ITEM]))).map(planItem);
    const ofThese = only ? { item: { $in: only } } : {};
    const itemOf = new Map(items.map((item) => [item.id, item]));
    const isPlanned = (row: { item?: string | null }) => Boolean(row.item && itemOf.has(row.item));
    const counts = (row: { item?: string | null }) => isPlanned(row) && count();

    /** Rule 255: how much each line of a draft asks for, also one that Confirm or Submit would refuse for its quantity, such as 2.5 pieces. A draft has no base quantity of its own yet. */
    const inTwo = (asked: bigint) => ({ quantity: Number(asked / 100000n), below: Number(asked % 100000n) });
    const ofDrafts = async <Line extends { id: string; line_number: number | null; quantity?: number | null; unit?: string | null; item?: string | null }>(lines: Line[]) => {
      const others = lines.filter(({ unit, item }) => unit && unit !== itemOf.get(item!)!.base_unit).map(({ item }) => item!);
      const units = new Map((await readOf('erp_item_unit', 'item', others, {}, ['item', 'unit', 'base_units_per_unit'])).map((one) => [`${one.item}|${one.unit}`, one]));
      return new Map(lines.map((line) => [line.id, inTwo(askedQuantity({ line_number: line.line_number, quantity: line.quantity, unit: line.unit }, itemOf.get(line.item!)!, units.get(`${line.item}|${line.unit}`)))]));
    };

    try {
      // Rule 255: "a line of a submitted request; of a draft request | open; base quantity | needed by, else the day it was entered + days to get it".
      // The drafts first: one that is submitted meanwhile is then there twice and not missing. It stays a draft in this plan.
      const REQUEST_LINE = ['purchase_request', 'line_number', 'item', 'warehouse', 'needed_by', 'sales_order_line', 'work_order_material', 'created_at'] as const;
      const draftRequests = (await readAll('erp_purchase_request', { status: 'draft' }, [])).map(({ id }) => id);
      const askedByDrafts = await readOf('erp_purchase_request_line', 'purchase_request', draftRequests, ofThese, [...REQUEST_LINE, 'quantity', 'unit'], counts);
      const onDraftRequests = await ofDrafts(askedByDrafts);
      // *Open* is zero unless the request is submitted.
      const asked = await readAll('erp_purchase_request_line', { ...ofThese, open_quantity: { $gt: 0 } }, [...REQUEST_LINE, 'open_quantity'], (line) => !onDraftRequests.has(line.id) && counts(line));
      const requests = await byId('erp_purchase_request', [...askedByDrafts, ...asked].map((line) => line.purchase_request!), ['request_number']);
      const requestLine = (line: (typeof asked)[number], submitted: boolean, quantity: { quantity: number; below?: number }) => ({
        id: line.id, purchase_request: line.purchase_request!, request_number: requests.get(line.purchase_request!)!.request_number!, line_number: Number(line.line_number), item: line.item!, warehouse: idOrNull(line.warehouse),
        submitted, ...quantity, needed_by: dayText(line.needed_by), entered_on: enteredOn(line), ...madeFor(line),
      });
      const purchase_request_lines = [...askedByDrafts.map((line) => requestLine(line, false, onDraftRequests.get(line.id)!)), ...asked.map((line) => requestLine(line, true, { quantity: whole(line.open_quantity) }))];

      // Rule 255: "a line of a live purchase order | open | expected on, else the later of today and the order date, + days to get it", and "a line that was never confirmed, of a purchase
      // order that is a draft or reopened | base quantity; of the lines that name one request line and bring its item into its planning place, taken by number, only what goes beyond what that line counts for in the
      // next row | expected on, else the day it was entered + days to get it". What goes beyond is worked out by the calculation. An order that was confirmed and is back in draft is live, and "a line
      // that was added to a purchase order since is one that was never confirmed".
      const ORDER_LINE = ['purchase_order', 'line_number', 'item', 'warehouse', 'expected_on', 'purchase_request_line', 'sales_order_line', 'work_order_material', 'created_at'] as const;
      const draftOrders = (await readAll('erp_purchase_order', { status: 'draft' }, [])).map(({ id }) => id);
      const onDrafts = await readOf('erp_purchase_order_line', 'purchase_order', draftOrders, { ...ofThese, confirmed: { $ne: true } }, [...ORDER_LINE, 'quantity', 'unit'], counts);
      const onDraftOrders = await ofDrafts(onDrafts);
      const onOrder = await readAll('erp_purchase_order_line', { ...ofThese, open_quantity: { $gt: 0 }, confirmed: true }, [...ORDER_LINE, 'open_quantity'], (line) => !onDraftOrders.has(line.id) && counts(line));
      const orders = await byId('erp_purchase_order', [...onDrafts, ...onOrder].map((line) => line.purchase_order!), ['order_number', 'order_date']);
      const orderLine = (line: (typeof onOrder)[number], confirmed: boolean, quantity: { quantity: number; below?: number }) => ({
        id: line.id, purchase_order: line.purchase_order!, order_number: orders.get(line.purchase_order!)!.order_number!, line_number: Number(line.line_number), item: line.item!, warehouse: idOrNull(line.warehouse),
        confirmed, ...quantity, expected_on: dayText(line.expected_on), order_date: dayText(orders.get(line.purchase_order!)!.order_date)!, entered_on: enteredOn(line),
        request_line: idOrNull(line.purchase_request_line), ...madeFor(line),
      });
      const purchase_order_lines = [...onDrafts.map((line) => orderLine(line, false, onDraftOrders.get(line.id)!)), ...onOrder.map((line) => orderLine(line, true, { quantity: whole(line.open_quantity) }))];

      // Rule 255: "a live work order; one that was never released | open; quantity | due on, else start on + days to get it, else ...". Live is one that is released, or that was and is back in
      // draft to be changed (docs/stages/04/design.md, *Words used here*).
      const WORK_ORDER = [
        'order_number', 'status', 'first_released_at', 'product', 'product_warehouse', 'quantity', 'open_quantity', 'start_on', 'due_on', 'sales_order_line', 'work_order_material', 'created_at',
      ] as const;
      const theOrders = await readAll('erp_work_order', { status: { $in: ['draft', 'released'] }, ...(only ? { product: { $in: only } } : {}) }, [...WORK_ORDER]);

      // Rule 255: "usable stock (rule 24)", which is what is on hand less what waits for inspection and what is held, of the batches that have not expired and are not blocked (rule 204 of
      // docs/stages/06-quality/design.md). "A batch that expires later counts as long as it is usable today."
      const balances = await readAll('erp_stock_balance', { ...ofThese, on_hand: { $gt: 0 } }, ['item', 'warehouse', 'batch', 'on_hand', 'waiting', 'held'], isPlanned);
      const batches = await byId('erp_batch', balances.map(({ batch }) => batch!).filter(Boolean), ['expires_on', 'blocked_since']);
      const canBeUsed = (id: string) => {
        const { expires_on, blocked_since } = batches.get(id)!;
        return !blocked_since && !(expires_on && dayText(expires_on)! < today);
      };
      const stock = balances.filter(({ batch }) => !batch || canBeUsed(batch)).map(({ item, warehouse, on_hand, waiting, held }) => ({
        item: item!, warehouse: warehouse!, usable: whole(on_hand) - whole(waiting ?? 0) - whole(held ?? 0),
      }));

      // Rule 254: "a material of a live work order | still needed", "a material of a work order that was never released | planned", with "start on, else due on less the product's days to get it,
      // else today". "A material that names no warehouse yet is needed where the product goes." "What is reserved for a line or a material is covered already."
      if (only) {
        // Orders for other items need them too. *Still needed* is zero on one that was never released, and on one that is finished or cancelled.
        const drafts = await readAll('erp_work_order', { status: 'draft', first_released_at: null }, [...WORK_ORDER]);
        const needing = await readAll('erp_work_order_material', { ...ofThese, still_needed_quantity: { $gt: 0 } }, ['work_order']);
        const others = [...drafts, ...(await byId('erp_work_order', needing.map(({ work_order }) => work_order!), [...WORK_ORDER])).values()].filter(({ status }) => status === 'draft' || status === 'released');
        const there = new Set(theOrders.map(({ id }) => id));
        for (const order of others) if (!there.has(order.id) && there.add(order.id)) theOrders.push(order);
      }
      const isLive = new Map(theOrders.map(({ id, status, first_released_at }) => [id, status === 'released' || Boolean(first_released_at)]));
      const materialsOf = (live: boolean) => readOf('erp_work_order_material', 'work_order', theOrders.map(({ id }) => id).filter((id) => isLive.get(id) === live),
        { ...ofThese, ...(live ? { still_needed_quantity: { $gt: 0 } } : { planned_quantity: { $gt: 0 } }) }, ['work_order', 'line_number', 'item', 'warehouse', 'still_needed_quantity', 'planned_quantity', 'reserved_quantity'], counts);
      const work_order_materials = [...(await materialsOf(true)), ...(await materialsOf(false))].map((material) => ({
        id: material.id, work_order: material.work_order!, line_number: Number(material.line_number), item: material.item!, warehouse: idOrNull(material.warehouse),
        quantity: whole(isLive.get(material.work_order!) ? material.still_needed_quantity : material.planned_quantity), reserved: whole(material.reserved_quantity ?? 0),
      }));
      // One without anything planned by need is nothing to the plan. The product of one with such a material may be planned by level.
      const withMaterials = new Set(work_order_materials.map(({ work_order }) => work_order));
      const counting = theOrders.filter(({ id, product }) => ((only ? only.includes(product!) : itemOf.has(product!)) || withMaterials.has(id)) && count());
      const products = await byId('erp_item', counting.map(({ product }) => product!).filter((id) => !itemOf.has(id)), ['days_to_get_it']);
      const work_orders = counting.map((order) => ({
        id: order.id, order_number: order.order_number!, product: order.product!, product_days: Number((itemOf.get(order.product!) ?? products.get(order.product!))?.days_to_get_it ?? 0),
        product_warehouse: idOrNull(order.product_warehouse), released: isLive.get(order.id)!, quantity: whole(isLive.get(order.id) ? order.open_quantity : order.quantity),
        start_on: dayText(order.start_on), due_on: dayText(order.due_on), entered_on: enteredOn(order), ...madeFor(order),
      }));

      // Rule 254: "a line of a live sales order | open | promised on, else wanted on, else today. A sales order that was never confirmed is no need", and *open* is zero on it.
      const sold = await readAll('erp_sales_order_line', { ...ofThese, open_quantity: { $gt: 0 } }, [
        'sales_order', 'customer', 'line_number', 'item', 'warehouse', 'open_quantity', 'reserved_quantity', 'promised_on', 'wanted_on',
      ], counts);
      const salesOrders = await byId('erp_sales_order', sold.map((line) => line.sales_order!), ['order_number']);
      const sales_order_lines = sold.map((line) => ({
        id: line.id, sales_order: line.sales_order!, customer: line.customer!, order_number: salesOrders.get(line.sales_order!)!.order_number!, line_number: Number(line.line_number), item: line.item!,
        warehouse: idOrNull(line.warehouse), open: whole(line.open_quantity), reserved: whole(line.reserved_quantity ?? 0), promised_on: dayText(line.promised_on), wanted_on: dayText(line.wanted_on),
      }));

      // Rule 254: "a material of a suggestion to make | rule 105 with the suggestion's quantity and the active bill", and "the minimum, added up over the place's levels of active warehouses".
      const bills = (around?.bills ?? (await readAll('erp_bill_of_materials', { status: 'active' }, [...BILL], isPlanned))).map((bill) => ({ id: bill.id, item: bill.item!, base_unit: bill.base_unit!, makes: whole(bill.makes) }));
      const bill_lines = (around?.lines ?? (await readOf('erp_bill_of_materials_line', 'bill', bills.map(({ id }) => id), {}, [...BILL_LINE], count))).map((line) => ({
        bill: line.bill!, line_number: Number(line.line_number), item: line.item!, base_quantity: whole(line.base_quantity), waste_percent: line.waste_percent === null || line.waste_percent === undefined ? null : Number(line.waste_percent),
      }));
      const minimums = (await readAll('erp_reorder_level', { ...ofThese, minimum: { $gt: 0 } }, ['item', 'warehouse', 'minimum'], isPlanned)).map(({ item, warehouse, minimum }) => ({ item: item!, warehouse: warehouse!, minimum: whole(minimum) }));

      return {
        input: {
          today,
          settings: {
            main_warehouse: main.id,
            too_early_days: settings.too_early_days === null || settings.too_early_days === undefined ? null : Number(settings.too_early_days),
            less_needed_percent: Number(settings.less_needed_percent ?? 0),
          },
          warehouses, items, bills, bill_lines, minimums, stock, sales_order_lines, purchase_order_lines, purchase_request_lines, work_orders, work_order_materials,
          ...(around && { only, standing: around.standing }),
        } as PlanInput,
      };
    } catch (error) {
      if (error === TOO_MANY_ROWS) return TOO_MANY_ROWS;
      throw error;
    }
  };
}
