/**
 * Blanket orders: rules 321 to 329 of docs/stages/07/design.md, part 7B, written from the design alone, before any code of theirs. It goes on
 * from `trade.ts`, which has what an order line does with one: which it names, its price, and what it takes. ⛔ A card that writes posting
 * code does not edit it.
 *
 * *Taken* is added up from the order lines that name a line when it is asked for, and *left* from that. Only *agreed* is kept.
 */
import { exactly, formatDecimal, parseDecimal, PLACES } from './decimal';
import { ADMINISTRATOR, may, type Act, type PermissionSet } from './roles';
import { divide } from './sharing';
import { compare, refuse, type BeyondLeft, type Day, type Decimal, type Done, type LineRef, type Stock } from './stock';
import type { Finding, OrderLine, StoredLine, StoredOrder, Trade } from './trade';

export interface BlanketLine {
  /** Its number, which the system gives. When a blanket order is saved again, it says which line this is; without one the line is new. */
  line?: number;
  item: string;
  description?: string;
  quantity: Decimal;
  unit?: string;
  /** Left out, a line keeps the price and the discount it has. Confirm asks for one. */
  price?: Decimal;
  discount?: Decimal;
}
export interface BlanketOrder {
  id: string;
  kind: 'sales' | 'purchase';
  /** The customer or the supplier. */
  partner: string;
  from?: Day;
  through?: Day;
  currency?: string;
  /** For the orders that *Call Off* makes. */
  warehouse?: string;
  note?: string;
  lines: BlanketLine[];
}
interface StoredBlanketLine {
  line: number;
  item: string;
  description: string | null;
  quantity: string;
  unit: string;
  price: bigint | null;
  discount: bigint;
  confirmed: boolean;
  /** What the unit held at the first Confirm. The unit stays from then on (rule 322). */
  perUnit: bigint | null;
  /** The base quantity at the last Confirm. */
  agreed: bigint;
}
interface StoredBlanket {
  id: string;
  kind: BlanketOrder['kind'];
  number: number;
  partner: string;
  from: Day | null;
  through: Day | null;
  currency: string;
  warehouse: string | null;
  note: string;
  status: 'draft' | 'confirmed' | 'closed' | 'cancelled';
  revision: number;
  firstConfirmedAt: number | null;
  lines: StoredBlanketLine[];
  lastLine: number;
  contracts: string[];
}
type InBlanket = { blanket: StoredBlanket; line: StoredBlanketLine };

const ONE = 10n ** BigInt(PLACES);
const HUNDRED = 100n * ONE;
const MAX_LINES = 500;
const notBelowZero = (value: bigint) => (value > 0n ? value : 0n);
const WRITE = { sales: 'write a blanket sales order', purchase: 'write a blanket purchase order' } as const satisfies Record<BlanketOrder['kind'], Act>;
const READ = { sales: 'read a blanket sales order', purchase: 'read a blanket purchase order' } as const satisfies Record<BlanketOrder['kind'], Act>;
const PRICES = { sales: 'see sales prices', purchase: 'see purchase prices' } as const satisfies Record<BlanketOrder['kind'], Act>;
const CONTRACTS = { sales: 'see sales prices', purchase: 'read a contract of a blanket purchase order' } as const satisfies Record<BlanketOrder['kind'], Act>;

export type Blankets = ReturnType<typeof createBlankets>;

export function createBlankets(stock: Stock['inside'], trade: Trade['inside'], homeCurrency: string) {
  const { allow, known, limitDecimals, itemOf, warehouseOf, convert, stepOf, numbered, checkUnits, asks, billing } = stock;
  const { act, set } = stock.undo;
  const { allLines, moved, partnerOf, notTaken, orderOf, takes, amountOf, written, saveOrder } = trade;
  const blankets = new Map<string, StoredBlanket>();
  let lastNumber = 0;

  const blanketOf = (id: string) => known(blankets.get(id), `blanket order ${id}`);
  const lineOf = ({ order, line }: LineRef): InBlanket => {
    const blanket = blanketOf(order);
    return { blanket, line: known(blanket.lines.find((one) => one.line === line), `line ${line} of ${order}`) };
  };
  const all = (): InBlanket[] => [...blankets.values()].sort((a, b) => a.number - b.number).flatMap((blanket) => blanket.lines.map((line) => ({ blanket, line })));
  const names = (ref: LineRef | null, { blanket, line }: InBlanket) => ref?.order === blanket.id && ref.line === line.line;
  const today = () => stock.dayOf(stock.now());

  // ---- The words of the design ----

  const naming = (one: InBlanket) => allLines(one.blanket.kind).filter(({ line }) => names(line.blanket, one));
  const taken = (one: InBlanket) => naming(one).reduce((sum, { order, line }) => sum + takes(order, line), 0n);
  const left = (one: InBlanket) => (one.blanket.status === 'confirmed' ? notBelowZero(one.line.agreed - taken(one)) : 0n);
  const runsOn = ({ status, from, through }: StoredBlanket, day: Day) => status === 'confirmed' && from! <= day && day <= through!;
  /** With ten decimals, because a draft may ask for a part of a piece. */
  const askedBy = (lines: StoredLine[]) => lines.reduce((sum, { item, quantity, unit, perUnit }) => {
    const base = stock.baseOf({ item, quantity, unit }, perUnit ?? undefined);
    return sum + (base === null ? asks({ item, quantity, unit }).exact : exactly(base));
  }, 0n);
  /** What lines whose link was never confirmed ask of it, on orders that are a draft or reopened, and those orders. */
  const waiting = (one: InBlanket) => {
    const lines = naming(one).filter(({ order, line }) => order.status === 'draft' && line.confirmedFrom === null);
    const asking = lines.filter(({ line }) => askedBy([line]) > 0n);
    return { exact: askedBy(asking.map(({ line }) => line)), drafts: [...new Set(asking.map(({ order }) => order.id))] };
  };

  // ---- A blanket order and its states ----

  const save = (given: BlanketOrder, by: PermissionSet[]) => {
    allow(by, WRITE[given.kind]);
    const before = blankets.get(given.id);
    if (!before) notTaken(given.id);
    else if (before.status !== 'draft') refuse(322, `${given.id} is ${before.status}`);
    if (before && before.kind !== given.kind) throw new Error(`${given.id} is for the other side`);
    const partner = partnerOf(given.kind, given.partner);
    const currency = given.currency ?? before?.currency ?? partner.currency ?? homeCurrency;
    if (before && before.firstConfirmedAt !== null && (before.partner !== given.partner || before.currency !== currency)) refuse(322, `${given.id} has been confirmed: ${before.partner} and ${before.currency} stay`);
    if (before && currency !== before.currency && before.lines.length > 0) refuse('document', 'The currency stays once the blanket order has lines');
    if (given.warehouse !== undefined) warehouseOf(given.warehouse);
    checkUnits(given.lines, before?.lines);
    const { lines: withNumbers, lastLine } = numbered(given.lines, before);
    const lines = withNumbers.map(({ line, item, description, quantity, unit = itemOf(item).unit, price, discount }): StoredBlanketLine => {
      const old = before?.lines.find((one) => one.line === line);
      if (old?.confirmed && (old.item !== item || old.unit !== unit)) refuse(322, `Line ${line} has been confirmed: its item and unit stay`);
      const exact = limitDecimals(quantity, 1, 'The quantity');
      if (exact < 0n) refuse(1, `The quantity is below zero: ${quantity}`);
      const percent = discount === undefined ? old?.discount ?? 0n : parseDecimal(discount);
      if (percent === null || percent % 1000n !== 0n || percent < 0n || percent > HUNDRED) return refuse(27, `Not a discount: ${discount}`);
      const asked = price === undefined ? old?.price ?? null : limitDecimals(price, 27, 'The price');
      if (asked !== null && asked < 0n) refuse(27, `The price is below zero: ${price}`);
      return {
        line, item, description: description ?? old?.description ?? null, quantity: formatDecimal(exact), unit, price: asked, discount: percent,
        confirmed: old?.confirmed ?? false, perUnit: old?.perUnit ?? null, agreed: old?.agreed ?? 0n,
      };
    });
    const gone = before?.lines.filter((old) => !lines.some(({ line }) => line === old.line)) ?? [];
    for (const line of gone) {
      const [one] = naming({ blanket: before!, line });
      if (one) refuse(322, `${one.order.id} names line ${line.line} of ${given.id}`);
    }
    blankets.set(given.id, {
      id: given.id, kind: given.kind, number: before?.number ?? ++lastNumber, partner: given.partner, from: given.from ?? before?.from ?? null,
      through: given.through ?? before?.through ?? null, currency, warehouse: given.warehouse ?? before?.warehouse ?? null, note: given.note ?? before?.note ?? '',
      status: 'draft', revision: before?.revision ?? 0, firstConfirmedAt: before?.firstConfirmedAt ?? null, lines, lastLine, contracts: before?.contracts ?? [],
    });
  };

  const remove = (id: string, by: PermissionSet[]) => {
    const { kind, status, firstConfirmedAt } = blanketOf(id);
    allow(by, WRITE[kind]);
    if (status !== 'draft' || firstConfirmedAt !== null) refuse(322, `${id} has been confirmed or is ${status}`);
    blankets.delete(id);
  };

  /** Rules 321 and 322. */
  const confirm = (id: string, by: PermissionSet[]) => {
    const blanket = blanketOf(id);
    const { kind, status, partner, from, through, lines } = blanket;
    allow(by, WRITE[kind]);
    if (status !== 'draft') refuse(322, `${id} is ${status}`);
    if (lines.length < 1 || lines.length > MAX_LINES) refuse(321, `A blanket order has 1 to ${MAX_LINES} lines, not ${lines.length}`);
    if (from === null || through === null) refuse(321, 'Its first and its last day are entered');
    if (through! < from!) refuse(321, `${through} is before ${from}`);
    if (blanket.firstConfirmedAt === null && partnerOf(kind, partner).active === false) refuse(321, `${partner} is inactive`);
    const worked = lines.map((line) => {
      const isZero = parseDecimal(line.quantity) === 0n;
      if (!line.confirmed && itemOf(line.item).active === false) refuse(321, `${line.item} is inactive`);
      if (!line.confirmed && isZero) refuse(321, `Line ${line.line} agrees on nothing`);
      if (line.price === null) refuse(321, `Line ${line.line} has no price`);
      if (!isZero && lines.some((other) => other !== line && other.item === line.item && parseDecimal(other.quantity)! > 0n)) refuse(321, `${line.item} stands on it twice`);
      const { perUnit, base } = isZero ? { perUnit: line.perUnit, base: 0n } : convert(line, line.perUnit ?? undefined);
      const isTaken = taken({ blanket, line });
      if (base < line.agreed && base < isTaken) refuse(322, `${formatDecimal(isTaken)} are taken of line ${line.line}`);
      return { line, perUnit, base };
    });
    for (const { line, perUnit, base } of worked) set(line, { perUnit, agreed: base, confirmed: true });
    set(blanket, { status: 'confirmed', revision: blanket.revision + 1, firstConfirmedAt: blanket.firstConfirmedAt ?? stock.now() });
  };
  const move = (id: string, status: 'draft' | 'closed' | 'cancelled', by: PermissionSet[]) => {
    const blanket = blanketOf(id);
    allow(by, WRITE[blanket.kind]);
    const mayBe = {
      draft: ['confirmed', 'closed'].includes(blanket.status),
      closed: blanket.status === 'confirmed' || (blanket.status === 'draft' && blanket.firstConfirmedAt !== null),
      cancelled: ['draft', 'confirmed'].includes(blanket.status),
    }[status];
    if (!mayBe) refuse(322, `${id} is ${blanket.status}`);
    if (status === 'cancelled') for (const line of blanket.lines) if (taken({ blanket, line }) > 0n) refuse(322, `Something is taken of line ${line.line} of ${id}`);
    set(blanket, { status });
  };

  // ---- What order lines ask ----

  /** Whether it is for this customer or supplier, in this currency and with this item: all of rule 326 but the day and the quantity. */
  const isFor = ({ blanket, line }: InBlanket, { order, line: { item } }: { order: Finding['order']; line: { item: string } }) =>
    blanket.kind === order.kind && blanket.partner === order.partner && blanket.currency === order.currency && line.item === item;

  Object.assign(trade.blankets, {
    find: (finding, others) => {
      const fits = all().filter((one) => isFor(one, finding) && runsOn(one.blanket, finding.order.date)
        && exactly(left(one)) - askedBy(others.filter(({ blanket }) => names(blanket, one))) > 0n)
        .sort((a, b) => compare(a.blanket.through!, b.blanket.through!) || a.blanket.number - b.blanket.number);
      return fits.length === 0 ? null : { order: fits[0].blanket.id, line: fits[0].line.line };
    },
    checkChosen: (ref, finding) => {
      const one = lineOf(ref);
      if (one.blanket.firstConfirmedAt === null) refuse(324, `${ref.order} has never been confirmed`);
      if (!isFor(one, finding)) refuse(324, `Line ${ref.line} of ${ref.order} is of another customer, supplier, currency or item`);
    },
    priceFor: (ref, { order, line }) => {
      const one = lineOf(ref);
      if (!runsOn(one.blanket, order.date) || !isFor(one, { order, line })) return null;
      const holds = line.perUnit ?? (line.unit === itemOf(line.item).unit ? ONE : itemOf(line.item).units.get(line.unit));
      // The item has lost the unit of the line: nothing says what it holds.
      if (holds === undefined) return null;
      return { price: divide(one.line.price! * holds, one.line.perUnit!), discount: one.line.discount };
    },
    checkLeft: (ref, order, item, more) => {
      const one = lineOf(ref);
      const { blanket, line } = one;
      if (blanket.status !== 'confirmed') refuse(326, `${blanket.id} is ${blanket.status === 'draft' ? 'being changed' : blanket.status}`);
      if (!runsOn(blanket, order.date)) refuse(326, `${blanket.id} does not run on ${order.date}`);
      if (!isFor(one, { order, line: { item } })) refuse(326, `${blanket.id} is of another customer, supplier, currency or item`);
      if (more > left(one)) {
        const numbers = { agreed: formatDecimal(line.agreed), left: formatDecimal(left(one)), more: formatDecimal(more) };
        refuse(326, `Not enough ${item} is left of ${blanket.id}: ${numbers.agreed} agreed, ${numbers.left} left, ${numbers.more} more asked for`, { blanket: { blanket: blanket.id, line: line.line, item, ...numbers } });
      }
    },
    beyondLeft: (order: StoredOrder) => all().flatMap((one): BeyondLeft[] => {
      const asked = askedBy(order.lines.filter(({ blanket, confirmedFrom }) => confirmedFrom === null && names(blanket, one)));
      return asked > exactly(left(one)) ? [{ order: one.blanket.id, line: one.line.line, item: one.line.item, left: formatDecimal(left(one)), by: order.id }] : [];
    }),
    names: (item) => all().some(({ line }) => line.item === item),
  } satisfies Trade['inside']['blankets']);

  // ---- Call Off ----

  /** Rule 328, on blanket orders or on ticked lines. The drafts are named `as-1`, `as-2` and so on, by the number of the blanket order. */
  const callOff = (what: (string | LineRef)[], as: string, typed: Decimal | undefined, by: PermissionSet[]): Done => {
    const ticked = all().filter(({ blanket, line }) => what.some((one) => (typeof one === 'string' ? one === blanket.id : names(one, { blanket, line }))));
    for (const one of what) if (typeof one === 'string') blanketOf(one); else lineOf(one);
    if (typed !== undefined && (what.length !== 1 || typeof what[0] === 'string')) throw new Error('A quantity is typed when one line is ticked');
    const drafts = new Set<string>();
    const passedBlankets: NonNullable<Done['passedBlankets']> = [];
    const passedBlanketLines: NonNullable<Done['passedBlanketLines']> = [];
    const made: string[] = [];
    for (const { blanket } of ticked) allow(by, WRITE[blanket.kind]);
    for (const blanket of new Set(ticked.map((one) => one.blanket))) {
      const pass = (why: (typeof passedBlankets)[number]['why']) => void passedBlankets.push({ blanket: blanket.id, why });
      if (blanket.status !== 'confirmed') { pass('not confirmed'); continue; }
      if (!runsOn(blanket, today())) { pass('does not run today'); continue; }
      if (partnerOf(blanket.kind, blanket.partner).active === false || (blanket.warehouse !== null && !warehouseOf(blanket.warehouse).active)) { pass('inactive'); continue; }
      const lines = ticked.filter((one) => one.blanket === blanket).flatMap((one): OrderLine[] => {
        const { line } = one;
        const item = itemOf(line.item);
        const { exact, drafts: asking } = waiting(one);
        for (const id of asking) drafts.add(id);
        const passLine = (why: (typeof passedBlanketLines)[number]['why']): [] => {
          passedBlanketLines.push({ blanket: blanket.id, line: line.line, item: line.item, why });
          return [];
        };
        if (item.active === false) return passLine('inactive');
        // Down to the decimals of the item, so that it never asks for more than is left.
        const step = exactly(stepOf(item));
        const rest = notBelowZero(exactly(left(one)) - exact) / step * stepOf(item);
        const base = typed === undefined ? rest : convert({ item: line.item, quantity: typed, unit: line.unit }, line.perUnit!).base;
        if (base > rest) refuse(328, `${formatDecimal(rest)} ${line.item} are left of ${blanket.id} beside what drafts ask for, not ${formatDecimal(base)}`);
        if (base === 0n) return passLine('nothing left');
        // Also what is typed is in the agreed unit only while that holds what was agreed.
        const whole = typed === undefined ? { quantity: line.quantity, ordered: line.agreed } : { quantity: String(typed), ordered: base };
        const quantity = written({ item: line.item, unit: line.unit, perUnit: line.perUnit, ...whole }, base);
        return [{ item: line.item, ...quantity, ...(item.kind === 'service' || blanket.warehouse === null ? {} : { warehouse: blanket.warehouse }), blanket: { order: blanket.id, line: line.line } }];
      });
      if (lines.length === 0) continue;
      const id = `${as}-${made.length + 1}`;
      saveOrder({ id, kind: blanket.kind, partner: blanket.partner, currency: blanket.currency, lines }, by);
      made.push(id);
    }
    return {
      made, ...(drafts.size > 0 ? { drafts: [...drafts] } : {}), ...(passedBlankets.length > 0 ? { passedBlankets } : {}),
      ...(passedBlanketLines.length > 0 ? { passedBlanketLines } : {}),
    };
  };

  // ---- What is read ----

  const mayRead = (id: string, by: PermissionSet[]) => may(by, READ[blanketOf(id).kind]);
  const seesPrices = (id: string, by: PermissionSet[]) => mayRead(id, by) && may(by, PRICES[blanketOf(id).kind]);

  return {
    /** Creates a blanket order as a draft, or replaces it with all its lines: one that is no longer given is deleted. */
    save: (blanket: BlanketOrder, by = ADMINISTRATOR) => act(() => save(blanket, by)),
    delete: (id: string, by = ADMINISTRATOR) => act(() => remove(id, by)),
    confirm: (id: string, by = ADMINISTRATOR) => act(() => confirm(id, by)),
    reopen: (id: string, by = ADMINISTRATOR) => act(() => move(id, 'draft', by)),
    close: (id: string, by = ADMINISTRATOR) => act(() => move(id, 'closed', by)),
    cancel: (id: string, by = ADMINISTRATOR) => act(() => move(id, 'cancelled', by)),
    /** Rule 328. `quantity` is in the agreed unit, for one ticked line. */
    callOff: (what: string | (string | LineRef)[], as: string, { quantity, by = ADMINISTRATOR }: { quantity?: Decimal; by?: PermissionSet[] } = {}) =>
      act(() => callOff(typeof what === 'string' ? [what] : what, as, quantity, by)),
    /** Rule 322: files are added in every state. */
    addContract: (id: string, file: string, by = ADMINISTRATOR) => act(() => {
      allow(by, WRITE[blanketOf(id).kind]);
      set(blanketOf(id), { contracts: [...blanketOf(id).contracts, file] });
    }),
    removeContract: (id: string, file: string, by = ADMINISTRATOR) => act(() => {
      allow(by, WRITE[blanketOf(id).kind]);
      set(blanketOf(id), { contracts: blanketOf(id).contracts.filter((one) => one !== file) });
    }),

    /** As its reader sees it: prices and contract files only for who may see them. `null` for who does not find it. */
    order: (id: string, by = ADMINISTRATOR) => {
      if (!mayRead(id, by)) return null;
      const { lines, lastLine: _last, number: _number, contracts, firstConfirmedAt: _at, ...head } = blanketOf(id);
      const amounts = lines.map((line) => amountOf(line, head.currency));
      const isShown = seesPrices(id, by);
      return {
        ...head,
        ...(isShown ? { total: formatDecimal(amounts.reduce<bigint>((sum, amount) => sum + (amount ?? 0n), 0n)) } : {}),
        ...(may(by, CONTRACTS[head.kind]) ? { contracts: [...contracts] } : {}),
        lines: lines.map((line, index) => ({
          line: line.line, item: line.item, description: line.description, quantity: line.quantity, unit: line.unit, confirmed: line.confirmed,
          agreed: formatDecimal(line.agreed), taken: formatDecimal(taken({ blanket: blanketOf(id), line })), left: formatDecimal(left({ blanket: blanketOf(id), line })),
          ...(isShown ? {
            price: line.price === null ? null : formatDecimal(line.price), discount: formatDecimal(line.discount), amount: amounts[index] === null ? null : formatDecimal(amounts[index]!),
          } : {}),
        })),
      };
    },
    orders: () => [...blankets.keys()],
    runsOn: (id: string, day: Day) => runsOn(blanketOf(id), day),
    /** *What Has Come of It*: `delivered` (net) and `billed` of the order lines that were confirmed for it, and what drafts ask for. */
    whatCame: (id: string) => blanketOf(id).lines.map((line) => {
      const one = { blanket: blanketOf(id), line };
      const confirmed = naming(one).filter((its) => names(its.line.confirmedFrom, one));
      const net = confirmed.reduce((sum, its) => {
        const { delivered, returned } = moved({ order: its.order.id, line: its.line.line });
        return sum + delivered - returned;
      }, 0n);
      return {
        line: line.line, item: line.item, agreed: formatDecimal(line.agreed), taken: formatDecimal(taken(one)), left: formatDecimal(left(one)), delivered: formatDecimal(net),
        billed: formatDecimal(confirmed.reduce((sum, its) => sum + billing.billed({ order: its.order.id, line: its.line.line }), 0n)),
        drafts: formatDecimal(waiting(one).exact, 2 * PLACES),
      };
    }),
    /** The order lines that name a line of it, with what each takes. */
    takenBy: (id: string, number = 1) => naming(lineOf({ order: id, line: number })).map(({ order, line }) => ({ order: orderOf(order.id).id, line: line.line, takes: formatDecimal(takes(order, line)) })),
  };
}
