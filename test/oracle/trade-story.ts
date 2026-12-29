/** Random orders, receipts, deliveries, returns and reservations: the part of `story.ts` that stage 2 adds. */
import type { Answer, Day, Model, Order, OrderLine, Return, TradeDocument } from './model';
import type { Item, LineRef, MovementLine, Partner, SalesPrice, SupplierItem } from './model';
import type { PermissionSet } from './roles';
import type { ForRef } from './stock';

export type OrderWho = 'sales' | 'purchasing' | 'clerk' | 'manager';
export type TradeStep =
  | { do: 'save order'; order: Order & { date: Day }; by: OrderWho }
  /** `anyway`: *Confirm anyway* is ticked (rule 46). */
  | { do: 'confirm'; order: string; anyway?: true; by: OrderWho }
  | { do: 'delete order' | 'reopen' | 'close order' | 'cancel' | 'reserve'; order: string; by: OrderWho }
  /** Of ticked lines, or of the whole order. */
  | { do: 'release'; order: string; lines?: number[]; by: OrderWho }
  | { do: 'change dates'; order: string; lines: number[]; due: Day | null; by: OrderWho }
  | { do: 'copy order'; order: string; as: string; by: OrderWho }
  /** Order on ticked reorder levels. The drafts it makes are known as `as-1`, `as-2` and so on, those of Deliver and Receive too. */
  | { do: 'order low'; levels: { item: string; warehouse: string }[]; as: string; supplier?: string; by: OrderWho }
  /** One run of the job of rule 43. */
  | { do: 'share out' }
  | { do: 'deliver' | 'receive'; lines: LineRef[]; as: string; by: OrderWho }
  | { do: 'save document'; document: TradeDocument & { date: Day }; by: OrderWho }
  | { do: 'save return'; back: Return & { date: Day }; by: OrderWho }
  | { do: 'fill delivery' | 'delete document' | 'post document'; document: string; by: OrderWho }
  | { do: 'reverse document'; document: string; as: string; date: Day; by: OrderWho }
  /** By the administrator: how much of an item may be received above the order, in percent, or delivered above it. */
  | { do: 'may exceed'; item: string; mayExceed: string }
  | { do: 'may be delivered above'; item: string; mayBeDeliveredAbove: string }
  /** By the administrator: *active* of a customer or supplier. */
  | { do: 'switch partner'; kind: 'customer' | 'supplier'; partner: Partner }
  /** By a stock manager: another expiry than the batch had. Like a batch that expires, it may take free stock below zero. */
  | { do: 'correct batch'; item: string; number: string; expires: Day }
  /** By the administrator: makes a service of an item that an order names, which rule 50 refuses. */
  | { do: 'make a service'; item: string };

/** What a story with orders needs besides the stockroom. */
export interface Market {
  customers: Partner[];
  suppliers: Partner[];
  prices: SalesPrice[];
  offers: SupplierItem[];
}
export const market = (today: Day, addDays: (day: Day, days: number) => Day): Market => ({
  customers: [{ code: 'CU1', address: 'Dock 1' }, { code: 'CU2', address: 'Dock 2', currency: 'JPY' }, { code: 'CU9', active: false }],
  suppliers: [{ code: 'SU1' }, { code: 'SU2', currency: 'KWD' }, { code: 'SU9', active: false }],
  prices: [
    { item: 'BOLT', unit: 'piece', currency: 'USD', from: addDays(today, -40), price: '0.05' },
    { item: 'BOLT', unit: 'box', currency: 'USD', from: addDays(today, -40), price: '9' },
    { item: 'BOLT', unit: 'piece', currency: 'USD', from: addDays(today, -4), price: '0.06' },
    { item: 'BOLT', unit: 'piece', currency: 'USD', customer: 'CU1', from: addDays(today, -8), price: '0.04455' },
    { item: 'LAMP', unit: 'piece', currency: 'USD', from: addDays(today, -40), price: '149.95' },
    { item: 'LAMP', unit: 'piece', currency: 'JPY', from: addDays(today, -40), price: '16500' },
    { item: 'PNT1', unit: 'litre', currency: 'USD', from: addDays(today, -40), price: '2.33333' },
    { item: 'PNT1', unit: 'litre', currency: 'JPY', from: addDays(today, -6), price: '355.5' },
    { item: 'WIRE', unit: 'metre', currency: 'USD', from: addDays(today, -40), price: '1.005' },
    { item: 'WIRE', unit: 'roll', currency: 'JPY', from: addDays(today, -40), price: '4100' },
    { item: 'RESN', unit: 'kilogram', currency: 'USD', from: addDays(today, -40), price: '12.345' },
    { item: 'RESN', unit: 'pail', currency: 'USD', customer: 'CU1', from: addDays(today, 1), price: '27' },
    { item: 'SEAL', unit: 'piece', currency: 'USD', from: addDays(today, -40), price: '0' },
    { item: 'FITT', unit: 'hour', currency: 'USD', from: addDays(today, -40), price: '65' },
    { item: 'FITT', unit: 'hour', currency: 'JPY', from: addDays(today, -40), price: '9750' },
  ],
  offers: [
    { item: 'BOLT', supplier: 'SU1', unit: 'box', currency: 'USD', price: '7.25' },
    { item: 'PNT1', supplier: 'SU1', unit: 'litre', currency: 'USD', price: '1.23456' },
    { item: 'WIRE', supplier: 'SU2', unit: 'metre', currency: 'KWD', price: '0.2335' },
    { item: 'LAMP', supplier: 'SU1', unit: 'piece', currency: 'USD', price: '80' },
    { item: 'RESN', supplier: 'SU2', unit: 'kilogram', currency: 'USD', price: '4' },
    { item: 'SEAL', supplier: 'SU2', unit: 'piece', currency: 'KWD' },
  ],
});

export function playTrade(model: Model, step: TradeStep): Answer {
  const by: PermissionSet[] = 'by' in step ? [step.by] : [];
  switch (step.do) {
    case 'save order': return model.saveOrder(step.order, by);
    case 'delete order': return model.deleteOrder(step.order, by);
    case 'confirm': return model.confirm(step.order, by, { anyway: step.anyway });
    case 'reopen': return model.reopen(step.order, by);
    case 'close order': return model.closeOrder(step.order, by);
    case 'cancel': return model.cancel(step.order, by);
    case 'reserve': return model.reserve(step.order, by);
    case 'release': return model.release(step.order, { lines: step.lines, by });
    case 'change dates': return model.changeDates(step.order, step.lines, step.due, by);
    case 'copy order': return model.copyOrder(step.order, step.as, by);
    case 'order low': return model.orderLow(step.levels, step.as, { supplier: step.supplier, by });
    case 'share out': return model.shareOut();
    case 'deliver': return model.deliver(step.lines, step.as, by);
    case 'receive': return model.receive(step.lines, step.as, by);
    case 'save document': return model.saveDocument(step.document, by);
    case 'save return': return model.saveReturn(step.back, by);
    case 'fill delivery': return model.fillDelivery(step.document, by);
    case 'delete document': return model.deleteDocument(step.document, by);
    case 'post document': return model.postDocument(step.document, by);
    case 'reverse document': return model.reverseDocument(step.document, step.as, { date: step.date, by });
    case 'may exceed': return model.saveItem({ ...model.item(step.item), mayExceed: step.mayExceed });
    case 'may be delivered above': return model.saveItem({ ...model.item(step.item), mayBeDeliveredAbove: step.mayBeDeliveredAbove });
    case 'switch partner': return step.kind === 'customer' ? model.saveCustomer(step.partner) : model.saveSupplier(step.partner);
    case 'correct batch': return model.saveBatch({ item: step.item, number: step.number, expires: step.expires });
    case 'make a service': return model.saveItem({ ...model.item(step.item), kind: 'service' });
  }
}

/** Each with a switch. Without `reservations` every order reserves by hand and no goods are bought for an order. */
export const TRADE_KINDS = ['order receipts', 'deliveries', 'returns', 'reservations'] as const;
export type TradeKind = (typeof TRADE_KINDS)[number];

/** What `story()` lends to the tellers below. */
export interface Tools {
  model: Model;
  tell: (step: TradeStep) => Answer;
  between: (from: number, to: number) => number;
  chance: (share: number) => boolean;
  pick: <T>(list: readonly T[]) => T;
  slip: (share: number) => boolean;
  on: (kind: 'batches' | 'fill batches' | 'reversal' | 'refusals' | 'dates in the past') => boolean;
  does: (kind: TradeKind) => boolean;
  /** Whether returns know what waits or is held of a receipt line (rule 213). */
  fromHolds?: boolean;
  /** With reservations for work orders: their materials that goods may be bought for. */
  wanting?: () => { item: string; warehouse: string; for: ForRef }[];
  newId: (letter: string) => string;
  today: () => Day;
  someDate: () => Day;
  addDays: (day: Day, days: number) => Day;
  items: (Item & { units?: Record<string, string> })[];
  warehouses: string[];
  batches: { item: string; number: string; expires?: Day }[];
  levels: { item: string; warehouse: string }[];
  /** With bills: the payment terms that an order may have instead of those of its partner. */
  terms?: string[];
  /** The active ones. */
  customers: Partner[];
  suppliers: Partner[];
  decimal: (whole: number, decimals: number) => string;
  inSteps: (item: string, quantity: string) => number;
  partOf: (item: string, most: number) => Pick<MovementLine, 'quantity' | 'unit'>;
  room: (item: string, warehouse: string, batch: string | null, date: Day) => number;
}

export function tradeTellers(tools: Tools): [weight: number, teller: () => void][] {
  const {
    model, tell, between, chance, pick, slip, on, does, newId, today, someDate, addDays, items, warehouses, batches, levels, customers,
    suppliers, terms, decimal, inSteps, partOf, room, fromHolds = false, wanting = () => [],
  } = tools;
  type Shown = ReturnType<Model['order']>;
  type ShownLine = Shown['lines'][number];
  const itemOf = (code: string) => items.find((item) => item.code === code)!;
  const isService = (code: string) => itemOf(code).kind === 'service';
  const isGood = (item: string, batch: string) => (batches.find((one) => one.item === item && one.number === batch)?.expires ?? today()) >= today();
  const wholeOf = (line: ShownLine, name: 'open' | 'reserved' | 'delivered' | 'returned') => inSteps(line.item, line[name]);

  const orders = (kind?: Order['kind']) => model.orders().map((id) => model.order(id)).filter((order) => !kind || order.kind === kind);
  const documents = () => model.documents().map((id) => model.document(id));
  const writer = (kind: Order['kind']): OrderWho => (slip(0.02) ? pick(['clerk', kind === 'sales' ? 'purchasing' : 'sales']) : kind === 'sales' ? 'sales' : 'purchasing');
  const reserver = (): OrderWho => (slip(0.05) ? 'clerk' : pick(['sales', 'manager']));
  const someOf = <T>(list: T[], most: number) => {
    const left = [...list];
    return Array.from({ length: Math.min(left.length, between(1, most)) }, () => left.splice(between(0, left.length - 1), 1)[0]);
  };

  // ---- Orders ----

  const newLine = (kind: Order['kind'], date: Day): OrderLine => {
    const item = pick(items);
    const links = kind === 'purchase' && does('reservations') && chance(0.5)
      ? orders('sales').filter(({ status }) => status === 'confirmed').flatMap(({ id, lines }) => lines
        .filter((line) => line.item === item.code && Number(line.open) > Number(line.reserved))
        .map(({ line, warehouse }) => ({ warehouse: warehouse!, for: { order: id, line } as ForRef }))).concat(wanting().filter((one) => one.item === item.code))
      : [];
    const link = links.length > 0 ? pick(links) : undefined;
    const asked = chance(0.6) || !item.units ? 40 : 4 * Math.max(...Object.values(item.units).map(Number));
    return {
      item: item.code,
      ...partOf(item.code, asked * 10 ** item.decimals),
      ...(item.kind === 'service' ? {} : { warehouse: link && chance(0.9) ? link.warehouse : pick(warehouses) }),
      ...(chance(0.4) ? {} : { price: decimal(between(0, 99_999_999), 5) }),
      ...(chance(0.2) ? { discount: decimal(between(1, 10_000), 2) } : {}),
      ...(chance(0.6) ? { due: addDays(date, between(0, 15)) } : {}),
      ...(link ? { for: link.for } : {}),
    };
  };

  /** Breaks a rule that Confirm checks. */
  const spoil = (order: Order & { date: Day }): Order & { date: Day } => {
    const [first, ...rest] = order.lines;
    const withFirst = (patch: Partial<OrderLine>) => ({ ...order, lines: [{ ...first, ...patch }, ...rest] });
    return pick([
      { ...order, lines: [] },
      { ...order, date: addDays(today(), 1), lines: order.lines.map((line) => ({ ...line, due: undefined })) },
      { ...order, partner: order.kind === 'sales' ? 'CU9' : 'SU9' },
      withFirst({ quantity: '0' }),
      withFirst({ due: addDays(order.date, -1) }),
      withFirst({ warehouse: isService(first.item) ? warehouses[0] : undefined }),
      withFirst({ price: '-1' }),
      withFirst({ price: '1.000001' }),
      withFirst({ price: '1', discount: '100.01' }),
    ]);
  };

  const tellOrder = (kind: Order['kind']) => {
    const id = newId(kind === 'sales' ? 'S' : 'P');
    const date = someDate();
    const order: Order & { date: Day } = {
      id, kind, date, partner: pick(kind === 'sales' ? customers : suppliers).code,
      ...(kind === 'sales' && (!does('reservations') || chance(0.25)) ? { reserve: 'by hand' } : {}),
      ...(kind === 'sales' && chance(0.3) ? { address: 'Site' } : {}),
      ...(terms && chance(0.5) ? { terms: pick([...terms, null]) } : {}),
      lines: Array.from({ length: between(1, 4) }, () => newLine(kind, date)),
    };
    if (tell({ do: 'save order', order: slip(0.08) ? spoil(order) : order, by: writer(kind) }).ok && !chance(0.1)) {
      tell({ do: 'confirm', order: id, by: writer(kind) });
    }
  };

  /** The order as it would be saved again: lines keep their prices. */
  const again = ({ id, kind, partner, date, lines }: Shown): Order & { date: Day } => ({
    id, kind, partner, date,
    lines: lines.map(({ line, item, quantity, unit, warehouse, discount, due, for: link }) => ({
      line, item, quantity, unit, discount, warehouse: warehouse ?? undefined, due: due ?? undefined, for: link ?? undefined,
    })),
  });
  const edit = (order: Shown) => {
    const next = again(order);
    const line = pick(next.lines.length > 0 ? next.lines : [newLine(order.kind, order.date)]);
    const before = order.lines.find((one) => one.line === line.line);
    const others = next.lines.filter((one) => one !== line);
    const inBase = (whole: number): OrderLine => ({ ...line, unit: itemOf(line.item).unit, quantity: decimal(whole, itemOf(line.item).decimals) });
    const ordered = before ? inSteps(line.item, before.ordered) : 0;
    const kept = before ? wholeOf(before, 'delivered') : 0;
    next.lines = pick([
      () => [...next.lines, newLine(order.kind, order.date)],
      () => [...others, { ...line, price: decimal(between(1, 9_999_999), 5) }],
      () => [...others, inBase(ordered + between(1, 20) * 10 ** itemOf(line.item).decimals)],
      () => [...others, inBase(slip(0.3) ? between(0, ordered) : between(Math.min(kept, ordered), ordered))],
      // Exactly what was delivered: the rest is not coming.
      () => [...others, inBase(kept)],
      () => others,
      () => (slip(0.5) ? [...others, { ...line, item: 'WIRE', unit: 'metre', quantity: '1' }] : next.lines),
      () => next.lines,
    ])();
    // Another currency goes only on a draft without lines that was never confirmed.
    const otherCurrency = { currency: pick(['USD', 'JPY', 'KWD'].filter((one) => one !== order.currency)) };
    if (order.revision === 0 ? chance(0.3) : slip(0.1)) {
      if (order.revision === 0 && chance(0.7) || slip(0.3)) tell({ do: 'save order', order: { ...next, lines: [] }, by: writer(order.kind) });
      if (model.order(order.id).lines.length === 0 || slip(0.5)) Object.assign(next, otherCurrency, { lines: next.lines.map((one) => ({ ...one, line: undefined })) });
    }
    tell({ do: 'save order', order: next, by: writer(order.kind) });
  };
  const tellChange = () => {
    const known = orders().filter(({ status }) => status === 'confirmed' || status === 'closed' || slip(0.1));
    if (known.length === 0) return;
    const { id, kind } = pick(known);
    if (!tell({ do: 'reopen', order: id, by: writer(kind) }).ok) return;
    for (let edits = between(0, 2); edits > 0; edits--) edit(model.order(id));
    // Some stay reopened for a while.
    if (chance(0.75)) tell({ do: 'confirm', order: id, by: writer(kind) });
  };
  const tellDraftOrder = () => {
    const drafts = orders().filter(({ status }) => status === 'draft');
    if (drafts.length === 0) return;
    const order = pick(drafts);
    if (chance(0.3)) edit(order);
    if (order.revision === 0 && chance(0.2)) tell({ do: 'delete order', order: order.id, by: writer(order.kind) });
    else tell({ do: 'confirm', order: order.id, by: writer(order.kind) });
  };
  const tellEnd = () => {
    const known = orders().filter(({ status }) => status === 'confirmed' || status === 'draft' || slip(0.1));
    if (known.length === 0) return;
    const { id, kind, lines } = pick(known);
    const untouched = lines.every((line) => Number(line.delivered) === 0);
    tell({ do: untouched && chance(0.6) || slip(0.1) ? 'cancel' : 'close order', order: id, by: writer(kind) });
  };
  const tellCopyOrDates = () => {
    const known = orders();
    if (known.length === 0) return;
    const { id, kind, status, date, lines } = pick(known);
    if (chance(0.3)) tell({ do: 'copy order', order: id, as: newId(kind === 'sales' ? 'S' : 'P'), by: writer(kind) });
    else if ((status === 'confirmed' || slip(0.1)) && lines.length > 0) {
      const due = chance(0.2) ? null : addDays(date, slip(0.1) ? -1 : between(0, 15));
      tell({ do: 'change dates', order: id, lines: someOf(lines, 2).map(({ line }) => line), due, by: writer(kind) });
    }
  };
  const tellReserving = () => {
    if (chance(0.5)) return void tell({ do: 'share out' });
    const known = orders('sales').filter(({ status }) => status === 'confirmed' || slip(0.2));
    if (known.length === 0) return;
    const order = pick(known);
    const some = chance(0.4) && order.lines.length > 0 ? { lines: someOf(order.lines, 2).map(({ line }) => line) } : {};
    tell(chance(0.5) ? { do: 'reserve', order: order.id, by: reserver() } : { do: 'release', order: order.id, ...some, by: reserver() });
  };
  const tellOrderLow = () => {
    if (levels.length === 0) return;
    tell({ do: 'order low', levels: someOf(levels, 2), as: newId('P'), ...(chance(0.3) ? { supplier: pick(suppliers).code } : {}), by: writer('purchase') });
  };

  // ---- Receipts, deliveries and returns ----

  const saver = (side: Order['kind']): OrderWho => pick(['clerk', 'manager', side === 'sales' ? 'sales' : 'purchasing']);
  const postIt = (id: string) => {
    const document = model.document(id);
    const servicesOnly = document.lines.every((line) => isService(line.item));
    const expiredSince = document.side === 'sales' && document.kind === 'delivery' && document.lines.some(({ item, batch }) => batch !== undefined && !isGood(item, batch));
    const by: OrderWho = expiredSince && !slip(0.2) ? 'manager'
      : document.kind === 'delivery' && (servicesOnly ? chance(0.5) : slip(0.02)) ? 'sales'
      : slip(0.02) ? 'purchasing' : pick(['clerk', 'manager']);
    const answer = tell({ do: 'post document', document: id, by });
    if (!answer.ok && chance(0.6)) tell({ do: 'delete document', document: id, by: 'manager' });
    if (answer.ok && slip(0.03)) tell({ do: 'post document', document: id, by: 'manager' });
  };
  /** A batch for goods that come in. */
  const batchFor = (item: string) => pick(batches.filter((one) => one.item === item)).number;

  const openLines = (kind: Order['kind']) =>
    orders(kind).filter(({ status }) => status === 'confirmed').flatMap((order) => order.lines.filter((line) => Number(line.open) > 0).map((line) => ({ order, line })));
  type OpenLine = ReturnType<typeof openLines>[number];
  const tellProposal = (kind: 'deliver' | 'receive') => {
    const open = openLines(kind === 'deliver' ? 'sales' : 'purchase');
    if (open.length === 0) return;
    const { order } = pick(open);
    // Now and then a line that is not on the list, as its order is not confirmed.
    const notConfirmed = orders(order.kind).filter(({ status }) => status !== 'confirmed').flatMap((one) => one.lines.map((line) => ({ order: one, line })));
    const ticked = [
      ...(chance(0.6) ? open.filter((one) => one.order.id === order.id) : someOf(open, 5)),
      ...(chance(0.15) && notConfirmed.length > 0 ? someOf(notConfirmed, 2) : []),
    ];
    const side = kind === 'deliver' ? 'sales' : 'purchase';
    const answer = tell({ do: kind, lines: ticked.map((one) => ({ order: one.order.id, line: one.line.line })), as: newId('D'), by: saver(side) });
    if (!answer.ok) return;
    for (const id of answer.made ?? []) {
      const { address: _address, status: _status, side: _side, reverses: _reverses, of: _of, ...document } = model.document(id);
      if (document.lines.some(({ item, batch }) => itemOf(item).batches && batch === undefined)) {
        if (kind === 'deliver' && on('fill batches')) tell({ do: 'fill delivery', document: id, by: saver(side) });
        else {
          const lines = document.lines.map((line) => ({ ...line, ...(itemOf(line.item).batches ? { batch: batchFor(line.item) } : {}) }));
          const kept = lines.map(({ line, order, orderLine, quantity, unit, batch }) => ({ line, order, orderLine, quantity, unit, batch }));
          tell({ do: 'save document', document: { ...document, kind: kind === 'deliver' ? 'delivery' : 'receipt', lines: kept }, by: saver(side) });
        }
      }
      // Some drafts are left lying and hold their goods.
      if (chance(0.9)) postIt(id);
    }
  };

  /** Written by hand: another quantity, date, batch or warehouse than the app would propose. */
  const tellByHand = (kind: TradeDocument['kind']) => {
    const open = openLines(kind === 'delivery' ? 'sales' : 'purchase');
    if (open.length === 0) return;
    const { order } = pick(open);
    const others = slip(0.05);
    const mine = open.filter((one) => others || one.order.partner === order.partner);
    const first = pick(mine);
    const warehouse = first.line.warehouse === null || chance(0.15) ? pick(warehouses) : first.line.warehouse;
    const date = someDate();
    const lines = someOf(mine, 3).flatMap(({ order: { id }, line }) => {
      const { decimals, batches: tracked } = itemOf(line.item);
      const holding = model.balances().filter((one) => one.item === line.item && one.warehouse === warehouse && (one.batch === null || isGood(line.item, one.batch) || chance(0.2)));
      if (kind === 'delivery' && !isService(line.item) && holding.length === 0) return [];
      const batch = !tracked ? undefined : kind === 'delivery' ? pick(holding).batch! : batchFor(line.item);
      const free = inSteps(line.item, model.available(line.item, warehouse).free) + (line.warehouse === warehouse ? wholeOf(line, 'reserved') : 0);
      const most = kind === 'receipt' || isService(line.item) ? wholeOf(line, 'open')
        : Math.min(wholeOf(line, 'open'), ...(slip(0.1) ? [] : [free, room(line.item, warehouse, batch ?? null, date)]));
      if (most <= 0) return [];
      const whole = slip(0.05) ? most * 2 + 1 : chance(0.4) ? most : between(1, most);
      // A little more than ordered, where that is allowed.
      const { mayExceed = 0, mayBeDeliveredAbove = 0 } = model.item(line.item);
      const extra = kind === 'delivery' ? (whole === wholeOf(line, 'open') ? Math.floor((whole * Number(mayBeDeliveredAbove)) / 100) : 0)
        : Number(mayExceed) > 0 && chance(0.3) ? Math.floor(whole / 50) : 0;
      const unitOfOrder = Number(line.quantity) > 0 && chance(0.2) && whole === most && line.delivered === '0' && line.ordered === line.open;
      return [{
        order: id, orderLine: line.line, ...(batch === undefined ? {} : { batch }),
        ...(unitOfOrder ? { quantity: line.quantity, unit: line.unit } : { quantity: decimal(whole + extra, decimals) }),
      }];
    });
    if (lines.length === 0) return;
    const id = newId('D');
    const servicesOnly = lines.every((line) => isService(model.order(line.order).lines.find((one) => one.line === line.orderLine)!.item));
    const document = { id, kind, partner: order.partner, date, ...(servicesOnly ? {} : { warehouse }), lines };
    if (tell({ do: 'save document', document: slip(0.03) ? { ...document, date: addDays(today(), 1) } : document, by: saver(kind === 'delivery' ? 'sales' : 'purchase') }).ok) postIt(id);
  };

  /** What of a line of a receipt waits or is held, and goes back only from its hold. Now and then that is forgotten. */
  const keptOf = (document: string, line: number, item: string) => {
    if (!fromHolds) return 0;
    const { quality } = model;
    const kept = [
      ...quality.inspections().map((id) => quality.inspection(id)).filter(({ status }) => status === 'open' || status === 'in progress'),
      ...quality.holds().map((id) => quality.hold(id)).map((one) => ({ ...one, quantity: one.left })),
    ].filter(({ isGoods, source }) => isGoods && source?.document === document && source.line === line).reduce((sum, { quantity }) => sum + inSteps(item, quantity), 0);
    return kept > 0 && slip(0.2) ? 0 : kept;
  };
  const tellReturn = () => {
    const sent = documents().filter(({ status, kind }) => status === 'posted' && kind !== 'return');
    if (sent.length === 0) return;
    const original = pick(sent);
    const isOut = original.side === 'purchase';
    const warehouse = chance(0.2) ? pick(warehouses) : original.warehouse;
    const date = original.date <= today() && chance(0.7) ? today() : slip(0.1) ? addDays(original.date, -1) : original.date;
    const back = documents().filter(({ of, status }) => of === original.id && status === 'posted').flatMap(({ lines }) => lines);
    const lines = someOf(original.lines, 2).flatMap((line) => {
      if (isService(line.item)) return slip(0.2) ? [{ returns: line.line, quantity: '1' }] : [];
      const came = back.filter((one) => one.returns === line.line).reduce((sum, one) => sum + inSteps(line.item, one.baseQuantity!), 0);
      const left = inSteps(line.item, line.baseQuantity!) - came - keptOf(original.id, line.line, line.item);
      const most = isOut && !slip(0.1) ? Math.min(left, room(line.item, warehouse!, line.batch ?? null, date)) : left;
      if (most <= 0 && !slip(0.1)) return [];
      const whole = slip(0.05) ? left + 1 : between(1, Math.max(1, most));
      const open = model.order(line.order).status === 'confirmed' || slip(0.2);
      return [{ returns: line.line, quantity: decimal(whole, itemOf(line.item).decimals), ...(open && chance(0.5) ? { replacement: true } : {}) }];
    });
    if (lines.length === 0) return;
    const id = newId('D');
    if (tell({ do: 'save return', back: { id, of: original.id, warehouse, date, lines }, by: saver(original.side) }).ok) postIt(id);
  };

  const tellReversal = () => {
    const wanted = documents().filter(({ status }) => status === 'posted' || (status !== 'draft' && slip(0.05)));
    if (wanted.length === 0) return;
    const { id, date } = pick(wanted);
    tell({ do: 'reverse document', document: id, as: newId('D'), date: slip(0.05) ? addDays(date, -1) : chance(0.2) ? date : today(), by: slip(0.05) ? 'clerk' : 'manager' });
  };
  const tellOldDraft = () => {
    const drafts = documents().filter(({ status }) => status === 'draft');
    if (drafts.length === 0) return;
    const { id } = pick(drafts);
    if (chance(0.5)) postIt(id);
    else tell({ do: 'delete document', document: id, by: 'manager' });
  };
  const tellMore = () => {
    const [item, hundredths] = [pick(['WIRE', 'BOLT']), chance(0.2) ? 0 : between(1, 1000)];
    const percent = decimal(hundredths, 2);
    // 0 takes back what is there, by nothing that would take a die more.
    const isReceived = hundredths === 0 ? Number(model.item(item).mayBeDeliveredAbove ?? 0) === 0 : hundredths % 2 === 0;
    tell(isReceived ? { do: 'may exceed', item, mayExceed: percent } : { do: 'may be delivered above', item, mayBeDeliveredAbove: percent });
  };

  const tellMasterData = () => {
    const what = between(1, 3);
    if (what === 1) {
      const kind = pick(['customer', 'supplier'] as const);
      tell({ do: 'switch partner', kind, partner: { ...pick(kind === 'customer' ? customers : suppliers), active: chance(0.6) } });
    } else if (what === 2) {
      const correctable = batches.filter(({ item, number }) => ['R3', 'S1'].includes(number) && items.some(({ code }) => code === item));
      if (correctable.length === 0) return;
      const batch = pick(correctable);
      batch.expires = addDays(today(), between(-3, 20));
      tell({ do: 'correct batch', item: batch.item, number: batch.number, expires: batch.expires });
    } else if (slip(0.5)) {
      const named = orders().flatMap(({ lines }) => lines).filter(({ item }) => !isService(item));
      if (named.length > 0) tell({ do: 'make a service', item: pick(named).item });
    }
  };

  return [
    [9, () => tellOrder('sales')],
    [7, () => tellOrder('purchase')],
    [6, tellChange],
    [3, tellDraftOrder],
    [2, tellEnd],
    [2, tellCopyOrDates],
    [1, tellOrderLow],
    [1, tellMore],
    [2, tellMasterData],
    ...(does('reservations') ? [[4, tellReserving] satisfies [number, () => void]] : []),
    ...(does('order receipts') ? [[5, () => tellProposal('receive')], [5, () => tellByHand('receipt')]] satisfies [number, () => void][] : []),
    ...(does('deliveries') ? [[6, () => tellProposal('deliver')], [6, () => tellByHand('delivery')]] satisfies [number, () => void][] : []),
    ...(does('order receipts') || does('deliveries') ? [[2, tellOldDraft]] satisfies [number, () => void][] : []),
    ...(does('returns') ? [[4, tellReturn]] satisfies [number, () => void][] : []),
    ...(on('reversal') ? [[3, tellReversal]] satisfies [number, () => void][] : []),
  ];
}
