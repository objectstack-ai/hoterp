import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import config from '../../objectstack.config';
import { batches } from '../../src/data/batches';
import { masterData } from '../../src/data/master-data';
import { fillingIn } from '../batches/filling-in';
import { countroom } from '../counts/countroom';
import { day } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';
import { openStockroom } from '../movements/stockroom';
import { expectSameStock, type Stage } from '../movements/storyteller';
import { prices } from '../../src/data/orders/prices';
import { createModel, type Answer as InModel, type Movement } from '../oracle/model';
import { playTrade, type TradeStep } from '../oracle/trade-story';
import { goodsActs } from '../orders/goods/story-acts';
import { shareOut } from '../orders/reserving/share-out';
import { returnActs } from '../orders/returns/story-acts';
import { documentOf, orderActs, orderOf, trade } from '../orders/storyteller';
import { reversing } from '../reverse/reversing';
import { STORY, type Moved } from './maple-lane';
import type { OrderEvent } from './maple-lane-orders';

// The posted stock of the demo company is what the real actions write when the story of maple-lane.ts is played, which this test does.
// After a change of the story or of posting, `pnpm vitest run test/mixed/demo.test.ts -u` saves it anew.
// Delete the folder .objectstack to see it in the development server, which only adds rows that are missing.
const SAVED = '../../src/data/posted-stock.json';
const DAY = 86_400_000;
const STAFF = { clerk: 'Marcus Reyes', manager: 'Dana Whitfield', sales: 'Owen Castellano', purchasing: 'Greta Lindholm' };
const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
const recordsOf = (object: string) => [...masterData, ...batches, ...prices].filter((seed) => seed.object === object).flatMap(({ records }) => records) as Record<string, any>[];

describe('The story of Maple Lane Furniture', () => {
  let room: Awaited<ReturnType<typeof openStockroom>>;
  beforeAll(async () => {
    room = await openStockroom({ ...config, data: [staff, ...masterData, ...batches, ...prices] } as typeof config);
    for (const [object, code] of Object.entries({
      erp_item: 'code', erp_warehouse: 'code', erp_supplier: 'code', erp_customer: 'code', erp_batch: 'batch_number', erp_item_group: 'name', erp_customer_address: 'name',
    })) for (const row of await room.rows(object)) room.know(row[code], row.id);
    // The one item that is no longer made was still made when the story begins.
    await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('CHR-FLD')}`, { active: true });
  });
  afterAll(async () => {
    vi.useRealTimers();
    await room?.close();
  });

  it('two months at Maple Lane Furniture are in the app what the second calculation has, and are saved as the demo company', async () => {
    const midnight = Date.parse(day());
    vi.useFakeTimers({ toFake: ['Date'], now: midnight - 61 * DAY });
    const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);
    const model = createModel({ now: Date.now });
    const documents: Stage['documents'] = new Map();
    const { fill } = fillingIn(room);
    const { reverse, copy } = reversing(room);
    const counting = countroom(room);

    for (const { name } of recordsOf('erp_item_group')) model.saveGroup(name);
    const modelItem = (code: string, active = true) => {
      const { item_group, base_unit, decimals, batch_tracked, kind } = recordsOf('erp_item').find((item) => item.code === code)!;
      return model.saveItem({ code, group: item_group, unit: base_unit, decimals, batches: batch_tracked, kind, active });
    };
    for (const { code } of recordsOf('erp_item')) modelItem(code);
    for (const { item, unit, base_units_per_unit } of recordsOf('erp_item_unit')) model.saveUnit(item, unit, String(base_units_per_unit));
    for (const { code } of recordsOf('erp_warehouse')) model.saveWarehouse(code);
    for (const { batch_number, item, expires_on } of await room.rows('erp_batch'))
      model.saveBatch({ item: room.codeOf(item)!, number: batch_number, expires: String(expires_on).slice(0, 10) });

    for (const { code, currency } of recordsOf('erp_customer')) model.saveCustomer({ code, currency });
    for (const { code, currency } of recordsOf('erp_supplier')) model.saveSupplier({ code, currency });
    for (const { item, unit, currency, customer, valid_from, price } of recordsOf('erp_sales_price')) model.addSalesPrice({ item, unit, currency, customer, from: valid_from, price: String(price) });
    for (const { item, supplier, unit, currency, price } of recordsOf('erp_supplier_item')) model.saveSupplierItem({ item, supplier, unit, currency, price: price === undefined ? undefined : String(price) });

    const dated = (ago: number) => new Date(midnight - ago * DAY).toISOString().slice(0, 10);
    /** Both do it, and neither refuses. */
    const both = (inApp: Answer, inModel: InModel) => {
      expect(inApp, inApp.message).toMatchObject({ ok: true });
      expect(inModel).toEqual({ ok: true });
      return inApp;
    };
    const move = async ({ by = 'clerk', type, reason, from, to, supplier, customer, theirNumber, note, datedAgo, fillIn, lines }: Omit<Moved, 'ago' | 'at'>) => {
      const date = datedAgo === undefined ? new Date().toISOString().slice(0, 10) : dated(datedAgo);
      const { id, number } = await room.draft({
        type, reason, from, to, date, note, party_document_number: theirNumber,
        ...(supplier ? { supplier: room.idOf(supplier) } : {}), ...(customer ? { customer: room.idOf(customer) } : {}),
        lines: lines.map(([item, quantity, { unit, batch, cost } = {}]) => ({ item, quantity, unit, batch, unit_cost: cost })),
      }, by);
      documents.set(number, { id, whole: true });
      const movement: Movement = {
        id: number, type, reason: type === 'transfer' ? undefined : reason!.replaceAll('_', ' '), date, from, to,
        lines: lines.map(([item, quantity, { unit, batch } = {}]) => ({ item, quantity, unit, batch })),
      };
      expect(model.save(movement, [by])).toEqual({ ok: true });
      later(1 + Math.ceil(lines.length / 3));
      if (fillIn) both(await fill(id, by), model.fillBatches(number, [by]));
      both(await room.post(id, by), model.post(number, [by]));
      return { id, movement };
    };

    const stage: Stage = { room, documents, moments: [], unitOf: (code) => code };
    const acts = { ...orderActs, ...goodsActs, ...returnActs } as Record<string, (step: TradeStep, stage: Stage) => Promise<Answer>>;
    /** One step with an order or its goods, by both. */
    const step = async (what: TradeStep) => {
      both(await acts[what.do](what, stage), playTrade(model, what));
      later(2);
    };
    const others = async (object: string, id: string, by: 'sales' | 'purchasing' | 'clerk', { customer_address, ...values }: Record<string, unknown> = {}) =>
      expect(await room.call(by, 'PATCH', `/data/${object}/${id}`, { ...values, ...(customer_address ? { customer_address: room.idOf(String(customer_address)) } : {}) })).toMatchObject({ ok: true });
    const withOrders = async (event: OrderEvent) => {
      const date = dated(event.ago);
      if ('order' in event) {
        const { name, kind, partner, values, lines } = event.order;
        const by = kind === 'sales' ? 'sales' : 'purchasing';
        await step({ do: 'save order', by, order: {
          id: name, kind, partner, date,
          lines: lines.map(([item, quantity, { unit, price, discount, due, warehouse = 'WORKSHOP' } = {}]) => ({
            item, quantity: String(quantity), unit, warehouse: warehouse ?? undefined, price: price === undefined ? undefined : String(price),
            discount: discount === undefined ? undefined : String(discount), due: due === undefined ? undefined : dated(due),
          })),
        } });
        await others(`erp_${kind}_order`, orderOf(name).id, by, { warehouse: room.idOf('WORKSHOP'), ...values });
        await step({ do: 'confirm', order: name, by });
      } else if ('goods' in event) {
        const { name, kind, order, partner, values, lines } = event.goods;
        await step({ do: 'save document', by: 'clerk', document: {
          id: name, kind: kind === 'sales' ? 'delivery' : 'receipt', partner, date, warehouse: 'WORKSHOP',
          lines: lines.map(([orderLine, quantity, more]) => ({ order, orderLine, quantity: String(quantity), ...more })),
        } });
        await others(kind === 'sales' ? 'erp_delivery' : 'erp_purchase_receipt', documentOf(name).id, 'clerk', values);
        await step({ do: 'post document', document: name, by: 'clerk' });
      } else if ('back' in event) {
        const { name, of, warehouse, note, lines } = event.back;
        await step({ do: 'save return', by: 'clerk', back: { id: name, of, warehouse, date, lines: lines.map(([returns, quantity]) => ({ returns, quantity: String(quantity) })) } });
        await others('erp_delivery', documentOf(name).id, 'clerk', { note });
        await step({ do: 'post document', document: name, by: 'clerk' });
      } else await step({ do: 'close order', order: event.closes, by: 'sales' });
      await trade().same(stage, model);
    };

    const named = new Map<string, Awaited<ReturnType<typeof move>>>();
    for (const event of STORY) {
      const [hours, minutes] = event.at.split(':').map(Number);
      const moment = midnight - event.ago * DAY + (hours * 60 + minutes) * 60_000;
      expect(moment, `${event.ago} days ago at ${event.at} comes after what stands before it`).toBeGreaterThan(Date.now());
      vi.setSystemTime(moment);
      if ('order' in event || 'goods' in event || 'back' in event || 'closes' in event) await withOrders(event);
      else if ('type' in event) {
        const moved = await move(event);
        if (event.name) named.set(event.name, moved);
      } else if ('stopsMaking' in event) {
        const item = event.stopsMaking;
        both(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(item)}`, { active: false }), modelItem(item, false));
      } else if ('corrects' in event) {
        const { corrects, item, quantity } = event;
        const { id, movement } = named.get(corrects)!;
        const number = (await room.rows('erp_stock_movement', { id }))[0].movement_number;
        const reversal = (await reverse(id)).data;
        both({ ok: true, status: 200 }, model.reverse(number, reversal.movement_number, { by: ['manager'] }));
        documents.set(reversal.movement_number, { id: reversal.id, whole: true });
        later(2);
        const again = (await copy(id, 'manager')).data;
        const line = (await room.rows('erp_stock_movement_line', { stock_movement: again.id, item: room.idOf(item) }))[0];
        expect(await room.editLine(line.id, { quantity }, 'manager')).toMatchObject({ ok: true });
        const lines = movement.lines.map((line) => (line.item === item ? { ...line, quantity } : line));
        expect(model.save({ ...movement, id: again.movement_number, lines }, ['manager'])).toEqual({ ok: true });
        later(2);
        both(await room.post(again.id, 'manager'), model.post(again.movement_number, ['manager']));
        documents.set(again.movement_number, { id: again.id, whole: true });
      } else {
        const { counts: warehouse, group, note, found, meanwhile } = event;
        const { id, number } = await counting.startCount(warehouse, { item_group: room.idOf(group), note });
        documents.set(number, { id, whole: true });
        expect(model.startCount({ id: number, warehouse, group }, ['clerk'])).toEqual({ ok: true });
        both(await counting.load(id), model.loadStock(number, ['clerk']));
        expect(model.count(number).lines.map((line) => line.item)).toEqual(Object.keys(found));
        for (const [item, quantity] of Object.entries(found)) {
          later(6);
          await counting.enter(id, item, quantity);
          expect(model.enter(number, item, null, quantity, ['clerk'])).toEqual({ ok: true });
        }
        later(5);
        await move(meanwhile);
        later(20);
        both(await counting.postCount(id), model.postCount(number, ['manager']));
      }
      // The job of rule 43, which runs every ten minutes.
      await shareOut(room.stack.kernel);
      expect(model.shareOut()).toEqual({ ok: true });
    }
    expect(Date.now(), 'the story ends the day before yesterday').toBeLessThan(midnight - DAY);
    await expectSameStock(room, model, documents);
    await trade().same(stage, model);
    await expect(await saved(room, midnight)).toMatchFileSnapshot(SAVED);
  }, 300_000);
});

/** What the app has written, with days and moments counted back from today, codes instead of ids, and ids that are the same each time. */
const saved = async (room: Stage['room'], midnight: number) => {
  const ago = (moment: string) => Math.ceil((midnight - Date.parse(moment)) / DAY);
  const at = (moment: unknown) => `${ago(String(moment))} ${new Date(String(moment)).toISOString().slice(11, 19)}`;
  const date = (moment: unknown) => ago(String(moment).slice(0, 10));
  const names = new Map<string, string>();
  for (const [role, name] of Object.entries(STAFF)) names.set((await room.rows('sys_user', { email: `${role}@example.com` }))[0].id, name);
  const ids = new Map<string, string>();
  const idOf = (id: unknown) => (id == null ? undefined : (ids.get(String(id)) ?? expect.fail(`${id} is not saved`)));
  const code = (id: unknown) => room.codeOf(id) ?? undefined;
  const rowsOf = async (object: string, order: (row: Record<string, any>) => (string | number)[], idFor: (row: Record<string, any>, i: number) => string) => {
    const sorted = (await room.rows(object)).map((row) => ({ row, key: order(row) }))
      .sort((a, b) => a.key.map((part, i) => (part < b.key[i] ? -1 : part > b.key[i] ? 1 : 0)).find((sign) => sign !== 0) ?? 0).map(({ row }) => row);
    sorted.forEach((row, i) => ids.set(row.id, `maple_lane_${idFor(row, i)}`));
    return sorted;
  };
  const numberAsId = (number: string) => number.toLowerCase().replace('-', '_');
  const padded = (i: number) => String(i + 1).padStart(4, '0');

  const movements = await rowsOf('erp_stock_movement', (row) => [row.movement_number], (row) => numberAsId(row.movement_number));
  const counts = await rowsOf('erp_stock_count', (row) => [row.count_number], (row) => numberAsId(row.count_number));
  const lineOrder = (parent: string) => (row: Record<string, any>) => [idOf(row[parent])!, row.line_number];
  const lines = await rowsOf('erp_stock_movement_line', lineOrder('stock_movement'), (row) => `${idOf(row.stock_movement)!.slice(11)}_${row.line_number}`);
  const countLines = await rowsOf('erp_stock_count_line', lineOrder('stocktake'), (row) => `${idOf(row.stocktake)!.slice(11)}_${row.line_number}`);
  const ledger = await rowsOf('erp_stock_ledger', (row) => [Date.parse(row.posted_at), row.source_line_number, row.quantity], (_, i) => `ledger_${padded(i)}`);
  const balances = await rowsOf('erp_stock_balance', (row) => [code(row.warehouse)!, code(row.item)!, code(row.batch) ?? ''], (_, i) => `balance_${padded(i)}`);

  /** Orders and their goods, with every field of the object that holds something else than what it has by default. */
  const whole = async (object: string, order: Parameters<typeof rowsOf>[1], idFor: Parameters<typeof rowsOf>[2], by = false) => {
    const fields = Object.entries(config.objects!.find(({ name }) => name === object)!.fields).filter(([, { type }]) => type !== 'formula');
    const value = (field: (typeof fields)[number][1], stored: unknown) => {
      if (stored == null || stored === '' || ('defaultValue' in field && field.defaultValue === stored)) return undefined;
      if (field.type === 'date') return date(stored);
      if (field.type === 'datetime') return at(stored);
      if (field.type === 'master_detail' || field.type === 'lookup') return ids.has(String(stored)) ? idOf(stored) : code(stored);
      return stored;
    };
    return (await rowsOf(object, order, idFor)).map((row) => ({
      id: idOf(row.id), ...Object.fromEntries(fields.map(([name, field]) => [name, value(field, row[name])])), ...(by ? { created_at: at(row.created_at), created_by: names.get(row.created_by) } : {}),
    }) as Record<string, unknown>);
  };
  const documentsOf = async (object: string, number: string) => {
    const heads = await whole(object, (row) => [row[number]], (row) => numberAsId(row[number]), true);
    const parent = object.slice(4);
    return [heads, await whole(`${object}_line`, lineOrder(parent), (row) => `${idOf(row[parent])!.slice(11)}_${row.line_number}`)];
  };
  // A line of a purchase order may name one of a sales order.
  const [salesOrders, salesOrderLines] = await documentsOf('erp_sales_order', 'order_number');
  const [purchaseOrders, purchaseOrderLines] = await documentsOf('erp_purchase_order', 'order_number');
  const [receipts, receiptLines] = await documentsOf('erp_purchase_receipt', 'receipt_number');
  const [deliveries, deliveryLines] = await documentsOf('erp_delivery', 'delivery_number');

  const file = {
    movements: movements.map((row) => ({
      id: idOf(row.id), movement_number: row.movement_number, status: row.status, movement_type: row.movement_type, reason: row.reason,
      movement_date: date(row.movement_date), from_warehouse: code(row.from_warehouse), to_warehouse: code(row.to_warehouse), supplier: code(row.supplier),
      customer: code(row.customer), party_document_number: row.party_document_number, note: row.note, reverses: idOf(row.reverses),
      last_line_number: row.last_line_number, created_at: at(row.created_at), created_by: names.get(row.created_by),
    })),
    movementLines: lines.map((row) => ({
      id: idOf(row.id), stock_movement: idOf(row.stock_movement), line_number: row.line_number, item: code(row.item), batch: code(row.batch),
      quantity: row.quantity, unit: row.unit, base_units_per_unit: row.base_units_per_unit, base_quantity: row.base_quantity, unit_cost: row.unit_cost,
    })),
    counts: counts.map((row) => ({
      id: idOf(row.id), count_number: row.count_number, status: row.status, warehouse: code(row.warehouse), item_group: code(row.item_group),
      note: row.note, last_line_number: row.last_line_number, created_at: at(row.created_at), created_by: names.get(row.created_by),
    })),
    countLines: countLines.map((row) => ({
      id: idOf(row.id), stocktake: idOf(row.stocktake), line_number: row.line_number, item: code(row.item), batch: code(row.batch),
      counted_quantity: row.counted_quantity, counted_on: at(row.counted_on), system_quantity: row.system_quantity,
    })),
    ledger: ledger.map((row) => ({
      id: idOf(row.id), ledger_date: date(row.ledger_date), item: code(row.item), warehouse: code(row.warehouse), batch: code(row.batch),
      quantity: row.quantity, unit: row.unit, reason: row.reason, source_object: row.source_object, source_record: idOf(row.source_record),
      source_line: idOf(row.source_line), source_line_number: row.source_line_number, source_document_number: row.source_document_number,
      reverses: idOf(row.reverses), posted_by: names.get(row.posted_by), posted_at: at(row.posted_at),
    })),
    balances: balances.map((row) => ({
      id: idOf(row.id), item: code(row.item), item_code: row.item_code, warehouse: code(row.warehouse), batch: code(row.batch), on_hand: row.on_hand, unit: row.unit,
      last_counted_at: row.last_counted_at && at(row.last_counted_at), last_stocktake: idOf(row.last_stocktake),
    })),
    salesOrders, salesOrderLines, purchaseOrders, purchaseOrderLines, receipts, receiptLines, deliveries, deliveryLines,
  };
  const withoutEmpty = (_: string, value: unknown) => value ?? undefined;
  const list = ([name, rows]: [string, object[]]) => `"${name}": [\n${rows.map((row) => `  ${JSON.stringify(row, withoutEmpty)}`).join(',\n')}\n]`;
  return `{\n${Object.entries(file).map(list).join(',\n')}\n}\n`;
};

describe('The demo company as a development server loads it', () => {
  let room: Awaited<ReturnType<typeof openStockroom>>;
  const rowsOf = (object: string) => room.rows(object);
  beforeAll(async () => {
    vi.stubEnv('OS_AUTOMATION_SCHEDULED_WORK_ENABLED', 'true'); // the hourly check runs only then
    room = await openStockroom({ ...config, data: [staff, ...config.data!] } as typeof config);
    for (const [object, code] of [['erp_item', 'code'], ['erp_warehouse', 'code'], ['erp_batch', 'batch_number']]) for (const row of await rowsOf(object)) room.know(row[code], row.id);
  });
  afterAll(async () => {
    await room?.close();
    vi.unstubAllEnvs();
  });

  it('has every record, and nothing in it is without what it names', async () => {
    const records: Record<string, number> = {};
    for (const { object, records: { length } } of config.data!) records[object] = (records[object] ?? 0) + length;
    // What openStockroom adds for the worked examples, and the steps that the hook of a new job copies from its plan: src/data/maintenance/jobs.ts.
    const others: Record<string, number> = { erp_item: 10, erp_item_unit: 4, erp_warehouse: 2, erp_customer: 2, erp_supplier: 2, erp_maintenance_job_step: 19 };
    for (const [object, count] of Object.entries(records)) expect([object, (await rowsOf(object)).length]).toEqual([object, count + (others[object] ?? 0)]);
    const tracked = new Set((await rowsOf('erp_item')).filter((item) => item.batch_tracked).map(({ id }) => id));
    // The one balance row without batch that an item kept in batches may have is its lock, at zero: `Lock` in src/posting/posting.ts.
    const isLock = (object: string, { item, batch, on_hand }: Record<string, any>) => object === 'erp_stock_balance' && tracked.has(item) && batch == null && Number(on_hand) === 0;
    for (const object of ['erp_stock_ledger', 'erp_stock_balance', 'erp_stock_movement_line'])
      expect((await rowsOf(object)).filter((row) => tracked.has(row.item) !== (row.batch != null) && !isLock(object, row)), object).toEqual([]);
  });

  it('holds what its ledger adds up to, and was never below zero at the end of a day', async () => {
    await room.addsUp();
    const ledger = (await room.ledger()).map((row) => ({ ...row, day: String(row.ledger_date).slice(0, 10) }) as Record<string, any>);
    const days = [...new Set(ledger.map((row) => row.day))].sort();
    expect([days[0], days.at(-1)]).toEqual([day(-60), day(-2)]);
    const held = new Map<string, number>();
    for (const today of days) {
      for (const row of ledger.filter((row) => row.day === today)) {
        const place = [row.item, row.batch, row.warehouse].join(' ');
        held.set(place, Math.round(((held.get(place) ?? 0) + row.quantity) * 1e5) / 1e5);
      }
      expect([...held].filter(([, quantity]) => quantity < 0), today).toEqual([]);
    }
  });

  it('shows a reversal, a posted count, a batch that expires within 30 days and two items that run low', async () => {
    const reversals = (await rowsOf('erp_stock_movement')).filter(({ reverses }) => reverses);
    expect(reversals).toHaveLength(1);
    expect(await room.status(reversals[0].reverses)).toBe('reversed');
    expect((await rowsOf('erp_stock_count')).map(({ status }) => status).sort()).toEqual(['draft', 'posted']);
    const soon = (await rowsOf('erp_batch')).filter(({ expires_on }) => String(expires_on) >= day() && String(expires_on) <= day(30));
    expect(soon.map(({ batch_number }) => batch_number)).toEqual(['HW-3310']);

    await room.stack.kernel.getService<any>('job').trigger('erp_check_reorder_levels');
    const low = (await rowsOf('erp_reorder_level')).filter(({ is_low }) => is_low);
    // 96 legs and 10 cartons of 4 came in, 30 desks and tables took 4 each: 16 are left, and 64 more reach the target of 80.
    // 4 upholstered chairs are there and a hotel waits for 12: 8 are missing, and 14 reach the target of 6.
    const found = low.map(({ item, usable_quantity, projected_quantity, suggested_quantity }) => [room.codeOf(item), usable_quantity, projected_quantity, suggested_quantity]);
    expect(found.sort()).toEqual([['CHR-UPH', 4, -8, 14], ['LEG-710', 16, 16, 64]]);
  });

  it('leaves a count of the shop that can be posted, also after its drafts', async () => {
    const drafts = (await rowsOf('erp_stock_movement')).filter(({ status }) => status === 'draft').sort((a, b) => (a.movement_number < b.movement_number ? -1 : 1));
    for (const { id, movement_number } of drafts) expect(await room.post(id), movement_number).toMatchObject({ ok: true });
    const [{ id }] = await room.rows('erp_stock_count', { status: 'draft' });
    const counting = countroom(room);
    // Everything in the shop is on it already.
    expect(await counting.load(id)).toMatchObject({ code: 'NOTHING_TO_LOAD' });
    const oak = async () => (await room.onHand())['CHR-OAK STORE'];
    expect(await oak()).toBe(17); // 15, 10 more from the workshop, 8 to the café
    expect(await counting.postCount(id)).toMatchObject({ ok: true });
    expect(await counting.corrections(id)).toEqual({ 'CHR-OAK': -1 }); // 14 were counted where the system held 15
    expect(await oak()).toBe(16);
    await room.addsUp();
  });
});
