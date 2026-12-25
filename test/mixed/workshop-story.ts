import { expect } from 'vitest';
import { billsOfMaterials } from '../../src/data/making/bills';
import { MAKING_ACTS, expectSameWork, nameDrafts, type Shop } from '../making/issues/storyteller';
import type { Issues } from '../making/issues/issues';
import type { Floor } from '../making/reports/floor';
import type { Answer } from '../kit/app';
import type { Stage } from '../movements/storyteller';
import { workOrders } from '../orders/storyteller';
import { playMaking, type MakingStep } from '../oracle/making-story';
import type { Model } from '../oracle/model';
import type { MakingEvent } from './maple-lane-making';

type Row = Record<string, any>;
const recordsOf = (object: string) => billsOfMaterials.filter((seed) => seed.object === object).flatMap(({ records }) => records as Row[]);

/** The work centers and bills of materials that the demo company has, for the second calculation. An older version is activated before the newer one. */
const enterBills = ({ making }: Model) => {
  const ok = (answer: { ok: boolean }) => expect(answer).toEqual({ ok: true });
  for (const { code, hourly_rate } of recordsOf('erp_work_center')) ok(making.saveWorkCenter({ code, hourlyRate: String(hourly_rate) }));
  for (const { id, item, makes, may_exceed_percent } of recordsOf('erp_bill_of_materials').sort((a, b) => a.version - b.version)) {
    const ofBill = (object: string) => recordsOf(object).filter(({ bill }) => bill === id);
    ok(making.saveBill({
      id, item, makes: String(makes), mayExceed: String(may_exceed_percent),
      operations: ofBill('erp_bill_of_materials_operation').map(({ operation_number, name, work_center, setup_minutes, minutes, reported }) => (
        { number: operation_number, name, workCenter: work_center, setup: setup_minutes, minutes, reported }
      )),
      lines: ofBill('erp_bill_of_materials_line').map(({ item: material, quantity, unit, waste_percent, how_taken, operation }) => ({
        item: material, quantity: String(quantity), unit, waste: String(waste_percent), how: how_taken.replaceAll('_', ' '),
        operation: operation && Number(String(operation).split('-op-')[1]),
      })),
    }));
    ok(making.activate(id));
  }
};

/**
 * The work orders of the story of Maple Lane Furniture, done in the app by the demo staff and in the second calculation. After each step the orders, their
 * operations, their materials and the issues are the same in both.
 */
export const workshopStory = async (room: Floor, issues: Issues, model: Model, stage: Stage, later: (minutes: number) => void) => {
  const { making } = model;
  enterBills(model);
  for (const object of ['erp_bill_of_materials', 'erp_bill_of_materials_operation']) for (const { id } of await room.rows(object)) room.know(id, id);
  for (const { id, code } of await room.rows('erp_work_center')) room.know(code, id);

  const { documents, moments, unitOf } = stage;
  // It reports by itself, below, so it needs nothing of what the random stories keep for that.
  const shop: Shop = { room: issues, orders: workOrders, reports: new Map(), notSaved: new Set(), people: {}, batchInApp: (name) => name, documents, moments, unitOf };
  const idOf = (order: string) => shop.orders.get(order)!;
  const inModel = (step: MakingStep) => {
    const answer = playMaking(model, step);
    expect(answer, JSON.stringify(step)).toMatchObject({ ok: true });
    return answer;
  };
  /** One of the steps that the random stories have too. */
  const step = async (what: MakingStep) => {
    const act = MAKING_ACTS[what.do] as (what: MakingStep, shop: Shop) => Promise<{ ok: boolean; answer?: Answer }>;
    const did = await act(what, shop);
    expect(did.ok, `${JSON.stringify(what)}: ${did.answer?.message}`).toBe(true);
    const answer = inModel(what);
    await nameDrafts(what, shop, did, answer, model);
    later(3);
    return answer;
  };
  const sameOperations = async () => {
    for (const name of making.orders()) {
      const [order, operations, expected] = [await room.order(idOf(name)), await room.operations(idOf(name)), making.order(name)];
      expect([name, order.order_number, Number(order.made_quantity), Number(order.open_quantity), order.finished_on == null ? null : String(order.finished_on).slice(0, 10)])
        .toEqual([name, `WO-${String(expected.number).padStart(6, '0')}`, Number(expected.made), Number(expected.open), expected.finishedOn]);
      expect(operations.map((one) => ['operation_number', 'planned_minutes', 'good_quantity', 'scrapped_quantity', 'ready_quantity', 'left_to_do_quantity', 'minutes_reported'].map((field) => Number(one[field]))), name)
        .toEqual(expected.operations.map(({ number, planned, good, scrapped, ready, leftToDo, minutesReported }) => [number, planned, good, scrapped, ready, leftToDo, minutesReported].map(Number)));
    }
  };
  const today = () => new Date().toISOString().slice(0, 10);
  const withNote = async (object: string, id: string, note: string | undefined, by: 'clerk' | 'production') =>
    note && expect(await room.call(by, 'PATCH', `/data/${object}/${id}`, { note })).toMatchObject({ ok: true });

  const plan = async ({ name, product, quantity, note }: Extract<MakingEvent, { plans: unknown }>['plans'], start: string, due: string) => {
    const WORKSHOP = room.idOf('WORKSHOP');
    // They hold nothing, as after an update from before materials were reserved (src/data/making/work-orders.ts): the story lets others take what two of them wait for.
    const order = await room.create('production', 'erp_work_order', { reserve_stock: 'by_hand', product: room.idOf(product), quantity, material_warehouse: WORKSHOP, product_warehouse: WORKSHOP, start_on: start, due_on: due, note });
    shop.orders.set(name, order.id);
    inModel({ do: 'save work order', by: 'production', order: { id: name, product, quantity, from: 'WORKSHOP', to: 'WORKSHOP', start, due, reserve: 'by hand' } });
    later(4);
    await step({ do: 'release work order', order: name, by: 'production' });
  };
  const hand = async ({ name, order, back, note, lines }: Extract<MakingEvent, { hands: unknown }>['hands']) => {
    let issue = name;
    if (lines) await step({ do: 'save material issue', by: 'clerk', issue: {
      id: name, kind: back ? 'return' : 'issue', order, warehouse: 'WORKSHOP', date: today(), lines: lines.map(([item, quantity, batch, unit]) => ({ item, quantity, batch, unit })),
    } });
    else {
      const { made } = (await step({ do: 'issue materials', order, as: name, by: 'clerk' })) as { made?: string[] };
      expect(made).toHaveLength(1);
      [issue] = made!;
      await step({ do: 'fill material issue', issue, by: 'clerk' });
    }
    await withNote('erp_material_issue', documents.get(issue)!.id, note, 'clerk');
    await step({ do: 'post material issue', issue, by: 'clerk' });
  };
  const report = async ({ name, order, operation, good, scrapped: [scrapped, reason] = [0, 'work'], minutes, batch, doneBy, anyway }: Extract<MakingEvent, { reports: unknown }>['reports']) => {
    const { id } = await room.did(idOf(order), operation, good, scrapped, { minutes, ...(scrapped ? { scrap_reason: reason } : {}), ...(doneBy ? { done_by: doneBy } : {}), ...(anyway ? { report_anyway: true } : {}) });
    documents.set(name, { id, whole: true });
    inModel({ do: 'report work', person: 'Marcus Reyes', as: name, by: 'shop floor', work: { order, operation, good, scrapped, ...(scrapped ? { reason } : {}), minutes, batch, anyway } });
    if (batch) for (const { id: made, batch_number } of await room.rows('erp_batch', { item: room.idOf(making.order(order).product) })) room.know(batch_number, made);
    later(1);
  };

  return {
    async tells(event: MakingEvent, dated: (ago: number) => string) {
      if ('plans' in event) await plan(event.plans, dated(event.plans.start), dated(event.plans.due));
      else if ('hands' in event) await hand(event.hands);
      else if ('reports' in event) await report(event.reports);
      else if ('finishes' in event) await step({ do: 'finish', order: event.finishes, anyway: false, by: 'production' });
      else {
        const [document, as] = [event.takesBack, `${event.takesBack} taken back`];
        if (making.reports().includes(document)) {
          const { id } = await room.good(room.reverse(documents.get(document)!.id, today()));
          documents.set(as, { id, whole: true });
          inModel({ do: 'reverse made', document, as, date: today(), by: 'production' });
        } else await step({ do: 'reverse made', document, as, date: today(), by: 'manager' });
      }
      await expectSameWork(shop, stage, model);
      await sameOperations();
    },
  };
};
