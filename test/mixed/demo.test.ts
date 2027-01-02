import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import config from '../../objectstack.config';
import { batches } from '../../src/data/batches';
import { masterData } from '../../src/data/master-data';
import { moneyMasterData } from '../../src/data/money/master-data';
import { fillingIn } from '../batches/filling-in';
import { conversionActs, withConversions } from '../conversions/story-acts';
import { countroom } from '../counts/countroom';
import { day } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';
import { issueRoom } from '../making/issues/issues';
import { openFloor } from '../making/reports/floor';
import { stockroom } from '../movements/stockroom';
import { expectSameStock, type Stage } from '../movements/storyteller';
import { billsThen as billsOfMaterials } from './bills-then';
import { prices } from '../../src/data/orders/prices';
import { createModel, type Answer as InModel, type Movement } from '../oracle/model';
import { playTrade, type TradeStep } from '../oracle/trade-story';
import { billActs, billsOfBothSides, paymentActs } from '../money/storyteller';
import { playConverting, type ConvertingStep } from '../oracle/converting-story';
import { playMoney, type MoneyStep } from '../oracle/money-story';
import { goodsActs } from '../orders/goods/story-acts';
import { shareOut } from '../orders/reserving/share-out';
import { returnActs } from '../orders/returns/story-acts';
import { documentOf, orderActs, orderOf, trade } from '../orders/storyteller';
import { reversing } from '../reverse/reversing';
import { STORY, type Converted, type Moved } from './maple-lane';
import type { MoneyEvent } from './maple-lane-money';
import { STAFF } from './maple-lane-outside';
import { workshopStory } from './workshop-story';
import type { OrderEvent } from './maple-lane-orders';

// The posted stock of the demo company is what the real actions write when the story of maple-lane.ts is played, which this test does.
// After a change of the story or of posting, `pnpm vitest run test/mixed/demo.test.ts -u` saves it anew.
// Delete the folder .objectstack to see it in the development server, which only adds rows that are missing.
const SAVED = '../../src/data/posted-stock.json';
const SAVED_MONEY = '../../src/data/money/posted-money.json';
const DAY = 86_400_000;
const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
const recordsOf = (object: string) => [...masterData, ...moneyMasterData, ...batches, ...prices, ...billsOfMaterials].filter((seed) => seed.object === object).flatMap(({ records }) => records) as Record<string, any>[];

/** The whole company with its workshop. `draft`, `post` and `reverse` are those of the stockroom, for stock movements. */
const open = async (...app: Parameters<typeof openFloor>) => {
  const floor = await openFloor(...app);
  const store = stockroom(floor.company, floor.call, floor.rows);
  const know = (code: string, id: string) => [floor, store].forEach((one) => one.know(code, id));
  return { ...floor, ...store, know, floor: { ...floor, know }, issues: { ...floor, tryPostMovement: floor.post, ...issueRoom(floor), know } };
};

describe('The story of Maple Lane Furniture', () => {
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open({ ...config, data: [staff, ...masterData, ...moneyMasterData, ...batches, ...prices, ...billsOfMaterials] } as typeof config);
    for (const [object, code] of Object.entries({
      erp_item: 'code', erp_warehouse: 'code', erp_supplier: 'code', erp_customer: 'code', erp_batch: 'batch_number', erp_item_group: 'name', erp_customer_address: 'name', erp_tax_rate: 'id', erp_payment_terms: 'id', erp_bill_category: 'name', erp_money_account: 'name',
    })) for (const row of await room.rows(object)) room.know(row[code], row.id);
    const localization = await room.stack.raw('/api/settings/localization', {
      method: 'PUT', headers: { authorization: `Bearer ${await room.stack.signIn()}`, 'content-type': 'application/json' }, body: JSON.stringify({ currency: 'USD' }),
    });
    expect(localization.ok).toBe(true);
    // The one item that is no longer made was still made when the story begins.
    await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('CHR-FLD')}`, { active: true });
    // And what is inspected now was not inspected yet: the demo company begins with it today (src/data/quality/plans.ts).
    for (const { id, inspect_when_received, inspect_when_returned } of await room.rows('erp_item'))
      if (inspect_when_received || inspect_when_returned) await room.call('qualityManager', 'PATCH', `/data/erp_item/${id}`, { inspect_when_received: null, inspect_when_returned: null });
  });
  afterAll(async () => {
    vi.useRealTimers();
    await room?.close();
  });

  it('two months at Maple Lane Furniture are in the app what the second calculation has, and are saved as the demo company', async () => {
    const midnight = Date.parse(day());
    vi.useFakeTimers({ toFake: ['Date'], now: midnight - 61 * DAY });
    const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);
    const model = createModel({ now: Date.now, billing: true, workOrderReservations: true });
    const documents: Stage['documents'] = new Map();
    const { fill } = fillingIn(room);
    const { reverse, copy } = reversing(room);
    const counting = countroom(room);

    for (const { name } of recordsOf('erp_item_group')) model.saveGroup(name);
    const modelItem = (code: string, active = true) => {
      const { item_group, base_unit, decimals, batch_tracked, kind, shelf_life_days, tax_rate } = recordsOf('erp_item').find((item) => item.code === code)!;
      return model.saveItem({ code, group: item_group, unit: base_unit, decimals, batches: batch_tracked, kind, active, shelfLife: shelf_life_days, taxRate: tax_rate });
    };
    for (const { id, percentage, counts_as_cost } of recordsOf('erp_tax_rate')) model.money.saveTaxRate({ code: id, percent: String(percentage), isCost: counts_as_cost });
    for (const { id, days, from_end_of_month } of recordsOf('erp_payment_terms')) model.money.saveTerms({ code: id, days, fromMonthEnd: from_end_of_month });
    for (const { name } of recordsOf('erp_bill_category')) model.money.saveCategory({ code: name });
    for (const { name, kind, currency } of recordsOf('erp_money_account')) model.money.saveMoneyAccount({ code: name, kind, currency });
    for (const { currency, rate, effective_date } of recordsOf('sys_exchange_rate')) model.money.saveExchangeRate({ currency, from: effective_date, buys: String(rate) });
    for (const { code } of recordsOf('erp_item')) modelItem(code);
    for (const { item, unit, base_units_per_unit } of recordsOf('erp_item_unit')) model.saveUnit(item, unit, String(base_units_per_unit));
    for (const { code } of recordsOf('erp_warehouse')) model.saveWarehouse(code);
    for (const { batch_number, item, expires_on } of await room.rows('erp_batch'))
      model.saveBatch({ item: room.codeOf(item)!, number: batch_number, expires: String(expires_on).slice(0, 10) });

    for (const { code, currency, payment_terms, tax_rate } of recordsOf('erp_customer')) model.saveCustomer({ code, currency, terms: payment_terms, taxRate: tax_rate });
    for (const { code, currency, payment_terms, tax_rate } of recordsOf('erp_supplier')) model.saveSupplier({ code, currency, terms: payment_terms, taxRate: tax_rate });
    for (const { item, unit, currency, customer, valid_from, price } of recordsOf('erp_sales_price')) model.addSalesPrice({ item, unit, currency, customer, from: valid_from, price: String(price) });
    for (const { item, supplier, unit, currency, price } of recordsOf('erp_supplier_item')) model.saveSupplierItem({ item, supplier, unit, currency, price: price === undefined ? undefined : String(price) });

    const dated = (ago: number) => new Date(midnight - ago * DAY).toISOString().slice(0, 10);
    /** Both do it, and neither refuses. */
    const both = (inApp: Answer, inModel: InModel) => {
      expect(inApp, inApp.message).toMatchObject({ ok: true });
      expect(inModel).toMatchObject({ ok: true });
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
        id: number, type, reason: type === 'transfer' ? undefined : reason!.replaceAll('_', ' '), date, from, to, partner: customer ?? supplier,
        lines: lines.map(([item, quantity, { unit, batch, cost } = {}]) => ({ item, quantity, unit, batch, unitCost: cost === undefined ? undefined : String(cost) })),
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
        await others(documentOf(of).side === 'sales' ? 'erp_delivery' : 'erp_purchase_receipt', documentOf(name).id, 'clerk', { note });
        await step({ do: 'post document', document: name, by: 'clerk' });
      } else await step({ do: 'close order', order: event.closes, by: 'sales' });
      await trade().same(stage, model);
    };

    const money = async (what: MoneyStep) => {
      both(await ({ ...billActs, ...paymentActs } as Record<string, (step: MoneyStep, stage: Stage) => Promise<Answer>>)[what.do](what, stage), playMoney(model, what));
      later(2);
    };
    const withMoney = async (event: MoneyEvent) => {
      const by = 'accounts manager';
      const date = dated(event.ago);
      if ('opening' in event) {
        const { name, customer, amount, due, reference } = event.opening;
        await money({ do: 'save money bill', by, bill: { id: name, side: 'sales', kind: 'opening', partner: customer, date, due: dated(due), amount: String(amount), reference } });
        await money({ do: 'post money bill', bill: name, by });
      } else if ('owed' in event) {
        const { name, supplier, amount, due, number } = event.owed;
        await money({ do: 'save money bill', by, bill: { id: name, side: 'purchase', kind: 'opening', partner: supplier, date, due: dated(due), amount: String(amount), number } });
        await money({ do: 'post money bill', bill: name, by });
      } else if ('paper' in event) {
        const { order, movement, supplier, number, ahead, prices = {}, quantities = {}, freight, due, waits } = event.paper;
        const name = ahead ? number : `${number}-1`;
        if (!ahead) {
          await money({ do: 'bill', side: 'purchase', what: [order ?? named.get(movement!)!.movement.id], as: number, by });
          await billsOfBothSides().same(stage, model);
        }
        const lines = ahead
          ? model.order(order!).lines.map(({ line, quantity, unit }) => ({ goods: { order: order!, line }, quantity: String(quantity), unit: unit! }))
          : model.money.showBill(name).lines.map(({ line, goods, quantity, unit, price }) => (
            { line, goods: goods!, quantity: quantities[line] === undefined ? quantity! : String(quantities[line]), unit: unit!, price: prices[line] === undefined ? price! : String(prices[line]) }));
        const currency = order ? (await room.rows('erp_purchase_order', { id: orderOf(order).id }))[0].currency : 'USD';
        const bill = {
          id: name, side: 'purchase' as const, kind: 'bill' as const, partner: supplier, currency, date, number, ...(due === undefined ? {} : { due: dated(due) }),
          lines: [...lines, ...(freight ? [{ category: 'Freight', quantity: '1', price: String(freight), taxRate: null }] : [])],
        };
        await money({ do: 'save money bill', by, bill });
        // The paper agrees with it.
        const [{ total }] = await room.rows('erp_purchase_bill', { status: 'draft', supplier_bill_number: number });
        await money({ do: 'save money bill', by, bill: { ...bill, lines: bill.lines.map((line, i) => ({ line: i + 1, ...line })), paper: String(total) } });
        if (!waits) {
          if (order && Object.entries(prices).some(([line, price]) => price > Number(model.order(order).lines.find((one) => one.line === Number(line))!.price))) await money({ do: 'accept difference', bill: name, by: 'purchasing' });
          await money({ do: 'post money bill', bill: name, by });
        }
      } else if ('credits' in event) {
        const { name, orders } = event.credits;
        await money({ do: 'credit', orders, as: name, by });
        await billsOfBothSides().same(stage, model);
        await money({ do: 'post money bill', bill: `${name}-1`, by });
      } else if ('payment' in event) {
        const { name, customer, supplier, back = false, waits, amount, account = 'Checking Account', method, reference, note, lines } = event.payment;
        const kind = customer ? (back ? 'paid back' : 'received') : back ? 'received back' : 'paid';
        await money({ do: 'save payment', by, payment: {
          id: name, kind, partner: (customer ?? supplier)!, date, account, amount: String(amount),
          lines: lines.map(({ bill, order, amount: paid, writtenOff, reason }) => ({ item: bill, order, amount: String(paid), ...(writtenOff ? { writeOff: String(writtenOff), reason } : {}) })),
        } });
        const object = customer ? 'erp_customer_payment' : 'erp_supplier_payment';
        const [{ id }] = (await room.rows(object, { status: 'draft' })).sort((a, b) => (a.payment_number < b.payment_number ? 1 : -1));
        expect(await room.call('accountsManager', 'PATCH', `/data/${object}/${id}`, { method, reference, note })).toMatchObject({ ok: true });
        if (!waits) await money({ do: 'post payment', payment: name, by });
      } else if ('bounces' in event) await money({ do: 'reverse payment', payment: event.bounces, as: `${event.bounces}, taken back`, date, by });
      else {
        const { name, orders, freight, due, without = [], waits } = event.bills;
        await money({ do: 'bill', side: 'sales', what: orders, as: name, by });
        await billsOfBothSides().same(stage, model);
        const { partner, lines: goods } = model.money.showBill(`${name}-1`);
        const lines = goods.filter(({ line }) => !without.includes(line));
        if (freight || without.length)
          await money({ do: 'save money bill', by, bill: {
            id: `${name}-1`, side: 'sales', kind: 'bill', partner, date, ...(due === undefined ? {} : { due: dated(due) }),
            lines: [...lines.map(({ line, goods, quantity }) => ({ line, goods: goods!, quantity: quantity! })), ...(freight ? [{ category: 'Freight', quantity: '1', price: String(freight) }] : [])],
          } });
        if (!waits) await money({ do: 'post money bill', bill: `${name}-1`, by });
      }
      await billsOfBothSides().same(stage, model);
    };

    const convert = async ({ name, warehouse, compareIn, note, out, into }: Converted) => {
      const line = (side: 'out' | 'in', [item, quantity, { unit, batch } = {}]: Converted['out']) => ({ side, item, quantity: String(quantity), unit, batch });
      const steps: ConvertingStep[] = [
        { do: 'save conversion', by: 'clerk', conversion: { id: name, date: new Date().toISOString().slice(0, 10), warehouse, compareIn, note, lines: [line('out', out), line('in', into)] } },
        { do: 'post conversion', by: 'clerk', conversion: name },
      ];
      for (const what of steps) {
        both({ status: 200, ...(await (conversionActs[what.do] as (step: ConvertingStep, stage: Stage) => Promise<{ ok: boolean }>)(what, stage)) }, playConverting(model, what));
        later(2);
      }
      await withConversions(trade()).same(stage, model);
    };

    const workshop = await workshopStory(room.floor, room.issues, model, stage, later);
    const named = new Map<string, Awaited<ReturnType<typeof move>>>();
    for (const event of STORY) {
      const [hours, minutes] = event.at.split(':').map(Number);
      const moment = midnight - event.ago * DAY + (hours * 60 + minutes) * 60_000;
      expect(moment, `${event.ago} days ago at ${event.at} comes after what stands before it`).toBeGreaterThan(Date.now());
      vi.setSystemTime(moment);
      if ('order' in event || 'goods' in event || 'back' in event || 'closes' in event) await withOrders(event);
      else if ('bills' in event || 'opening' in event || 'credits' in event || 'paper' in event || 'owed' in event || 'payment' in event || 'bounces' in event) await withMoney(event);
      else if ('plans' in event || 'hands' in event || 'reports' in event || 'takesBack' in event || 'finishes' in event) await workshop.tells(event, dated);
      else if ('type' in event) {
        const moved = await move(event);
        if (event.name) named.set(event.name, moved);
      } else if ('stopsMaking' in event) {
        const item = event.stopsMaking;
        both(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(item)}`, { active: false }), modelItem(item, false));
      } else if ('converts' in event) await convert(event.converts);
      else if ('corrects' in event) {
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
        const { counts: warehouse, group, note, found, differs, meanwhile } = event;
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
        // The count sets every balance right again, so a wrong number in the story before it would be seen nowhere else.
        const lines = await room.rows('erp_stock_count_line', { stocktake: id });
        const off = lines.map((line) => [room.codeOf(line.item), Number(line.counted_quantity) - Number(line.system_quantity)] as const);
        expect(Object.fromEntries(off.filter(([, quantity]) => quantity))).toEqual(differs);
      }
      // The job of rule 43, which runs every ten minutes.
      await shareOut(room.stack.kernel);
      expect(model.shareOut()).toEqual({ ok: true });
    }
    expect(Date.now(), 'the story ends the day before yesterday').toBeLessThan(midnight - DAY);
    await expectSameStock(room, model, documents);
    await billsOfBothSides().same(stage, model);
    const [stock, bills] = await saved(room, midnight);
    await expect(stock).toMatchFileSnapshot(SAVED);
    await expect(bills).toMatchFileSnapshot(SAVED_MONEY);
  }, 600_000); // about three minutes on a machine that does nothing else, and a CI runner is slower
});

/** What the app has written, with days and moments counted back from today, codes instead of ids, and ids that are the same each time. */
const saved = async (room: Stage['room'], midnight: number) => {
  const ago = (moment: string) => Math.ceil((midnight - Date.parse(moment)) / DAY);
  const at = (moment: unknown) => `${ago(String(moment))} ${new Date(String(moment)).toISOString().slice(11, 19)}`;
  const date = (moment: unknown) => ago(String(moment).slice(0, 10));
  const names = new Map<string, string>();
  for (const [role, name] of Object.entries(STAFF)) names.set((await room.rows('sys_user', { email: `${role.toLowerCase()}@example.com` }))[0].id, name);
  const ids = new Map<string, string>();
  const idOf = (id: unknown) => (id == null ? undefined : (ids.get(String(id)) ?? expect.fail(`${id} is not saved`)));
  const code = (id: unknown) => room.codeOf(id) ?? undefined;
  const rowsOf = async (object: string, order: (row: Record<string, any>) => (string | number)[], idFor: (row: Record<string, any>, i: number) => string, named = (id: string) => `maple_lane_${id}`) => {
    const sorted = (await room.rows(object)).map((row) => ({ row, key: order(row) }))
      .sort((a, b) => a.key.map((part, i) => (part < b.key[i] ? -1 : part > b.key[i] ? 1 : 0)).find((sign) => sign !== 0) ?? 0).map(({ row }) => row);
    sorted.forEach((row, i) => ids.set(row.id, named(idFor(row, i))));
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
  const whole = async (object: string, order: Parameters<typeof rowsOf>[1], idFor: Parameters<typeof rowsOf>[2], by = false, named?: Parameters<typeof rowsOf>[3]) => {
    const fields = Object.entries(config.objects!.find(({ name }) => name === object)!.fields).filter(([name, { type }]) => type !== 'formula' && name !== 'went_on_version'); // not saved either: ./saved-rows.ts
    const value = (name: string, field: (typeof fields)[number][1], stored: unknown) => {
      if (stored == null || stored === '' || ('defaultValue' in field && field.defaultValue === stored)) return undefined;
      if (field.type === 'date') return date(stored);
      if (field.type === 'datetime') return at(stored);
      if (name === 'source_record') return idOf(stored);
      if (['erp_sales_bill', 'erp_purchase_bill'].includes(object) && ['receivable', 'payable'].includes(name)) return undefined; // `nameOpenItems`
      if (field.type === 'user') return names.get(String(stored)) ?? expect.fail(`${stored} is nobody of the demo company`);
      if (field.type === 'master_detail' || field.type === 'lookup') return ids.has(String(stored)) ? idOf(stored) : code(stored);
      return stored;
    };
    return (await rowsOf(object, order, idFor, named)).map((row) => ({
      id: idOf(row.id), ...Object.fromEntries(fields.map(([name, field]) => [name, value(name, field, row[name])])), ...(by ? { created_at: at(row.created_at), created_by: names.get(row.created_by) } : {}),
    }) as Record<string, unknown>);
  };
  const documentsOf = async (object: string, number: string, named?: Parameters<typeof rowsOf>[3]) => {
    const heads = await whole(object, (row) => [row[number]], (row) => numberAsId(row[number]), true, named);
    const parent = object.slice(4);
    const numbers = new Map((await room.rows(object)).map((row) => [row.id, numberAsId(row[number])]));
    return [heads, await whole(`${object}_line`, lineOrder(parent), (row) => `${numbers.get(row[parent])}_${row.line_number}`)];
  };
  // A line of a purchase order may name one of a sales order.
  const [salesOrders, salesOrderLines] = await documentsOf('erp_sales_order', 'order_number');
  const [purchaseOrders, purchaseOrderLines] = await documentsOf('erp_purchase_order', 'order_number');
  const [receipts, receiptLines] = await documentsOf('erp_purchase_receipt', 'receipt_number');
  const [deliveries, deliveryLines] = await documentsOf('erp_delivery', 'delivery_number');
  const [conversions, conversionLines] = await documentsOf('erp_conversion', 'conversion_number');

  /**
   * A bill and its open item name each other. The item has no id here before the bill has one, and is loaded before it: so the bill gets the form of an id that the loader takes as it is, like the production reports below.
   */
  const loadedLater = (kind: number) => (number: string) => `00000000-0000-4000-800${kind}-${number.slice(3).padStart(12, '0')}`;
  const nameOpenItems = async (object: string, bills: Record<string, unknown>[], field: string) => {
    for (const row of await room.rows(object)) if (row[field]) bills.find(({ id }) => id === idOf(row.id))![field] = idOf(row[field]);
  };
  const [salesBills, salesBillLines] = await documentsOf('erp_sales_bill', 'bill_number', loadedLater(1));
  const salesBillTaxes = await whole('erp_sales_bill_tax', (row) => [idOf(row.sales_bill)!, row.percentage], (row) => `sb_${idOf(row.sales_bill)!.slice(-6)}_tax_${row.percentage}`);
  const customerPayments = await whole('erp_customer_payment', (row) => [row.payment_number], (row) => numberAsId(row.payment_number), true);
  const receivables = await whole('erp_receivable', (row) => [row.source_document_number, row.source_line_number ?? 0], (row) => `receivable_${numberAsId(row.source_document_number)}${row.source_line_number ? `_${row.source_line_number}` : ''}`);
  await nameOpenItems('erp_sales_bill', salesBills, 'receivable');
  // The lines name the open items.
  const customerPaymentLines = await whole('erp_customer_payment_line', lineOrder('customer_payment'), (row) => `${idOf(row.customer_payment)!.slice(11)}_${row.line_number}`);
  const receivableEntries = await whole('erp_receivable_entry', (row) => [Date.parse(row.posted_at), row.source_document_number, idOf(row.receivable)!], (_, i) => `receivable_entry_${padded(i)}`);
  const [purchaseBills, purchaseBillLines] = await documentsOf('erp_purchase_bill', 'bill_number', loadedLater(2));
  const purchaseBillTaxes = await whole('erp_purchase_bill_tax', (row) => [idOf(row.purchase_bill)!, row.percentage], (row) => `pb_${idOf(row.purchase_bill)!.slice(-6)}_tax_${row.percentage}`);
  const supplierPayments = await whole('erp_supplier_payment', (row) => [row.payment_number], (row) => numberAsId(row.payment_number), true);
  const payables = await whole('erp_payable', (row) => [row.source_document_number, row.source_line_number ?? 0], (row) => `payable_${numberAsId(row.source_document_number)}${row.source_line_number ? `_${row.source_line_number}` : ''}`);
  await nameOpenItems('erp_purchase_bill', purchaseBills, 'payable');
  const supplierPaymentLines = await whole('erp_supplier_payment_line', lineOrder('supplier_payment'), (row) => `${idOf(row.supplier_payment)!.slice(11)}_${row.line_number}`);
  const payableEntries = await whole('erp_payable_entry', (row) => [Date.parse(row.posted_at), row.source_document_number, idOf(row.payable)!], (_, i) => `payable_entry_${padded(i)}`);
  const money = {
    salesBills, salesBillLines, salesBillTaxes, receivables, receivableEntries, customerPayments, customerPaymentLines,
    purchaseBills, purchaseBillLines, purchaseBillTaxes, payables, payableEntries, supplierPayments, supplierPaymentLines,
  };

  // The workshop. A bill and its operations have ids of their own already: src/data/making/bills.ts.
  const workOrders = await whole('erp_work_order', (row) => [row.order_number], (row) => numberAsId(row.order_number), true);
  const ofOrder = (by: string) => (row: Record<string, any>) => [idOf(row.work_order)!, row[by]];
  const workOrderOperations = await whole('erp_work_order_operation', ofOrder('operation_number'), (row) => `${idOf(row.work_order)!.slice(11)}_op_${row.operation_number}`);
  const workOrderMaterials = await whole('erp_work_order_material', ofOrder('line_number'), (row) => `${idOf(row.work_order)!.slice(11)}_${row.line_number}`);
  const [materialIssues, materialIssueLines] = await documentsOf('erp_material_issue', 'issue_number');
  // What was bought came into batches that are master data here: src/data/batches.ts.
  const given = new Set(recordsOf('erp_batch').map(({ batch_number }) => batch_number));
  const madeBatches = (await room.rows('erp_batch')).filter(({ batch_number }) => !given.has(batch_number)).sort((a, b) => (a.batch_number < b.batch_number ? -1 : 1))
    .map(({ batch_number, item, made_on, expires_on }) => ({ batch_number, item: code(item), made_on: date(made_on), expires_on: expires_on == null ? undefined : date(expires_on) }));
  // A ledger row is loaded before the report it names (src/data/posted-stock.ts). The loader takes such a name as it is only when it has the form of an id.
  const productionReports = await whole('erp_production_report', (row) => [row.report_number], (row) => row.report_number.slice(3), true, (number) => `00000000-0000-4000-8000-${number.padStart(12, '0')}`);
  const reportCosts = await whole('erp_production_report_cost', (row) => [idOf(row.report)!], (row) => `rp_${idOf(row.report)!.slice(-6)}_cost`);

  const stock = {
    movements: movements.map((row) => ({
      id: idOf(row.id), movement_number: row.movement_number, status: row.status, movement_type: row.movement_type, reason: row.reason,
      movement_date: date(row.movement_date), from_warehouse: code(row.from_warehouse), to_warehouse: code(row.to_warehouse), supplier: code(row.supplier),
      customer: code(row.customer), party_document_number: row.party_document_number, note: row.note, reverses: idOf(row.reverses),
      last_line_number: row.last_line_number, created_at: at(row.created_at), created_by: names.get(row.created_by),
    })),
    movementLines: lines.map((row) => ({
      id: idOf(row.id), stock_movement: idOf(row.stock_movement), line_number: row.line_number, item: code(row.item), batch: code(row.batch),
      quantity: row.quantity, unit: row.unit, base_units_per_unit: row.base_units_per_unit, base_quantity: row.base_quantity, unit_cost: row.unit_cost,
      // What was sold or bought without an order: billed, to bill, and billed though it is not here.
      customer: code(row.customer), supplier: code(row.supplier), billed_quantity: row.billed_quantity || undefined, to_bill_quantity: row.to_bill_quantity || undefined, not_here_quantity: row.not_here_quantity || undefined,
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
    // The sum of the shares is worked out from the lines and never loaded.
    conversions: conversions.map((row) => ({ ...row, shares_together: undefined })), conversionLines,
    salesOrders, salesOrderLines, purchaseOrders, purchaseOrderLines, receipts, receiptLines, deliveries, deliveryLines,
    madeBatches, workOrders, workOrderOperations, workOrderMaterials, materialIssues, materialIssueLines, productionReports, reportCosts,
  };
  const withoutEmpty = (_: string, value: unknown) => value ?? undefined;
  const list = ([name, rows]: [string, object[]]) => `"${name}": [\n${rows.map((row) => `  ${JSON.stringify(row, withoutEmpty)}`).join(',\n')}\n]`;
  return [stock, money].map((file) => `{\n${Object.entries(file).map(list).join(',\n')}\n}\n`);
};
