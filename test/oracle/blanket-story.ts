/** Random blanket orders, and orders that are taken from them: the part of `story.ts` that part 7B of stage 7 adds. */
import type { Answer, BlanketOrder, Day, Decimal, Item, LineRef, Model, MovementLine, Order, OrderLine, Partner } from './model';
import type { PermissionSet } from './roles';
import type { TradeStep } from './trade-story';

type Writer = 'sales' | 'purchasing' | 'clerk';
export type BlanketStep =
  | { do: 'save blanket'; blanket: BlanketOrder; by: Writer }
  | { do: 'confirm blanket' | 'reopen blanket' | 'close blanket' | 'cancel blanket' | 'delete blanket'; blanket: string; by: Writer }
  /** The drafts are known as `as-1`, `as-2` and so on, by the numbers of the blanket orders. `quantity`: of one ticked line, in the agreed unit. */
  | { do: 'call off'; what: (string | LineRef)[]; as: string; quantity?: Decimal; by: Writer }
  /**
   * An order whose lines may choose a blanket order or empty the field, where `blanket` is given. The lines are saved in the order of their numbers;
   * `isImport`: by one import, which changes lines first and whose new lines do not see each other.
   */
  | { do: 'save order from blanket'; order: Order; isImport?: boolean; by: Writer };
export const BLANKET_STEPS = new Set<string>([
  'save blanket', 'confirm blanket', 'reopen blanket', 'close blanket', 'cancel blanket', 'delete blanket', 'call off', 'save order from blanket',
] satisfies BlanketStep['do'][]);

export function playBlanket(model: Model, step: BlanketStep): Answer {
  const by: PermissionSet[] = [step.by];
  switch (step.do) {
    case 'save blanket': return model.blanket.save(step.blanket, by);
    case 'confirm blanket': return model.blanket.confirm(step.blanket, by);
    case 'reopen blanket': return model.blanket.reopen(step.blanket, by);
    case 'close blanket': return model.blanket.close(step.blanket, by);
    case 'cancel blanket': return model.blanket.cancel(step.blanket, by);
    case 'delete blanket': return model.blanket.delete(step.blanket, by);
    case 'call off': return model.blanket.callOff(step.what, step.as, { quantity: step.quantity, by });
    case 'save order from blanket': return step.isImport ? model.importOrder(step.order, by) : model.saveOrder(step.order, by);
  }
}

/** What `story()` lends to the tellers below. */
export interface BlanketTools {
  model: Model;
  tell: (step: BlanketStep | TradeStep) => Answer;
  between: (from: number, to: number) => number;
  chance: (share: number) => boolean;
  pick: <T>(list: readonly T[]) => T;
  slip: (share: number) => boolean;
  newId: (letter: string) => string;
  today: () => Day;
  addDays: (day: Day, days: number) => Day;
  decimal: (whole: number, decimals: number) => string;
  partOf: (item: string, most: number) => Pick<MovementLine, 'quantity' | 'unit'>;
  items: (Item & { units?: Record<string, string> })[];
  warehouses: string[];
  /** The active ones. */
  customers: Partner[];
  suppliers: Partner[];
}

export function blanketTellers(tools: BlanketTools): [weight: number, teller: () => void][] {
  const { model, tell, between, chance, pick, slip, newId, today, addDays, decimal, partOf, items, warehouses, customers, suppliers } = tools;
  type Shown = NonNullable<ReturnType<Model['blanket']['order']>>;
  const blankets = (...statuses: Shown['status'][]) => model.blanket.orders().map((id) => model.blanket.order(id)!).filter(({ status }) => statuses.length === 0 || statuses.includes(status));
  const writer = (kind: Order['kind']): Writer => (slip(0.02) ? 'clerk' : kind === 'sales' ? 'sales' : 'purchasing');
  const itemOf = (code: string) => items.find((item) => item.code === code);
  const isService = (code: string) => itemOf(code)?.kind === 'service';
  const most = (item: Item) => 120 * 10 ** item.decimals;
  const price = () => decimal(between(1, 999_999), 5);
  const percent = () => (chance(0.4) ? { discount: decimal(between(1, 3000), 2) } : {});

  const newLines = (count: number, not: string[] = []) => {
    const left = items.filter(({ code }) => !not.includes(code));
    return Array.from({ length: Math.min(count, left.length) }, () => {
      const [item] = left.splice(between(0, left.length - 1), 1);
      return { item: item.code, ...partOf(item.code, most(item)), price: price(), ...percent() };
    });
  };
  const spoil = (blanket: BlanketOrder): BlanketOrder => {
    const [first, ...rest] = blanket.lines;
    return pick([
      { ...blanket, lines: [] },
      { ...blanket, through: undefined },
      { ...blanket, lines: [first, ...rest, first] },
      { ...blanket, lines: [{ ...first, price: undefined }, ...rest] },
      { ...blanket, lines: [{ ...first, quantity: '0' }, ...rest] },
    ]);
  };
  const tellBlanket = () => {
    const kind = pick(['sales', 'purchase'] as const);
    const id = newId('B');
    const from = addDays(today(), slip(0.1) ? 1 : -between(0, 12));
    const blanket: BlanketOrder = {
      id, kind, partner: pick(kind === 'sales' ? customers : suppliers).code, from, through: addDays(from, between(0, 25)), ...(chance(0.8) ? { warehouse: pick(warehouses) } : {}),
      lines: newLines(between(1, 4)),
    };
    if (tell({ do: 'save blanket', blanket: slip(0.1) ? spoil(blanket) : blanket, by: writer(kind) }).ok && chance(0.95)) tell({ do: 'confirm blanket', blanket: id, by: writer(kind) });
  };
  /** Another quantity, price, day or line. */
  const changed = ({ id, kind, partner, lines }: Shown): BlanketOrder => {
    const kept = lines.map(({ line, item, quantity, unit }) => ({ line, item, quantity, unit }));
    const at = between(0, Math.max(0, kept.length - 1));
    const put = (patch: Partial<BlanketOrder['lines'][number]>) => ({ lines: kept.map((line, index) => (index === at ? { ...line, ...patch } : line)) });
    const { line, item } = lines[at] ?? { line: 0, item: '' };
    const taken = lines[at] && itemOf(item)?.unit === lines[at].unit ? { quantity: lines[at].taken } : { price: price() };
    const patch = pick<() => Partial<BlanketOrder>>([
      () => put(taken),
      () => put(itemOf(item) ? partOf(item, most(itemOf(item)!)) : {}),
      () => put({ price: price(), ...percent() }),
      () => put({ quantity: '0' }),
      () => ({ through: addDays(today(), between(-1, 9)) }),
      () => ({ lines: kept.filter((one) => one.line !== line) }),
      () => ({ lines: [...kept, ...newLines(1, lines.filter(({ quantity }) => quantity !== '0').map((one) => one.item))] }),
    ])();
    return { id, kind, partner, lines: kept, ...patch };
  };
  const tellChange = () => {
    const known = blankets('confirmed', 'closed', ...(slip(0.1) ? ['cancelled'] as const : []));
    if (known.length === 0) return;
    const { id, kind } = pick(known);
    if (!tell({ do: 'reopen blanket', blanket: id, by: writer(kind) }).ok) return;
    if (chance(0.8)) tell({ do: 'save blanket', blanket: changed(model.blanket.order(id)!), by: writer(kind) });
    if (chance(0.75)) tell({ do: 'confirm blanket', blanket: id, by: writer(kind) });
  };
  const tellDraft = () => {
    const known = blankets('draft');
    if (known.length === 0) return;
    const blanket = pick(known);
    if (chance(0.3)) tell({ do: 'save blanket', blanket: changed(blanket), by: writer(blanket.kind) });
    tell({ do: blanket.revision === 0 && chance(0.2) ? 'delete blanket' : 'confirm blanket', blanket: blanket.id, by: writer(blanket.kind) });
  };
  const tellEnd = () => {
    const known = blankets('draft', 'confirmed');
    if (known.length === 0) return;
    const { id, kind, lines } = pick(known);
    tell({ do: lines.every(({ taken }) => taken === '0') || slip(0.2) ? pick(['cancel blanket', 'close blanket']) : 'close blanket', blanket: id, by: writer(kind) });
  };

  /** About as much as is left, often a part of it and now and then more. */
  const some = ({ item, left }: Shown['lines'][number]): Pick<OrderLine, 'quantity' | 'unit'> => {
    const { decimals } = itemOf(item)!;
    const whole = Math.round(Number(left) * 10 ** decimals);
    if (whole <= 0) return partOf(item, 5 * 10 ** decimals);
    if (chance(0.15)) return { quantity: decimal(whole, decimals) };
    return partOf(item, chance(0.1) ? 2 * whole + 5 : whole);
  };
  const lineFrom = (line: Shown['lines'][number]): OrderLine => ({
    item: line.item, ...some(line), ...(isService(line.item) ? {} : { warehouse: pick(warehouses) }), ...(chance(0.15) ? { price: price() } : {}), ...(chance(0.1) ? { discount: '7.5' } : {}),
  });
  const known = ({ lines }: Shown) => lines.filter(({ item }) => itemOf(item) !== undefined);
  const tellOrder = () => {
    const running = blankets('confirmed', ...(chance(0.15) ? ['draft', 'closed'] as const : [])).filter((one) => known(one).length > 0);
    if (running.length === 0) return;
    const blanket = pick(running);
    const id = newId(blanket.kind === 'sales' ? 'S' : 'P');
    const lines = Array.from({ length: between(1, 3) }, () => lineFrom(pick(known(blanket))));
    const date = addDays(today(), -(chance(0.7) ? 0 : between(1, 12)));
    const order: Order = { id, kind: blanket.kind, partner: chance(0.9) ? blanket.partner : pick(blanket.kind === 'sales' ? customers : suppliers).code, date, lines };
    if (tell({ do: 'save order from blanket', order, ...(chance(0.2) ? { isImport: true } : {}), by: writer(blanket.kind) }).ok && chance(0.75)) {
      tell({ do: 'confirm', order: id, by: writer(blanket.kind) });
    }
  };
  /** The link of a line is chosen, emptied or left; or the draft goes to somebody else, or gets another date. */
  const tellLink = () => {
    const live = model.orders().map((id) => model.order(id)).filter(({ status, lines }) => (status === 'draft' || (status === 'confirmed' && chance(0.3))) && lines.length > 0);
    if (live.length === 0) return;
    const { id, kind, status } = pick(live);
    if (status === 'confirmed' && !tell({ do: 'reopen', order: id, by: writer(kind) }).ok) return;
    const { partner, date, revision, lines } = model.order(id);
    const target = pick(lines);
    const fitting = blankets().filter((one) => one.kind === kind && (one.partner === partner || slip(0.1)))
      .flatMap((one) => one.lines.filter(({ item }) => item === target.item).map(({ line }) => ({ order: one.id, line })));
    const patch: Partial<OrderLine> = pick<() => Partial<OrderLine>>([
      () => ({ blanket: null }),
      () => (fitting.length > 0 ? { blanket: pick(fitting) } : {}),
      () => (fitting.length > 0 ? { blanket: pick(fitting), price: price() } : {}),
      () => ({ price: null }),
      () => ({ discount: decimal(between(0, 2000), 2) }),
      () => ({ unit: itemOf(target.item)?.unit, ...partOf(target.item, 20 * 10 ** (itemOf(target.item)?.decimals ?? 0)) }),
    ])();
    const kept = lines.map(({ line, item, quantity, unit, warehouse, due, for: link, request }): OrderLine => ({
      line, item, quantity, unit, warehouse: warehouse ?? undefined, due: due ?? undefined, for: link ?? undefined, request: request ?? undefined, ...(line === target.line && itemOf(item) ? patch : {}),
    }));
    // Without a discount: a line that names no blanket order would lose the one it has.
    const withDiscounts = kept.map((line) => ({ discount: lines.find((one) => one.line === line.line)!.discount, ...line }));
    const other = revision === 0 && chance(0.2) ? pick(kind === 'sales' ? customers : suppliers).code : partner;
    // An import that changes the line brings another one for the same item.
    const isImport = other === partner && itemOf(target.item) !== undefined && chance(0.25);
    const brought = isImport ? [{ item: target.item, ...partOf(target.item, 20 * 10 ** itemOf(target.item)!.decimals), ...(target.warehouse ? { warehouse: target.warehouse } : {}) }] : [];
    const order: Order = { id, kind, partner: other, date: chance(0.15) ? today() : date, lines: isImport && chance(0.5) ? [...brought, ...withDiscounts] : [...withDiscounts, ...brought] };
    tell({ do: 'save order from blanket', order, ...(isImport ? { isImport } : {}), by: writer(kind) });
    if (chance(0.7)) tell({ do: 'confirm', order: id, by: writer(kind) });
  };
  const tellCallOff = () => {
    const all = blankets('confirmed', ...(chance(0.2) ? ['draft', 'closed'] as const : []));
    if (all.length === 0) return;
    const { id, kind, lines } = pick(all);
    const as = newId(kind === 'sales' ? 'S' : 'P');
    if (chance(0.4) && lines.length > 0) {
      const line = pick(lines);
      tell({ do: 'call off', what: [{ order: id, line: line.line }], as, quantity: between(1, 9), by: writer(kind) });
    } else tell({ do: 'call off', what: all.filter((one) => one.kind === kind && (one.id === id || chance(0.3))).map((one) => one.id), as, by: writer(kind) });
    if (model.orders().includes(`${as}-1`) && chance(0.7)) tell({ do: 'confirm', order: `${as}-1`, by: writer(kind) });
  };
  /**
   * Goods of a line that takes from a blanket order come back for good after its order was closed, or before it is confirmed again; often the return
   * is reversed then.
   */
  const tellBack = () => {
    const sent = model.documents().map((id) => model.document(id)).filter(({ status, kind }) => status === 'posted' && kind !== 'return').flatMap((document) => document.lines
      .filter(({ item }) => !isService(item)).map((line) => ({ document, line, order: model.order(line.order) })))
      .filter(({ line, order }) => order.lines.some((one) => one.line === line.orderLine && one.confirmedFor) && (order.status === 'confirmed' || order.status === 'closed'));
    if (sent.length === 0) return;
    const { document, line, order } = pick(sent);
    const by = writer(order.kind);
    if (order.status === 'confirmed' && chance(0.5) && !tell({ do: 'close order', order: order.id, by }).ok) return;
    const back = newId('D');
    const decimals = itemOf(line.item)?.decimals ?? 0;
    const quantity = decimal(between(1, Math.max(1, Math.round(Number(line.baseQuantity) * 10 ** decimals))), decimals);
    if (!tell({ do: 'save return', back: { id: back, of: document.id, warehouse: document.warehouse, date: today(), lines: [{ returns: line.line, quantity }] }, by: 'clerk' }).ok) return;
    if (!tell({ do: 'post document', document: back, by: 'manager' }).ok) return void tell({ do: 'delete document', document: back, by: 'manager' });
    if (model.order(order.id).status === 'confirmed' && tell({ do: 'reopen', order: order.id, by }).ok) tell({ do: 'confirm', order: order.id, by });
    if (chance(0.6)) tell({ do: 'reverse document', document: back, as: newId('D'), date: today(), by: 'manager' });
  };
  /** Rules 324 and 325: an order is confirmed, the blanket order comes later, and its line is chosen on the order, which is then confirmed or closed. */
  const tellGivenLater = () => {
    const without = model.orders().map((id) => model.order(id)).filter(({ status }) => status === 'confirmed')
      .flatMap((order) => order.lines.filter(({ item, blanket }) => !blanket && itemOf(item) !== undefined).map((line) => ({ order, line })));
    if (without.length === 0) return;
    const { order: { id, kind, partner, currency, date, lines }, line: { line, item, ordered } } = pick(without);
    const by = writer(kind);
    const blanket = newId('B');
    const agreed = { id: blanket, kind, partner, currency, from: date, through: addDays(today(), 5), lines: [{ item, quantity: ordered, unit: itemOf(item)!.unit, price: price(), ...percent() }] };
    if (!tell({ do: 'save blanket', blanket: agreed, by }).ok || !tell({ do: 'confirm blanket', blanket, by }).ok || !tell({ do: 'reopen', order: id, by }).ok) return;
    const kept = lines.map((one): OrderLine => ({
      line: one.line, item: one.item, quantity: one.quantity, unit: one.unit, warehouse: one.warehouse ?? undefined, due: one.due ?? undefined, discount: one.discount,
      for: one.for ?? undefined, request: one.request ?? undefined, ...(one.line === line ? { blanket: { order: blanket, line: 1 } } : {}),
    }));
    tell({ do: 'save order from blanket', order: { id, kind, partner, date, lines: kept }, by });
    tell({ do: chance(0.4) ? 'close order' : 'confirm', order: id, by });
  };
  return [[2, tellGivenLater], [7, tellBlanket], [6, tellBack], [4, tellChange], [2, tellDraft], [1, tellEnd], [14, tellOrder], [6, tellLink], [4, tellCallOff]];
}
