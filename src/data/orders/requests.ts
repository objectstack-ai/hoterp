import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { PurchaseRequestLine } from '../../objects/purchase-request-line.object.js';
import { PurchaseRequest } from '../../objects/purchase-request.object.js';

// What the people of Maple Lane Furniture have asked for. On the workshop's request most of the handles are on order already (orders.ts), the screws can be
// ordered, and Purchasing first has to say which item the trolley is. The hotel's chairs have no preferred supplier, so *Order* asks for one.
//
// What Submit would have written is worked out here: test/requests/demo.test.ts sees that it adds up.
const env: Seed['env'] = ['dev'];

interface Line {
  item?: string;
  description?: string;
  quantity: number;
  unit?: string;
  /** Base units per unit, when it is not the base unit. */
  holds?: number;
  ordered?: number;
  needed_by?: ReturnType<typeof cel>;
  sales_order_line?: string;
}
interface Request {
  id: string;
  /** By name, as the development server looks up a person. An e-mail address is found in the tests only, where the people are seeds. */
  owner_id: string;
  status: 'draft' | 'submitted' | 'rejected';
  /** Days since it was written. */
  ago: number;
  lines: Line[];
  [field: string]: unknown;
}
const inDays = (days: number) => cel`daysFromNow(${days})`;

const REQUESTS: Request[] = [
  {
    id: 'maple_lane_rq_workshop', status: 'submitted', ago: 7, owner_id: 'Marcus Reyes', note: 'For the desks of the school and the library.',
    lines: [
      { item: 'HDL-128', quantity: 150, ordered: 100, needed_by: inDays(10) },
      { item: 'SCR-6X60', quantity: 3, unit: 'XBX', holds: 100, needed_by: inDays(6) },
      { description: 'A trolley for panels up to 2.80 m', quantity: 1 },
    ],
  },
  {
    id: 'maple_lane_rq_hotel', status: 'submitted', ago: 2, owner_id: 'Owen Castellano', note: 'The hotel has asked twice.',
    lines: [{ item: 'CHR-UPH', quantity: 8, needed_by: inDays(3), sales_order_line: 'maple_lane_so_hotel_1' }],
  },
  {
    id: 'maple_lane_rq_coffee', status: 'rejected', ago: 5, owner_id: 'Priya Nair',
    rejection_reason: 'The one in the showroom is hardly used. Please take that.', rejection_title: 'RQ-000003 was rejected',
    lines: [{ description: 'A coffee machine for the office', quantity: 1 }],
  },
  {
    id: 'maple_lane_rq_packing', status: 'draft', ago: 0, owner_id: 'Marcus Reyes',
    lines: [{ item: 'PCK-FILM', quantity: 2, unit: 'XCS' }, { description: 'Work gloves, size 9', quantity: 10 }],
  },
];
const BASE_UNITS: Record<string, string> = { 'PCK-FILM': 'XRO' };

export const requests: Seed[] = [
  defineSeed(PurchaseRequest, {
    env,
    externalId: 'id',
    records: REQUESTS.map(({ ago, lines, ...request }) => ({ ...request, last_line_number: lines.length, created_at: cel`daysAgo(${ago}) + duration('9h40m')` })),
  }),
  defineSeed(PurchaseRequestLine, {
    env,
    externalId: 'id',
    records: REQUESTS.flatMap(({ id, status, lines }) => lines.map(({ holds = 1, ordered = 0, ...line }, i) => {
      const base_unit = line.item && (BASE_UNITS[line.item] ?? 'H87');
      const asked = line.quantity * holds;
      return {
        id: `${id}_${i + 1}`, purchase_request: id, line_number: i + 1, warehouse: 'WORKSHOP', ...(base_unit ? { unit: base_unit, base_unit } : {}), ...line,
        ...(line.item && status === 'submitted' ? { base_units_per_unit: holds, base_quantity: asked, ordered_quantity: ordered, open_quantity: asked - ordered } : {}),
      };
    })),
  }),
];
