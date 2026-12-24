/** Short ways to write the documents of stage 2, for the tests of the model. The items, warehouses and partners are those of the worked examples. */
import { expect } from 'vitest';
import { createModel, type DocumentLine, type Model, type ModelOptions, type Movement, type Order, type OrderLine, type Person, type RequestLine, type Return, type ReturnLine, type TradeDocument } from './model';
import type { PermissionSet } from './roles';

const DAY = 86_400_000;
/** Midday on day T. */
const NOON = Date.UTC(2026, 11, 23, 12);
/** The day T + n. */
export const T = (n = 0) => new Date(NOON + n * DAY).toISOString().slice(0, 10);
export const OK = { ok: true };
export const refusedBy = (rule: number | 'role' | 'document') => expect.objectContaining({ ok: false, rule });

/** Moves on by a second with every look, so that nothing happens at the same moment. */
let clock: number;
let documents: number;
/** The model that everything below works on. */
export let model: Model;

export const ITEMS = {
  DESK: { code: 'DESK', unit: 'piece', decimals: 0 },
  SCREW: { code: 'SCREW', unit: 'piece', decimals: 0 },
  OIL: { code: 'OIL', unit: 'litre', decimals: 3 },
  GLUE: { code: 'GLUE', unit: 'kilogram', decimals: 3, batches: true },
  ASSEMBLY: { code: 'ASSEMBLY', unit: 'hour', decimals: 2, kind: 'service' },
} as const;

export function start(options: ModelOptions = {}): Model {
  clock = NOON;
  documents = 0;
  const fresh = createModel({ now: () => (clock += 1000), ...options });
  for (const item of Object.values(ITEMS)) expect(fresh.saveItem(item)).toEqual(OK);
  fresh.saveUnit('SCREW', 'box', 200);
  fresh.saveUnit('OIL', 'US gallon', '3.78541');
  fresh.saveUnit('GLUE', 'pail', '2.5');
  for (const code of ['MAIN', 'SHOP']) fresh.saveWarehouse(code);
  for (const code of ['NORTH', 'SOUTH']) fresh.saveCustomer({ code });
  for (const code of ['MILL', 'PAINTCO']) fresh.saveSupplier({ code });
  return fresh;
}
/** Begins anew on an empty model. */
export const begin = () => beginOn(start());
export const beginOn = (fresh: Model) => {
  model = fresh;
};
/** Does something as if it were the day T + n. */
export const onDay = <R>(n: number, work: () => R): R => {
  const before = clock;
  clock = NOON + n * DAY;
  try {
    return work();
  } finally {
    clock = before;
  }
};
/** It is midday on another day now. */
export const moveTo = (day: string) => {
  clock = Date.parse(`${day}T12:00:00Z`);
};
/** With a clock of its own, where the time of day matters. */
export const beginAt = (now?: () => number) => {
  model = start(now && { now });
};
/** Another number with each call, for ids. */
export const next = () => ++documents;

// ---- Short ways to write a document. Each works on `model`; `on` another one with `using`. ----

export const using = <R>(on: Model, work: () => R): R => {
  const before = model;
  model = on;
  try {
    return work();
  } finally {
    model = before;
  }
};

export type Goods = [item: string, quantity: string | number, more?: Partial<OrderLine>];
export const orderLines = (lines: Goods[]): OrderLine[] => lines.map(([item, quantity, more]) => ({
  item, quantity, price: 1, ...(item === 'ASSEMBLY' ? {} : { warehouse: 'MAIN' }), ...more,
}));
export type Rest = Partial<Omit<Order, 'id' | 'kind' | 'lines'>>;
/** Saves a draft; `sell('A', …)` is a sales order of NORTH, `buy('P', …)` a purchase order to MILL. */
export const sell = (id: string, lines: Goods[], rest: Rest = {}) => {
  expect(model.saveOrder({ id, kind: 'sales', partner: 'NORTH', ...rest, lines: orderLines(lines) })).toEqual(OK);
};
export const buy = (id: string, lines: Goods[], rest: Rest = {}) => {
  expect(model.saveOrder({ id, kind: 'purchase', partner: 'MILL', ...rest, lines: orderLines(lines) })).toEqual(OK);
};
export const confirm = (id: string) => expect(model.confirm(id)).toEqual(OK);
export const sold = (...order: Parameters<typeof sell>) => {
  sell(...order);
  confirm(order[0]);
};
export const bought = (...order: Parameters<typeof buy>) => {
  buy(...order);
  confirm(order[0]);
};
/** Saves a draft order again with other lines and gives the answer. A line keeps its number and its price unless `price` is given. */
export const change = (id: string, edit: (lines: OrderLine[]) => OrderLine[]) => {
  const { kind, partner, lines } = model.order(id);
  const kept = lines.map(({ line, item, quantity, unit, warehouse, due, discount, for: link, request }) =>
    ({ line, item, quantity, unit, warehouse: warehouse ?? undefined, due: due ?? undefined, discount, for: link ?? undefined, request: request ?? undefined }));
  return model.saveOrder({ id, kind, partner, lines: edit(kept) });
};
export const setLine = (id: string, line: number, patch: Partial<OrderLine>) =>
  change(id, (lines) => lines.map((one) => (one.line === line ? { ...one, ...patch } : one)));
export const reopen = (id: string) => expect(model.reopen(id)).toEqual(OK);

type Moved = [order: string, orderLine: number, quantity: string | number, more?: Partial<DocumentLine> | string];
type RestOfDocument = Partial<Omit<TradeDocument, 'kind' | 'lines'>> & { by?: PermissionSet[] };
export const draftDocument = (kind: TradeDocument['kind'], lines: Moved[], { by, ...rest }: RestOfDocument = {}) => {
  const id = rest.id ?? `${kind} ${++documents}`;
  const document = {
    kind, partner: model.order(lines[0][0]).partner, warehouse: 'MAIN', ...rest, id,
    lines: lines.map(([order, orderLine, quantity, more]) => ({ order, orderLine, quantity, ...(typeof more === 'string' ? { batch: more } : more) })),
  };
  expect(model.saveDocument(document, by)).toEqual(OK);
  return id;
};
/** Save and post a delivery, a receipt or a return, and give the answer to the posting. */
export const deliver = (lines: Moved[], rest: RestOfDocument = {}) => model.postDocument(draftDocument('delivery', lines, rest), rest.by);
export const receive = (lines: Moved[], rest: RestOfDocument = {}) => model.postDocument(draftDocument('receipt', lines, rest), rest.by);
export const sendBack = (of: string, lines: [returns: number, quantity: number, more?: Partial<ReturnLine>][], rest: Partial<Omit<Return, 'of' | 'lines'>> = {}) => {
  const id = rest.id ?? `return ${++documents}`;
  expect(model.saveReturn({ ...rest, id, of, lines: lines.map(([returns, quantity, more]) => ({ returns, quantity, ...more })) })).toEqual(OK);
  return model.postDocument(id);
};
export const REPLACED = { replacement: true };
export const takeBack = (id: string) => model.reverseDocument(id, `${id} taken back ${++documents}`);

type Stocked = [item: string, quantity: number, batch?: string];
export const move = (type: Movement['type'], lines: Stocked[], rest: Partial<Movement> = {}, by?: PermissionSet[]) => {
  const usual = { receipt: { reason: 'purchase', to: 'MAIN' }, issue: { reason: 'sale', from: 'MAIN' }, transfer: { from: 'MAIN', to: 'SHOP' } }[type];
  const id = rest.id ?? `${type} ${++documents}`;
  expect(model.save({ ...usual, ...rest, id, type, lines: lines.map(([item, quantity, batch]) => ({ item, quantity, batch })) })).toEqual(OK);
  return model.post(id, by);
};
/** "MAIN holds": a posted receipt without an order. */
export const holds = (lines: Stocked[], rest?: Partial<Movement>) => expect(move('receipt', lines, rest)).toEqual(OK);
export const issue = (lines: Stocked[], reason = 'sale') => move('issue', lines, { reason, note: 'As told' });
export const batch = (number: string, expires?: string) => expect(model.saveBatch({ item: 'GLUE', number, expires })).toEqual(OK);
export const countOf = (item: string, quantity: number) => {
  const id = `count ${++documents}`;
  model.startCount({ id, warehouse: 'MAIN' });
  model.enter(id, item, null, quantity);
  return model.postCount(id);
};

export const line = (order: string, number = 1) => model.order(order).lines.find((one) => one.line === number)!;
export const onHand = (item = 'DESK', warehouse = 'MAIN') => model.onHand(item, warehouse);
export const free = (item = 'DESK', warehouse = 'MAIN') => model.available(item, warehouse).free;
export const reserved = (...orders: string[]) => orders.map((order) => line(order).reserved);
export const rows = () => model.ledger().map((row) => row.quantity);
export const draftOf = (id: string) => {
  const { partner, warehouse, lines } = model.document(id);
  return { partner, warehouse, lines: lines.map((one) => [one.order, one.orderLine, one.quantity, one.unit]) };
};
export const level = (minimum: number, target: number) => expect(model.saveLevel({ item: 'SCREW', warehouse: 'MAIN', minimum, target })).toEqual(OK);
export const runsLow = () => {
  model.checkLevels();
  const { projected, low, suggested } = model.levels()[0];
  return { projected, low, suggested };
};
export const SCREW_IN_MAIN = [{ item: 'SCREW', warehouse: 'MAIN' }];
/** What races look at. */
export const seen = (on: Model) => [on.balances(), on.orders().map((id) => on.order(id)), on.documents().map((id) => on.document(id).status).sort()];

type Asked = [what: string | null, quantity: string | number, more?: Partial<RequestLine>];
/** Saves a draft request for MAIN; an item is named by its code, `null` with a description is something not in the item list. */
export const ask = (id: string, lines: Asked[], person?: Person) => {
  const asked = lines.map(([item, quantity, more]) => ({ item: item ?? undefined, quantity, ...(item === 'ASSEMBLY' ? {} : { warehouse: 'MAIN' }), ...more }));
  expect(model.saveRequest({ id, lines: asked }, person)).toEqual(OK);
};
export const submit = (id: string, person?: Person) => expect(model.submit(id, person)).toEqual(OK);
export const requested = (...request: Parameters<typeof ask>) => {
  ask(...request);
  submit(request[0], request[2]);
};
export const asked = (request: string, number = 1) => model.request(request).lines.find((one) => one.line === number)!;
/** What a request line has ordered and open. */
export const stillAsked = (request: string, number = 1) => {
  const { ordered, open } = asked(request, number);
  return [ordered, open];
};
