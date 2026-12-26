import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { WorkOrderMaterial } from '../../objects/work-order-material.object.js';
import { WorkOrderOperation } from '../../objects/work-order-operation.object.js';
import { WorkOrder } from '../../objects/work-order.object.js';
import { dueOf, numbersOf, plannedMinutesOf, plannedOf } from '../../logic/production/order-numbers.js';
import { fromWhole } from '../../logic/quantities.js';
import type { Material, Operation, WorkOrder as Order } from '../../logic/production/work-orders.js';
import { masterData } from '../master-data.js';
import { billsOfMaterials } from './bills.js';

// What the workshop of Maple Lane Furniture is to make: planned, released, reopened and cancelled orders for which nothing is posted yet, but for the tops of one. Their materials and
// operations are those of their bill, and their numbers are worked out by the functions that the actions use. test/making/work-orders/demo.test.ts enters each of them in the app
// and compares. The orders of the past, with what was handed out and made for them, are in ./company.ts.
const env: Seed['env'] = ['dev'];

interface Job {
  id: string;
  /** The end of its bill's id. None for a single job, which then names its own materials. */
  bill?: string;
  product?: string;
  /** Item, and the quantity for one piece, issued by hand. */
  materials?: [item: string, quantity: number][];
  quantity: number;
  status: 'draft' | 'released' | 'cancelled';
  /** Days from today. */
  start?: number;
  due?: number;
  /** Released, so many days ago. */
  released?: number;
  /** Reopened, so many days ago, and changed to this quantity. */
  reopened?: { ago: number; quantity: number };
  /** These materials are held in the workshop, all that is still needed of each. */
  reserved?: string[];
  /** What was reported at an operation that is inspected, and what became of the pieces: the reports with the materials they took, the inspections and the hold are in ../quality/workshop.ts. */
  inspected?: { operation: number; ago: number; minutes: number; good: number; scrapped: number; to_inspect: number; held: number };
  note?: string;
}

const JOBS: Job[] = [
  { id: 'late', bill: 'chr-uph-1', quantity: 10, status: 'released', released: 12, start: -11, due: -2, note: 'The fabric came a week late.' },
  { id: 'library', bill: 'chr-oak-1', quantity: 20, status: 'released', released: 2, start: -1, due: 5, note: 'For the reading room of the library.' },
  { id: 'coworking', bill: 'dsk-120-2', quantity: 12, status: 'released', released: 1, start: 1, due: 9, note: 'Twelve desks for the second floor.' },
  // The one that holds its materials. It waits for wood glue: all there is belongs to an order of a customer (../orders/reserving.ts).
  // Its tops are inspected after sawing: of the first three one was good, one was too short and one is held, and the fourth waits.
  {
    id: 'tops', bill: 'top-180-1', quantity: 4, status: 'released', released: 2, start: -1, due: 3, reserved: ['BRD-OAK-18', 'EDG-OAK-22', 'OIL-NAT'], note: 'For the next series of the big desk.',
    inspected: { operation: 10, ago: 1, minutes: 125, good: 3, scrapped: 1, to_inspect: 1, held: 1 },
  },
  // Two more desks: nothing is reported for it until somebody releases it again.
  { id: 'two-more', bill: 'dsk-120-2', quantity: 8, status: 'draft', released: 5, reopened: { ago: 1, quantity: 10 }, start: 2, due: 12, note: 'The customer wants ten instead of eight.' },
  { id: 'big-desks', bill: 'dsk-180-1', quantity: 4, status: 'draft', start: 4, due: 11, note: 'Once the tops are done.' },
  { id: 'oil', bill: 'oil-mpl-1', quantity: 21, status: 'draft', start: 8, due: 8 },
  { id: 'shop-window', product: 'DSK-120', materials: [['DSK-120', 1], ['OIL-WHT', 0.12]], quantity: 1, status: 'draft', due: 6, note: 'The desk from the shop window gets a white coat.' },
  { id: 'hotel', bill: 'chr-oak-1', quantity: 10, status: 'cancelled', released: 9, start: -6, due: 1, note: 'The hotel took upholstered chairs instead.' },
];

type Row = Record<string, any>;
const recordsOf = (object: string) => [...masterData, ...billsOfMaterials].filter((seed) => seed.object === object).flatMap((seed) => seed.records as Row[]);
const items = new Map(recordsOf('erp_item').map((item) => [item.code as string, item]));
const decimals = new Map([...items].map(([code, item]) => [code, Number(item.decimals)]));
const day = (days: number | undefined) => (days === undefined ? undefined : days < 0 ? cel`daysAgo(${-days})` : cel`daysFromNow(${days})`);
const madeAt = ({ minutes, good, scrapped, to_inspect, held }: NonNullable<Job['inspected']>) =>
  ({ good_quantity: good, scrapped_quantity: scrapped, to_inspect_quantity: to_inspect, held_quantity: held, minutes_reported: minutes });
const morning = (ago: number) => cel`daysAgo(${ago}) + duration("9h")`;

const orders = JOBS.map((job) => {
  const id = `demo-work-order-${job.id}`;
  const billId = job.bill && `demo-bill-${job.bill}`;
  const bill = recordsOf('erp_bill_of_materials').find((record) => record.id === billId);
  const product = String(bill ? bill.item : job.product);
  const { base_unit } = items.get(product)!;
  const was = { quantity: job.quantity, bill_makes: Number(bill?.makes ?? 1) };
  const now = { ...was, quantity: job.reopened?.quantity ?? job.quantity };
  const released = job.released !== undefined;
  const order = { ...now, status: job.status, first_released_at: released ? 'then' : null, to_make_quantity: released ? was.quantity : 0 } as unknown as Order;

  const operationId = (number: unknown) => `${id}-op-${number}`;
  const operations: Row[] = recordsOf('erp_bill_of_materials_operation').filter((record) => record.bill === billId).map(({ id: bill_operation, bill: _, ...operation }) => ({
    ...operation, id: operationId(operation.operation_number), work_order: id, bill_operation, released, product, base_unit, due_on: day(job.due), good_quantity: 0, scrapped_quantity: 0,
    ...(job.inspected?.operation === operation.operation_number ? madeAt(job.inspected!) : {}),
    planned_minutes: plannedMinutesOf(operation as unknown as Operation, order),
  }));
  const ofBill = recordsOf('erp_bill_of_materials_line').filter((record) => record.bill === billId);
  const entered = (job.materials ?? []).map(([item, base_quantity]) => ({ item, base_quantity, base_unit: items.get(item)!.base_unit, waste_percent: 0, how_taken: 'by_hand', operation: undefined }));
  const entries: Row[] = [...ofBill, ...entered].map(({ item, base_quantity, base_unit: unit, waste_percent, how_taken, operation }, i) => {
    const needs = { base_quantity, waste_percent };
    return {
      id: `${id}-material-${i + 1}`, work_order: id, line_number: i + 1, item, base_quantity, base_unit: unit, waste_percent, how_taken, warehouse: 'WORKSHOP', released,
      operation: operation && operationId(String(operation).split('-op-')[1]), planned_quantity: plannedOf(needs, now as Order, decimals.get(item)!),
      required_quantity: released ? plannedOf(needs, was as Order, decimals.get(item)!) : 0,
    };
  });
  const reported = operations.filter((operation) => operation.reported) as Operation[];
  const materials: Row[] = entries.map((material) => ({ ...material, ...(job.inspected ? { taken_quantity: fromWhole(dueOf(material as Material, order, reported, decimals.get(material.item)!)) } : {}) }));
  // Nothing is kept yet, so every record is answered, in its order.
  const numbers = numbersOf({ order, operations: operations as Operation[], materials: materials as Material[], decimals });
  const { reopened } = job;
  return {
    order: {
      id, product, base_unit, bill: billId, ...now, may_exceed_percent: bill?.may_exceed_percent ?? 0, status: job.status, revision: released ? 1 : 0, to_make_quantity: order.to_make_quantity, ...numbers.order,
      // What was released holds nothing, as after an update: nobody's order takes stock before somebody presses Reserve. Only one was released since.
      reserve_stock: released && !job.reserved ? 'by_hand' : 'when_released',
      material_warehouse: 'WORKSHOP', product_warehouse: 'WORKSHOP', start_on: day(job.start), due_on: day(job.due), note: job.note, last_line_number: materials.length,
      ...(released ? { first_released_at: morning(job.released!), last_posted_on: cel`daysAgo(${job.inspected?.ago ?? job.released!})` } : {}),
      ...(reopened ? { reopened_at: morning(reopened.ago), changed_since_release: true } : {}),
    },
    operations: operations.map((operation, i) => ({ ...operation, ...numbers.operations[i] })),
    materials: materials.map((material, i) => ({
      ...material, ...numbers.materials[i], ...(job.reserved?.includes(material.item) ? { reserved_quantity: numbers.materials[i].still_needed_quantity } : {}),
    })),
  };
});

export const workOrders: Seed[] = [
  defineSeed(WorkOrder, { env, externalId: 'id', records: orders.map(({ order }) => order) }),
  defineSeed(WorkOrderOperation, { env, externalId: 'id', records: orders.flatMap(({ operations }) => operations) }),
  defineSeed(WorkOrderMaterial, { env, externalId: 'id', records: orders.flatMap(({ materials }) => materials) }),
];
