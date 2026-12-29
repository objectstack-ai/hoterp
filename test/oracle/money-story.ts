/** Random bills, credits, payments, matches and exports: the part of `story.ts` that parts 3A and 3B of stage 3 add. */
import type { Bill, BillLine } from './bills';
import { formatDecimal, parseDecimal } from './decimal';
import type { Answer, Category, Day, Decimal, ExchangeRate, Goods, Model, MoneyAccount, Payment, PaymentLine, Side, TaxRate, Terms, WriteOffReason } from './model';
import type { PermissionSet } from './roles';
import type { CostStep } from './cost-story';
import { currencyDecimals } from './trade';
import type { Step } from './story';
import type { Market, TradeStep } from './trade-story';

export type MoneyWho = 'clerk' | 'sales' | 'purchasing' | 'accounts' | 'accounts manager';
export type MoneyStep =
  /** *Bill* on orders, stock movements or lines of them. The drafts are known as `as-1`, `as-2` and so on, those of *Credit* too. */
  | { do: 'bill'; side: Side; what: (string | Goods)[]; as: string; by: MoneyWho }
  | { do: 'credit'; orders: string[]; as: string; by: MoneyWho }
  | { do: 'save money bill'; bill: Bill & { date: Day }; by: MoneyWho }
  | { do: 'post money bill' | 'delete money bill' | 'accept difference'; bill: string; by: MoneyWho }
  | { do: 'reverse money bill'; bill: string; as: string; date: Day; by: MoneyWho }
  | { do: 'change due'; bill: string; due: Day; by: MoneyWho }
  | { do: 'save payment'; payment: Payment & { date: Day }; by: MoneyWho }
  | { do: 'post payment' | 'delete payment'; payment: string; by: MoneyWho }
  | { do: 'reverse payment'; payment: string; as: string; date: Day; by: MoneyWho }
  /** Items are named `<document>`, and `<payment>/<order>` for a deposit. */
  | { do: 'match'; items: string[]; by: MoneyWho }
  /** The number counts matches and write-offs from 1 in the order the model writes them: find the app's by its items and amount. */
  /** `also` are ticked with it, on the same side. Told only where `approvals` is asked for, now and then with the same match once more. */
  | { do: 'undo'; match: number; also?: number[]; by: MoneyWho }
  | { do: 'write off'; items: { item: string; amount?: string }[]; reason: WriteOffReason; by: MoneyWho }
  | { do: 'set credit'; customer: string; limit: string | null; onHold: boolean; by: MoneyWho }
  | { do: 'approve credit' | 'take approval back'; order: string; by: MoneyWho }
  /** Rule 95, told only where `approvals` is asked for: the two amounts in Settings, and the buttons on the drafts. */
  | { do: 'set approval amounts'; payments: string | null; bills: string | null; by: MoneyWho }
  | { do: 'approve payment' | 'take payment approval back'; payment: string; by: MoneyWho }
  | { do: 'approve money bill' | 'take bill approval back'; bill: string; by: MoneyWho }
  /** Rule 61a, told only where `deposits first` is asked for: the switch in Settings, and the two buttons on an order. */
  | { do: 'set deposit first'; on: boolean; by: MoneyWho }
  | { do: 'deliver without deposit' | 'ask for deposit again'; order: string; by: MoneyWho }
  /** Rule 95a, told only where `payment holds` is asked for. No reason takes the hold off. */
  | { do: 'hold payments'; supplier: string; reason: string | null; by: MoneyWho }
  | { do: 'close accounts'; through: Day; by: MoneyWho }
  | { do: 'make export'; as: string; through: Day; by: MoneyWho }
  | { do: 'take back money export'; export: string; by: MoneyWho };

type OtherStep = TradeStep | Extract<CostStep, { do: 'save exchange rate' }> | Extract<Step, { do: 'reverse' }>;

export interface Rates { exchange: ExchangeRate[]; tax: TaxRate[] }
/** What a story with stage 3 needs besides the market. The dinar begins after some of the days that a story goes back to. */
export const books = (today: Day, addDays: (day: Day, days: number) => Day, { customers, suppliers, ...market }: Market): { market: Market; rates: Rates } => ({
  market: { ...market, customers, suppliers: suppliers.map((supplier) => (supplier.code === 'SU2' ? { ...supplier, taxRate: 'DUTY' } : { ...supplier, taxRate: 'VAT' })) },
  rates: {
    exchange: [
      { currency: 'JPY', from: addDays(today, -40), buys: '157.31' },
      { currency: 'JPY', from: addDays(today, -5), buys: '149.8' },
      { currency: 'KWD', from: addDays(today, -7), buys: '0.30715' },
    ],
    tax: [{ code: 'VAT', percent: '19' }, { code: 'DUTY', percent: '7.125', isCost: true }],
  },
});

/** And what bills and payments need: terms, what lines without goods are for, and money accounts. */
export interface Office { terms: Terms[]; categories: Category[]; accounts: MoneyAccount[]; termsOf: Record<string, string>; taxRateOf: Record<string, string> }
export const office = (): Office => ({
  terms: [{ code: 'N14', days: 14 }, { code: 'EOM', days: 10, fromMonthEnd: true }],
  categories: [{ code: 'FRGT', account: '6100' }, { code: 'REPR', account: '6200' }],
  accounts: [{ code: 'BANK', kind: 'bank', currency: 'USD' }, { code: 'YENS', kind: 'bank', currency: 'JPY' }],
  termsOf: { CU1: 'N14', SU1: 'EOM' },
  /** A customer's rate goes before that of the item. */
  taxRateOf: { CU1: 'VAT', PNT1: 'DUTY', FITT: 'VAT' },
});

/** A draft as it would be saved again, unchanged. */
export const savedAgain = (model: Model, id: string): Bill & { date: Day } => {
  const { side, kind, partner, date, currency, terms, due, useDeposits, reference, number, paper, lines } = model.money.showBill(id);
  return {
    id, side, kind, partner, date, currency, terms, due: due ?? undefined, useDeposits, reference: reference ?? undefined, number: number ?? undefined, paper: paper ?? undefined,
    lines: lines.map(({ line, goods, category, credits, quantity, unit, typed, price, discount, taxRate, forGoodsSentBack }): BillLine => {
      const isOfOrder = side === 'sales' && goods !== null && 'order' in goods;
      return {
        line, forGoodsSentBack, quantity: quantity ?? undefined, unit: unit ?? undefined, amount: typed ?? undefined,
        ...(credits ? { credits } : goods ? { goods } : { category: category! }),
        ...(credits || isOfOrder ? {} : { price: price ?? undefined, discount, taxRate }),
      };
    }),
  };
};

export function playMoney(model: Model, step: MoneyStep): Answer {
  const { money } = model;
  const by: PermissionSet[] = [step.by];
  switch (step.do) {
    case 'bill': return money.bill(step.side, step.what, step.as, by);
    case 'credit': return money.credit(step.orders, step.as, by);
    case 'save money bill': return money.saveBill(step.bill, by);
    case 'post money bill': return money.postBill(step.bill, by);
    case 'delete money bill': return money.deleteBill(step.bill, by);
    case 'accept difference': return money.acceptDifference(step.bill, by);
    case 'reverse money bill': return money.reverseBill(step.bill, step.as, { date: step.date, by });
    case 'change due': return money.changeDue(step.bill, step.due, by);
    case 'save payment': return money.savePayment(step.payment, by);
    case 'post payment': return money.postPayment(step.payment, by);
    case 'delete payment': return money.deletePayment(step.payment, by);
    case 'reverse payment': return money.reversePayment(step.payment, step.as, { date: step.date, by });
    case 'match': return money.match(step.items, by);
    case 'undo': return money.undo(step.also ? [step.match, ...step.also] : step.match, by);
    case 'write off': return money.writeOff(step.items, step.reason, by);
    case 'set credit': return money.setCredit(step.customer, step, by);
    case 'approve credit': return money.approveCredit(step.order, by);
    case 'take approval back': return money.takeApprovalBack(step.order, by);
    case 'set approval amounts': return money.setApprovalAmounts(step, by);
    case 'approve payment': return money.approvePayment(step.payment, by);
    case 'take payment approval back': return money.takePaymentApprovalBack(step.payment, by);
    case 'approve money bill': return money.approveBill(step.bill, by);
    case 'take bill approval back': return money.takeBillApprovalBack(step.bill, by);
    case 'set deposit first': return money.setDepositFirst(step.on, by);
    case 'deliver without deposit': return money.deliverWithoutDeposit(step.order, by);
    case 'ask for deposit again': return money.askForDepositAgain(step.order, by);
    case 'hold payments': return money.holdPayments(step.supplier, step.reason, by);
    case 'close accounts': return model.closeAccounts(step.through, by);
    case 'make export': return money.makeExport(step.as, step.through, by);
    case 'take back money export': return money.takeBackExport(step.export, by);
  }
}
/** The steps that only a story with `approvals` has. */
export const APPROVAL_STEPS = [
  'set approval amounts', 'approve payment', 'take payment approval back', 'approve money bill', 'take bill approval back',
] as const satisfies MoneyStep['do'][];
/** The steps that only a story with `deposits first` has. */
export const DEPOSIT_STEPS = ['set deposit first', 'deliver without deposit', 'ask for deposit again'] as const satisfies MoneyStep['do'][];
/** The step that only a story with `payment holds` has. */
export const HOLD_STEP = 'hold payments' satisfies MoneyStep['do'];
export const MONEY_STEPS = new Set<string>([
  ...APPROVAL_STEPS, ...DEPOSIT_STEPS, HOLD_STEP,
  'bill', 'credit', 'save money bill', 'post money bill', 'delete money bill', 'accept difference', 'reverse money bill', 'change due', 'save payment', 'post payment',
  'delete payment', 'reverse payment', 'match', 'undo', 'write off', 'set credit', 'approve credit', 'take approval back', 'close accounts', 'make export', 'take back money export',
] satisfies MoneyStep['do'][]);

/** Each with a switch. *Brought over* is what is opening or settled outside, *matching* also Undo and write-offs. */
export const MONEY_KINDS = [
  'bills to customers', "suppliers' bills", 'credits', 'payments', 'matching', 'brought over', 'credit limits', 'closed accounts', 'exports', 'corrected rates',
] as const;
export type MoneyKind = (typeof MONEY_KINDS)[number];
/** What a story tells only where it is asked for: without, a seed tells what it told before. */
export const MONEY_EXTRAS = ['alike numbers', 'approvals', 'payment holds', 'deposits first'] as const;
export type MoneyExtra = (typeof MONEY_EXTRAS)[number];

/** What `story()` lends to the tellers below. */
export interface MoneyTools {
  model: Model;
  tell: (step: MoneyStep | OtherStep) => Answer;
  between: (from: number, to: number) => number;
  chance: (share: number) => boolean;
  pick: <T>(list: readonly T[]) => T;
  slip: (share: number) => boolean;
  on: (kind: 'reversal' | 'dates in the past') => boolean;
  does: (kind: MoneyKind) => boolean;
  isAskedFor: (kind: MoneyExtra) => boolean;
  newId: (letter: string) => string;
  today: () => Day;
  addDays: (day: Day, days: number) => Day;
  decimal: (whole: number, decimals: number) => string;
  /** Whether so much of an item comes out in its decimals. */
  comesOut: (item: string, unit: string, quantity: number) => boolean;
  stockClosedThrough: () => Day;
}

type Item = ReturnType<Model['money']['items']>[number];
const SIDES: Side[] = ['sales', 'purchase'];
const OFFICE = { sales: 'sales', purchase: 'purchasing' } as const;
const isAbove = (value: string) => !value.startsWith('-') && value !== '0';
const size = (value: string) => value.replace('-', '');

export function moneyTellers({ model, tell, between, chance, pick, slip, on, does, isAskedFor, newId, today, addDays, decimal, comesOut, stockClosedThrough }: MoneyTools): [weight: number, teller: () => void][] {
  const { money } = model;
  const accountant = (): MoneyWho => (slip(0.03) ? pick(['clerk', 'sales', 'purchasing']) : pick(['accounts', 'accounts manager']));
  const chief = (): MoneyWho => (slip(0.05) ? 'accounts' : 'accounts manager');
  const someOf = <T>(list: readonly T[], most: number) => {
    const left = [...list];
    return Array.from({ length: Math.min(left.length, between(1, most)) }, () => left.splice(between(0, left.length - 1), 1)[0]);
  };
  /** The accounts may be open on days on which stock is closed. */
  const someDate = (from?: Day): Day => {
    if (slip(0.02)) return addDays(today(), 1);
    if (!on('dates in the past') || chance(0.6)) return today();
    const date = addDays(today(), -between(1, 12));
    if (slip(0.15)) return date;
    return (from !== undefined && date < from) || !isOpen(date) ? today() : date;
  };
  const isOpen = (date: Day) => date > model.accountsClosedThrough();
  const amount = (whole: number, currency: string) => decimal(whole, currencyDecimals(currency));
  const inCents = (value: string, currency: string) => Math.round(Number(value) * 10 ** currencyDecimals(currency));
  /** A part of an amount, often all of it, now and then more. */
  const partOf = (value: string, currency: string) => {
    const whole = inCents(size(value), currency);
    return slip(0.04) ? amount(whole + between(1, 100), currency) : chance(0.6) ? size(value) : amount(between(1, whole), currency);
  };
  const billsNow = () => money.bills().map((id) => money.showBill(id));
  const paymentsNow = () => money.payments().map((id) => money.payment(id));
  const orders = (side: Side) => model.orders().map((id) => model.order(id)).filter((order) => order.kind === side);
  const plain = (side: Side) => model.movements().map((id) => model.movement(id))
    .filter(({ status, reason, partner }) => status === 'posted' && reason === (side === 'sales' ? 'sale' : 'purchase') && partner !== undefined);
  const does2 = (side: Side) => does(side === 'sales' ? 'bills to customers' : "suppliers' bills");
  const sides = SIDES.filter(does2);

  // ---- Bills ----

  const extraLine = (currency: string, isMinus = chance(0.1)): BillLine => ({
    category: pick(['FRGT', 'REPR']),
    ...(isMinus ? { quantity: '-1' } : chance(0.7) ? {} : { quantity: decimal(between(1, 50), 1) }),
    price: amount(between(1, isMinus ? 500 : 20_000), currency), ...(chance(0.2) ? { discount: decimal(between(1, 9_999), 2) } : {}),
    taxRate: pick([null, null, 'VAT', 'DUTY']),
  });
  /** Puts the supplier's number and total on a draft, as a bookkeeper copies them from the paper. */
  const copyPaper = (bill: Bill & { date: Day }): Bill & { date: Day } => {
    const known = billsNow().filter(({ side, status, partner, number }) => side === 'purchase' && status === 'posted' && partner === bill.partner && number !== null);
    const like = isAskedFor('alike numbers') && known.length > 0 && chance(0.15) ? pick(known).number! : undefined;
    const number = like !== undefined ? pick([like.replace(/-/g, ''), like.replace(/-/g, ' / '), `${like}.`]) : slip(0.04) && known.length > 0 ? ` ${known[0].number!.toLowerCase()} ` : `inv-${bill.id}`;
    const total = money.showBill(bill.id).total;
    return { ...bill, number, paper: slip(0.05) ? amount(inCents(total, bill.currency!) + 1, bill.currency!) : total };
  };
  const postIt = (id: string) => {
    const by = accountant();
    const answer = tell({ do: 'post money bill', bill: id, by });
    if (answer.ok) {
      if (slip(0.03)) tell({ do: 'post money bill', bill: id, by });
      return;
    }
    if (answer.rule === 95 && chance(0.8)) {
      tell({ do: 'approve money bill', bill: id, by: chief() });
      if (chance(0.9)) tell({ do: 'post money bill', bill: id, by });
    } else if (answer.rule === 71 && chance(0.8)) {
      tell({ do: 'accept difference', bill: id, by: slip(0.1) ? 'accounts' : pick(['purchasing', 'accounts manager']) });
      if (chance(0.9)) tell({ do: 'post money bill', bill: id, by });
    } else if (answer.alike !== undefined && chance(0.8)) {
      // Now and then with the number typed once more, which takes the tick away.
      const bill = { ...savedAgain(model, id), anotherPaper: true };
      if (slip(0.1)) bill.number = `${bill.number}-`;
      if (tell({ do: 'save money bill', bill, by }).ok) tell({ do: 'post money bill', bill: id, by });
    } else if (chance(0.7)) tell({ do: 'delete money bill', bill: id, by: accountant() });
  };
  /** Changes a draft that *Bill* or *Credit* made, copies the paper, and posts it. */
  const finish = (id: string) => {
    const draft = savedAgain(model, id);
    const [first, ...rest] = draft.lines!;
    const isBill = draft.kind === 'bill';
    const currency = draft.currency!;
    let changed = false;
    const change = (share: number, work: () => void) => {
      if (!chance(share)) return;
      work();
      changed = true;
    };
    change(0.3, () => {
      draft.date = someDate(firstDayFor(draft));
      // The due date follows, unless it is entered again.
      if (chance(0.7)) delete draft.due;
    });
    if (isBill) {
      change(0.3, () => draft.lines!.push(extraLine(currency)));
      // More taken off than there is.
      if (slip(0.05)) change(1, () => draft.lines!.push({ category: 'REPR', quantity: '-1', price: '99999999' }));
      change(0.15, () => (draft.useDeposits = false));
      change(0.1, () => (draft.due = addDays(draft.date, slip(0.1) ? -1 : between(0, 40))));
      if (draft.due !== undefined && draft.due < draft.date) delete draft.due;
    }
    // One strip of 12.5 bolts is refused when the draft is saved.
    const odd = money.showBill(id).lines.find(({ item, unit }) => item !== null && unit !== null && !comesOut(item, unit, 1));
    if (odd && slip(0.7)) {
      const lines = draft.lines!.map((line) => (line.line === odd.line ? { ...line, quantity: '1' } : line));
      tell({ do: 'save money bill', bill: { ...draft, lines }, by: accountant() });
    }
    // Less than there is, or by mistake more. Goods in batches or not makes no difference to a bill.
    change(0.25, () => {
      const whole = Math.floor(Number(first.quantity));
      const quantity = slip(0.15) ? whole * 2 + 1 : between(1, Math.max(1, whole));
      const { item, unit } = money.showBill(id).lines[0];
      if (item === null || comesOut(item, unit!, quantity)) draft.lines![draft.lines!.indexOf(first)] = { ...first, quantity: String(quantity) };
    });
    if (draft.side === 'purchase' && isBill) {
      change(0.2, () => {
        const line = pick(draft.lines!.filter(({ price }) => price !== undefined).concat(first));
        line.price = decimal(between(1, 9_999_999), 5);
      });
    }
    changed = givePrices(draft) || changed;
    if (rest.length > 0) change(0.1, () => (draft.lines = draft.lines!.filter((line) => line !== first)));
    if (changed && !tell({ do: 'save money bill', bill: draft, by: accountant() }).ok) return;
    if (draft.side === 'purchase' && !savePaper(id)) return;
    // Some drafts are left lying and hold their goods.
    if (chance(0.92)) postIt(id);
  };
  /** Where nobody knows a price, somebody enters one. */
  const givePrices = ({ lines, side }: Bill) => {
    const without = lines!.filter(({ goods, price }) => price === undefined && goods && (side === 'purchase' || 'movement' in goods) && !slip(0.05));
    for (const line of without) line.price = decimal(between(1, 99_999), 4);
    return without.length > 0;
  };
  /** Copies what a supplier's paper says, now and then with an amount that is some cents off. */
  const savePaper = (id: string) => {
    const by = accountant();
    const typed = withTyped(savedAgain(model, id));
    if (typed && !tell({ do: 'save money bill', bill: typed, by }).ok) return false;
    return tell({ do: 'save money bill', bill: copyPaper(savedAgain(model, id)), by }).ok;
  };
  const withTyped = (bill: Bill & { date: Day }): Bill & { date: Day } | undefined => {
    if (!chance(0.25)) return undefined;
    const { lines } = bill;
    const currency = bill.currency!;
    const off = slip(0.2) ? between(6, 40) : between(1, 5);
    const at = between(0, lines!.length - 1);
    const { price, quantity = '1', discount = '0' } = lines![at];
    if (price === undefined || Number(discount) !== 0) return undefined;
    const exact = Math.round(Number(price) * Number(quantity) * 10 ** currencyDecimals(currency));
    if (exact + off <= 0 || exact > 1e12) return undefined;
    return { ...bill, lines: lines!.map((line, index) => (index === at ? { ...line, amount: amount(exact + off, currency) } : line)) };
  };
  /** A bill before the goods, or a credit before its bill, is refused. */
  const firstDayFor = ({ lines, side }: Bill): Day => {
    const days = lines!.flatMap(({ goods, credits }): Day[] => {
      if (credits) return [money.showBill(credits.bill).date];
      if (!goods || side === 'purchase') return [];
      if ('movement' in goods) return [model.movement(goods.movement).date];
      return model.documents().map((id) => model.document(id)).filter(({ status, lines: moved }) => status !== 'draft' && moved.some((one) => one.order === goods.order)).map(({ date }) => date);
    });
    return days.sort().at(-1) ?? addDays(today(), -12);
  };

  /** The orders of one party in one currency, so that they come on one bill, or on one for each set of terms. */
  const withOthers = (some: ReturnType<typeof orders>) => {
    const several = some.filter((one) => some.some((other) => one !== other && one.partner === other.partner && one.currency === other.currency));
    return several.length > 0 ? several : some;
  };
  const ofOne = (some: ReturnType<typeof orders>) => {
    const { partner, currency } = pick(withOthers(some));
    return some.filter((order) => order.partner === partner && order.currency === currency);
  };
  const tellBill = () => {
    const side = pick(sides);
    const ready = orders(side).filter(({ id, status, lines }) => (status === 'confirmed' || status === 'closed' || slip(0.1)) && lines.some(({ line }) => money.toBill({ order: id, line }) !== '0'));
    const loose = plain(side).filter(({ id, lines }) => lines.some(({ line }) => money.toBill({ movement: id, line }) !== '0'));
    if (ready.length + loose.length === 0) return;
    const chosen: (string | Goods)[] = loose.length > 0 && chance(0.35) || ready.length === 0 ? someOf(loose, 2).map(({ id }) => id)
      : chance(0.2) ? ready.slice(0, 1).flatMap(({ id, lines }) => someOf(lines, 2).map(({ line }) => ({ order: id, line })))
      : someOf(chance(0.7) ? ofOne(ready) : ready, 4).map(({ id }) => id);
    const answer = tell({ do: 'bill', side, what: chosen, as: newId('N'), by: accountant() });
    for (const id of (answer.ok && answer.made) || []) finish(id);
    if (side === 'purchase' && on('reversal') && chance(0.4)) tellPlainBack();
  };
  /** An order is reopened and changed, and closed instead of confirmed: what was typed counts for nothing (rule 32). Then it is billed. */
  const tellChangedAndClosed = () => {
    const side = pick(sides);
    const ready = orders(side).filter(({ id, status, lines }) => (status === 'confirmed' || status === 'closed') && lines.some(({ line }) => money.toBill({ order: id, line }) !== '0'));
    if (ready.length === 0) return;
    const { id, kind, partner, currency, date, lines, terms } = pick(chance(0.6) ? withOthers(ready) : ready);
    const others = ready.filter((one) => one.id !== id && one.partner === partner && one.currency === currency).slice(0, 2);
    if (!tell({ do: 'reopen', order: id, by: OFFICE[side] }).ok) return;
    const wanted = pick(lines.filter(({ line }) => money.toBill({ order: id, line }) !== '0'));
    const price = decimal(between(1, 9_999_999), 5);
    const change = pick([
      { quantity: String(Math.floor(Number(wanted.quantity)) + between(1, 20)) },
      { price },
      { discount: String(between(1, 60)) },
      { taxRate: pick(['VAT', 'DUTY'].filter((rate) => rate !== wanted.taxRate)) },
      { unit: model.item(wanted.item).unit, quantity: wanted.ordered, price },
      { quantity: String(between(0, Math.floor(Number(wanted.quantity)))), price, discount: '5' },
    ]);
    const again = lines.map(({ line, item, quantity, unit, warehouse, discount, due, for: link }) => ({
      line, item, quantity, unit, discount, warehouse: warehouse ?? undefined, due: due ?? undefined, for: link ?? undefined, ...(line === wanted.line ? change : {}),
    }));
    // Its terms count as they stand: they are not among what Confirm agrees on (rule 51).
    tell({ do: 'save order', order: { id, kind, partner, date, lines: again, ...(chance(0.7) ? { terms: pick(['N14', 'EOM', null].filter((one) => one !== terms)) } : {}) }, by: OFFICE[side] });
    if (!tell({ do: 'close order', order: id, by: OFFICE[side] }).ok) return;
    const answer = tell({ do: 'bill', side, what: [id, ...others.map((one) => one.id)], as: newId('N'), by: accountant() });
    for (const made of (answer.ok && answer.made) || []) finish(made);
  };
  /** A supplier who sends the bill before the goods, or a bill for no goods at all. */
  const tellByHand = () => {
    const side = pick(sides);
    const ahead = side === 'purchase' && chance(0.5) ? orders(side).filter(({ status, lines }) => status === 'confirmed' && lines.length > 0) : [];
    const id = newId('N');
    const by = accountant();
    const order = ahead.length > 0 ? pick(ahead) : undefined;
    const partner = order?.partner ?? pick(side === 'sales' ? ['CU1', 'CU2'] : ['SU1', 'SU2']);
    const currency = order?.currency ?? pick(['USD', 'USD', 'JPY', 'KWD']);
    const lines: BillLine[] = order ? someOf(order.lines, 2).map(({ line, quantity, unit }) => ({ goods: { order: order.id, line }, quantity, unit })) : [extraLine(currency, false), extraLine(currency)];
    const bill = { id, side, kind: 'bill' as const, partner, currency, date: someDate(), lines };
    if (!tell({ do: 'save money bill', bill, by }).ok) return;
    const again = savedAgain(model, id);
    if (givePrices(again)) tell({ do: 'save money bill', bill: again, by });
    if (side === 'purchase' && !savePaper(id)) return;
    postIt(id);
    // The goods are billed, so the order cannot just be called off.
    if (order && slip(0.2)) tell({ do: 'cancel', order: order.id, by: OFFICE[side] });
  };

  // ---- Credits ----

  /** Goods that were billed go back for good, and mostly a credit follows. */
  const tellSentBack = () => {
    const sent = model.documents().map((id) => model.document(id)).filter(({ kind, status, lines, warehouse }) => kind !== 'return' && status === 'posted' && warehouse !== undefined
      && lines.some((line) => money.billed({ order: line.order, line: line.orderLine }) !== '0'));
    const wanted = pick(SIDES);
    const mine = sent.filter(({ side }) => side === wanted);
    if (mine.length === 0) return;
    const { id: of, warehouse, lines } = pick(mine);
    const billed = lines.filter((line) => money.billed({ order: line.order, line: line.orderLine }) !== '0' && model.item(line.item).kind !== 'service');
    if (billed.length === 0) return;
    const line = pick(billed);
    const id = newId('D');
    const by = 'manager';
    const quantity = String(between(1, Math.max(1, Math.floor(Number(line.baseQuantity) / 2))));
    if (!tell({ do: 'save return', back: { id, of, warehouse, date: today(), lines: [{ returns: line.line, quantity }] }, by }).ok) return;
    if (!tell({ do: 'post document', document: id, by }).ok) return void tell({ do: 'delete document', document: id, by });
    if (chance(0.8)) pressCredit([line.order]);
  };
  const pressCredit = (some: string[]) => {
    const answer = tell({ do: 'credit', orders: some, as: newId('N'), by: accountant() });
    for (const id of (answer.ok && answer.made) || []) finish(id);
  };

  const tellCredit = () => {
    const back = SIDES.flatMap((side) => orders(side)).filter(({ id, status, lines }) => (status !== 'draft' || slip(0.1)) && lines.some(({ line }) => money.toCredit({ order: id, line }) !== '0'));
    if (back.length > 0 && chance(0.6)) {
      const { kind } = pick(back);
      return pressCredit(someOf(back.filter((order) => order.kind === kind), 2).map(({ id }) => id));
    }
    const id = newId('N');
    const by = accountant();
    const posted = billsNow().filter(({ status, kind }) => (status === 'posted' && kind !== 'opening' && kind !== 'credit') || (status === 'reversed' && slip(0.02)));
    const isNamed = posted.length > 0 && chance(0.75);
    const bill = isNamed ? pick(posted) : undefined;
    const { side, partner, currency } = bill ?? { side: pick(SIDES), partner: '', currency: 'USD' };
    const named = (bill?.lines ?? []).filter(({ amount: value }) => isAbove(value!));
    if (bill && named.length === 0) return;
    const lines: BillLine[] = !bill ? [{ category: 'REPR', price: amount(between(1, 5_000), currency), taxRate: pick([null, 'VAT']) }] : someOf(named, 2).map((line): BillLine => {
      const credits = { bill: bill.id, line: line.line };
      const inBase = line.item === null ? {} : { unit: model.item(line.item).unit };
      if (side === 'purchase' && line.goods && Number(money.billedNotHere(line.goods)) > 0 && chance(0.6)) return { credits, quantity: slip(0.15) ? line.base! : money.billedNotHere(line.goods), ...inBase };
      // Nothing came back for it.
      if (line.goods && slip(0.15)) return { credits, quantity: '1', ...inBase };
      return { credits, amount: amount(Math.max(1, Math.ceil(inCents(line.amount!, currency) / pick([2, 5, 20]))), currency), ...(side === 'purchase' && chance(0.2) ? { forGoodsSentBack: true } : {}) };
    });
    const credit = { id, side, kind: 'credit' as const, partner: partner || (side === 'sales' ? 'CU1' : 'SU1'), currency, date: someDate(bill?.date), lines };
    if (!tell({ do: 'save money bill', bill: credit, by }).ok) return;
    if (side === 'purchase' && !savePaper(id)) return;
    postIt(id);
  };

  // ---- Payments ----

  const openItems = (side: Side) => money.items(side).filter(({ open, reversed }) => (open !== '0' && !reversed) || slip(0.01));
  /** The open items of one party in one currency. */
  const party = (both = false): { side: Side; partner: string; currency: string; above: Item[]; below: Item[] } | undefined => {
    const all = pick(SIDES.map(openItems).filter((items) => items.length > 0).concat([[]]));
    if (all.length === 0) return undefined;
    // For a match, one that has something on both sides.
    const isOther = (a: Item, b: Item) => a.partner === b.partner && a.currency === b.currency && isAbove(a.open) !== isAbove(b.open);
    const some = both ? all.filter((a) => all.some((b) => isOther(a, b))) : all;
    const { side, partner, currency } = pick(some.length > 0 ? some : all);
    const mine = all.filter((item) => item.partner === partner && item.currency === currency);
    return { side, partner, currency, above: mine.filter(({ open }) => isAbove(open)), below: mine.filter(({ open }) => !isAbove(open)) };
  };
  /** Money of the bank's own currency comes from it as it is. Of another, somebody enters what the bank shows. */
  const throughBank = (currency?: string) => {
    const account = currency === 'JPY' && chance(0.7) ? 'YENS' : 'BANK';
    const accountCurrency = account === 'YENS' ? 'JPY' : 'USD';
    const by = accountant();
    return { by, from: { account, ...(accountCurrency === currency || slip(0.05) ? {} : { inAccount: decimal(between(1, 1_000_000), 2) }) } };
  };
  const pays = (payment: Omit<Payment, 'account'> & { date: Day }) => {
    const { by, from } = throughBank(payment.currency);
    if (!tell({ do: 'save payment', payment: { ...payment, ...from }, by }).ok || chance(0.05)) return false;
    const answer = tell({ do: 'post payment', payment: payment.id, by });
    if (!answer.ok && answer.rule === 95 && chance(0.8)) return approveAndPost(payment.id);
    // The accounts manager posts what only they may write off.
    if (!answer.ok && answer.rule === 64 && isAskedFor('approvals') && chance(0.7)) return tell({ do: 'post payment', payment: payment.id, by: 'accounts manager' }).ok;
    if (!answer.ok && chance(0.7)) tell({ do: 'delete payment', payment: payment.id, by });
    return answer.ok;
  };
  const approveAndPost = (id: string) => {
    tell({ do: 'approve payment', payment: id, by: chief() });
    return tell({ do: 'post payment', payment: id, by: accountant() }).ok;
  };
  const tellPayment = () => {
    const found = party();
    if (!found) return;
    const { side, partner, currency, above, below } = found;
    const isBack = above.length === 0 || (below.length > 0 && chance(0.15));
    const [settled, used] = isBack ? [below, above] : [above, below];
    const lines: PaymentLine[] = someOf(settled, 3).map(({ id, open }) => {
      const part = partOf(open, currency);
      const left = inCents(size(open), currency) - inCents(part, currency);
      const isOff = does('matching') && left > 0 && left < 5_000 && chance(0.6);
      return { item: id, amount: part, ...(isOff ? { writeOff: amount(left, currency), reason: pick(['early payment discount', 'bank charge', 'withheld tax', 'small difference'] as const) } : {}) };
    });
    const total = lines.reduce((sum, line) => sum + parseDecimal(line.amount)!, 0n);
    let left = total;
    for (const { id, open } of used.length > 0 && chance(0.5) ? someOf(used, 2) : []) {
      const whole = parseDecimal(size(open))!;
      const part = whole < left ? whole : left;
      if (part === 0n) continue;
      lines.push({ item: id, amount: formatDecimal(part) });
      left -= part;
    }
    // One transfer for a bill and for the deposit of an order.
    const ordered = isBack || !chance(0.4) ? [] : orders(side).filter((order) => order.partner === partner && order.currency === currency && order.revision > 0 && order.status !== 'cancelled');
    if (ordered.length > 0) {
      const deposit = amount(between(1, 90_000), currency);
      lines.push({ order: pick(ordered).id, amount: deposit });
      left += parseDecimal(deposit)!;
    }
    if (left === 0n) return;
    const more = chance(0.2) ? parseDecimal(amount(between(1, 5_000), currency))! : 0n;
    const latest = [...settled, ...used].map(({ date }) => date).sort().at(-1);
    const id = newId('Y');
    const isPosted = pays({
      id, kind: side === 'sales' ? (isBack ? 'paid back' : 'received') : isBack ? 'received back' : 'paid', partner, currency,
      date: chance(0.5) ? someDate() : someDate(latest), amount: formatDecimal(left + more), lines,
    });
    // The bank takes it back.
    if (isPosted && ordered.length > 0 && on('reversal') && chance(0.5)) tell({ do: 'reverse payment', payment: id, as: newId('Y'), date: today(), by: chief() });
  };
  /** An order asks for a deposit, some of it is paid, somebody lets the order through, and the goods go out before or after. */
  const tellDepositFirst = () => {
    if (chance(0.15)) tell({ do: 'set deposit first', on: chance(0.8), by: chief() });
    const isEasy = (item: string) => !model.item(item).batches;
    const some = orders('sales').filter(({ status, revision, lines }) => revision > 0 && (status === 'confirmed' || status === 'draft') && lines.some(({ item, open }) => isEasy(item) && Number(open) >= 1));
    if (some.length === 0) return;
    const asking = some.filter(({ id }) => money.depositState(id) !== null);
    const { id, partner, currency, status, date, lines, deposit } = pick(asking.length > 0 && chance(0.7) ? asking : some);
    if (status === 'draft' || !money.depositState(id) || chance(0.3)) {
      // Another percentage, or more or fewer goods for the same one.
      const isOther = !money.depositState(id) || chance(0.4);
      const wanted = pick(lines);
      const again = lines.map(({ line, item, quantity, unit, warehouse, discount, price, taxRate, due, for: link }) => ({
        line, item, unit, discount, price, taxRate, warehouse: warehouse ?? undefined, due: due ?? undefined, for: link ?? undefined,
        quantity: line === wanted.line && !isOther && Number(quantity) >= 1 ? String(Math.max(1, Math.floor(Number(quantity) * pick([0.6, 0.9, 1.5, 2])))) : quantity,
      }));
      if (status !== 'draft' && !tell({ do: 'reopen', order: id, by: 'sales' }).ok) return;
      tell({ do: 'save order', order: { id, kind: 'sales', partner, date, lines: again, deposit: isOther ? pick(['10', '30', '33.3', '100', '0', null]) : deposit }, by: 'sales' });
      if (!tell({ do: 'confirm', order: id, by: 'sales' }).ok) return;
    }
    const press = (share: number) => {
      if (chance(share)) tell({ do: money.depositState(id)?.letThrough && chance(0.6) ? 'ask for deposit again' : 'deliver without deposit', order: id, by: chief() });
    };
    const deliver = () => {
      const open = model.order(id).lines.filter(({ item, open: left }) => isEasy(item) && Number(left) >= 1);
      if (open.length === 0) return;
      const { warehouse } = pick(open);
      const document = newId('D');
      const goods = open.filter((line) => line.warehouse === warehouse).map(({ line, item, open: left }) => ({ order: id, orderLine: line, unit: model.item(item).unit, quantity: String(Math.max(1, Math.floor(Number(left) * pick([0.2, 0.5])))) }));
      const saved = tell({ do: 'save document', document: { id: document, kind: 'delivery', partner, ...(warehouse === null ? {} : { warehouse }), date: today(), lines: goods }, by: 'clerk' });
      if (!saved.ok) return;
      const answer = tell({ do: 'post document', document, by: 'clerk' });
      if (!answer.ok && answer.rule === 61 && chance(0.4)) {
        press(1);
        tell({ do: 'post document', document, by: 'clerk' });
      }
      if (model.document(document).status === 'draft' && chance(0.7)) tell({ do: 'delete document', document, by: 'manager' });
      if (answer.ok && does('bills to customers') && chance(0.6)) {
        const billed = tell({ do: 'bill', side: 'sales', what: [id], as: newId('N'), by: accountant() });
        for (const made of (billed.ok && billed.made) || []) postIt(made);
      }
    };
    if (chance(0.4)) deliver();
    press(0.2);
    const missing = money.depositState(id)?.missing ?? '0';
    if (missing !== '0' && does('payments')) {
      const part = amount(Math.max(1, Math.round(inCents(missing, currency) * pick([0.5, 1, 1, 1.2]))), currency);
      const payment = newId('Y');
      const isPosted = pays({ id: payment, kind: 'received', partner, currency, date: today(), amount: part, lines: chance(0.85) ? [{ order: id, amount: part }] : [] });
      if (isPosted && on('reversal') && chance(0.2)) tell({ do: 'reverse payment', payment, as: newId('Y'), date: today(), by: chief() });
    }
    press(0.1);
    deliver();
    if (chance(0.5)) deliver();
  };
  /** Money for an order, or money that says nothing. */
  const tellDeposit = () => {
    const side = pick(SIDES);
    const some = orders(side).filter(({ status, revision }) => (revision > 0 && status !== 'cancelled') || slip(0.05));
    if (some.length === 0) return;
    const { id, partner, currency } = pick(some);
    const whole = Math.max(2, inCents(money.orderTotals(id).total, currency));
    const part = amount(between(1, Math.min(whole, 10_000_000)), currency);
    pays({
      id: newId('Y'), kind: side === 'sales' ? 'received' : 'paid', partner, currency, date: someDate(),
      amount: chance(0.7) ? part : formatDecimal(parseDecimal(part)! + parseDecimal(amount(100, currency))!), lines: chance(0.85) ? [{ order: id, amount: part }] : [],
    });
  };

  // ---- Approvals of money that goes out ----

  /** `low`: so that most of what goes out is above it. */
  const tellAmounts = (low = false) => {
    const one = () => pick(low ? ['0', decimal(between(1, 50_000), 2)] : [null, '0', ...[100_000, 5_000_000, 100_000_000].map((most) => decimal(between(1, most), 2))]);
    tell({ do: 'set approval amounts', payments: one(), bills: one(), by: chief() });
  };
  /** Payments to a supplier are put on hold, for another reason too, or the hold is taken off. */
  const tellHold = (supplier = pick(['SU1', 'SU2'])) => {
    const isHeld = money.paymentHold(supplier) !== null;
    const reason = isHeld && chance(0.6) ? null : slip(0.1) ? ' ' : pick(['Two desks were broken', 'The price is in dispute', 'Waiting for their credit']);
    tell({ do: 'hold payments', supplier, reason, by: chief() });
  };
  /** In the middle of a payment, for the one who is paid. Without the switch no chance is drawn, so that other stories stay as they were. */
  const maybeHold = (supplier: string, share: number) => {
    if (isAskedFor('payment holds') && chance(share)) tellHold(supplier);
  };
  /** Saves a draft payment again with something changed. A line keeps its number. */
  const changePayment = (id: string) => {
    const draft = money.payment(id);
    const { kind, partner, date, account, reference } = draft;
    const payment: Payment & { date: Day } = {
      id, kind, partner, date, account, currency: draft.currency, amount: draft.amount, inAccount: draft.inAccount ?? undefined, reference: reference ?? undefined, lines: draft.lines,
    };
    const [first, ...rest] = draft.lines;
    const { currency } = draft;
    const lower = (value: Decimal) => amount(Math.max(1, Math.floor(inCents(String(value), currency) * pick([0.5, 0.9]))), currency);
    const higher = (value: Decimal) => amount(inCents(String(value), currency) + between(1, 5_000), currency);
    const ofParty = orders(draft.side).filter((order) => order.partner === draft.partner && order.currency === currency && order.revision > 0 && order.status !== 'cancelled' && !draft.lines.some((line) => line.order === order.id));
    const changes: (() => void)[] = [
      () => (payment.amount = lower(draft.amount)),
      () => (payment.amount = higher(draft.amount)),
      () => (payment.date = someDate()),
      ...(first ? [
        // The line first and then the amount, or the line alone.
        () => (payment.lines = [{ ...first, amount: lower(first.amount) }, ...rest]),
        () => {
          const less = lower(first.amount);
          payment.lines = [{ ...first, amount: less }, ...rest];
          payment.amount = formatDecimal(parseDecimal(draft.amount)! - parseDecimal(first.amount)! + parseDecimal(less)!);
        },
        () => (payment.lines = [{ ...first, amount: higher(first.amount) }, ...rest]),
      ] : []),
      ...(ofParty.length > 0 && draft.kind === 'paid' ? [() => (payment.lines = [...draft.lines, { order: pick(ofParty).id, amount: amount(between(1, 5_000), currency) }])] : []),
    ];
    pick(changes)();
    if (Number(payment.amount) > 0) tell({ do: 'save payment', payment, by: accountant() });
  };
  /** Money that goes out, approved before it is posted, and changed in between. */
  const tellApprovedPayment = () => {
    const dinars = openItems('purchase').filter(({ currency, open }) => currency === 'KWD' && isAbove(open));
    // The dinar has no rate on some of the days that a payment may have.
    const inDinars = dinars.length > 0 && chance(0.5) ? pick(dinars) : undefined;
    const found = inDinars ? { side: inDinars.side, partner: inDinars.partner, currency: inDinars.currency, above: [inDinars], below: [] } : party();
    const ordered = !inDinars && chance(0.65) ? orders('purchase').filter(({ status, revision }) => revision > 0 && status !== 'cancelled') : [];
    if (!found && ordered.length === 0) return;
    const id = newId('Y');
    let payment: Omit<Payment, 'account'> & { date: Day };
    if (ordered.length > 0) {
      const { id: order, partner, currency } = pick(ordered);
      // Around what the order comes to, so that some are above it.
      const part = amount(Math.max(1, Math.round(inCents(money.orderTotals(order).total, currency) * pick([0.3, 0.6, 1, 1.1, 1.5]))), currency);
      payment = { id, kind: 'paid', partner, currency, date: today(), amount: part, lines: [{ order, amount: part }] };
    } else {
      const { side, partner, currency, above, below } = found!;
      const settled = side === 'purchase' ? above : below;
      if (settled.length === 0) return;
      const lines = someOf(settled, 2).map(({ id: item, open }) => ({ item, amount: size(open) }));
      const date = on('dates in the past') && chance(inDinars ? 0.7 : 0.2) ? addDays(today(), -between(9, 12)) : today();
      payment = { id, kind: side === 'purchase' ? 'paid' : 'paid back', partner, currency, date: isOpen(date) ? date : today(), amount: formatDecimal(lines.reduce((sum, line) => sum + parseDecimal(line.amount)!, 0n)), lines };
    }
    const { by, from } = throughBank(payment.currency);
    if (isAskedFor('approvals') && chance(0.25)) tellAmounts(true);
    if (payment.kind === 'paid') maybeHold(payment.partner, 0.3);
    if (!tell({ do: 'save payment', payment: { ...payment, ...from }, by }).ok) return;
    if (chance(0.7)) tell({ do: 'approve payment', payment: id, by: chief() });
    if (payment.kind === 'paid') for (const share of [0.3, 0.5, 0.5]) maybeHold(payment.partner, share);
    for (let times = between(0, 2); times > 0; times--) changePayment(id);
    if (money.payment(id).approval ? chance(0.3) : slip(0.1)) tell({ do: 'take payment approval back', payment: id, by: chief() });
    if (isAskedFor('approvals') && chance(0.1)) tellAmounts();
    // Another payment in advance on the same order, which may be taken back again.
    const [{ order: again } = {}] = money.payment(id).lines;
    if (again !== undefined && chance(0.85)) {
      const { partner, currency } = model.order(again);
      const part = amount(Math.max(1, Math.round(inCents(money.orderTotals(again).total, currency) * pick([0.2, 0.6, 1]))), currency);
      const other = newId('Y');
      const isPosted = pays({ id: other, kind: 'paid', partner, currency, date: today(), amount: part, lines: [{ order: again, amount: part }] });
      if (isPosted && on('reversal') && chance(0.4)) {
        tell({ do: 'post payment', payment: id, by });
        tell({ do: 'reverse payment', payment: other, as: newId('Y'), date: today(), by: chief() });
      }
    }
    if (money.payment(id).status !== 'draft') return;
    const answer = tell({ do: 'post payment', payment: id, by });
    if (answer.ok) return;
    if (!(answer.rule === 95 && chance(0.7) && approveAndPost(id)) && chance(0.7)) tell({ do: 'delete payment', payment: id, by });
  };
  /** Rules 64 and 66: Accounts and the accounts manager undo and write off, on money that a payment took out. */
  const tellMoneyOut = () => {
    const isOut = (id: string) => {
      const { kind, document, reversed } = money.item(id);
      return !reversed && (kind === 'payment' || kind === 'deposit') && ['paid', 'paid back'].includes(money.payment(document).kind);
    };
    const matches = money.matches().filter(({ undone, forGood, items }) => undone === null && !forGood && items.some(isOut));
    const items = SIDES.flatMap((side) => money.items(side)).filter(({ id, open }) => open !== '0' && isOut(id));
    if (matches.length > 0 && (items.length === 0 || chance(0.4))) {
      const { number: match, items: [first] } = pick(matches);
      // Both entries of one match, or others of the same side, write-offs too, and now and then one that is undone already.
      const others = money.matches().filter((one) => one.number !== match && !one.forGood && (one.undone === null || slip(0.3)) && money.item(one.items[0]).side === money.item(first).side);
      const also = !chance(0.75) ? undefined : others.length === 0 || chance(0.2) ? [match] : someOf(others, 3).map(({ number }) => number);
      return void tell({ do: 'undo', match, ...(also ? { also } : {}), by: accountant() });
    }
    if (items.length === 0) return;
    const { id, side, partner, currency, open } = pick(items);
    const reason = pick(['bank charge', 'early payment discount'] as const);
    const whole = inCents(size(open), currency);
    if (whole < 2 || chance(0.4)) return void tell({ do: 'write off', items: [{ item: id }], reason, by: accountant() });
    // It comes back, but for a part that the line writes off.
    const back = amount(between(1, whole - 1), currency);
    pays({
      id: newId('Y'), kind: side === 'purchase' ? 'received back' : 'received', partner, currency, date: today(), amount: back,
      lines: [{ item: id, amount: back, writeOff: formatDecimal(parseDecimal(size(open))! - parseDecimal(back)!), reason }],
    });
  };
  /** A supplier's bill for freight or repairs, approved before it is posted, and changed in between. */
  const tellApprovedBill = () => {
    const id = newId('N');
    const by = accountant();
    const currency = pick(['USD', 'USD', 'JPY', 'KWD', 'KWD']);
    if (chance(0.4)) tellAmounts(true);
    const lines = [extraLine(currency, false), ...(chance(0.4) ? [extraLine(currency)] : [])];
    if (!tell({ do: 'save money bill', bill: { id, side: 'purchase', kind: 'bill', partner: pick(['SU1', 'SU2']), currency, date: someDate(), lines }, by }).ok) return;
    if (chance(0.7)) tell({ do: 'approve money bill', bill: id, by: chief() });
    for (let times = between(0, 2); times > 0; times--) {
      const bill = savedAgain(model, id);
      const [first, ...rest] = bill.lines!;
      const price = amount(Math.max(1, Math.round(inCents(first.price as string, currency) * pick([0.5, 0.9, 1.1]))), currency);
      if (!tell({ do: 'save money bill', bill: { ...bill, lines: [{ ...first, price }, ...rest] }, by: accountant() }).ok) return;
    }
    if (money.showBill(id).approval ? chance(0.6) : slip(0.1)) tell({ do: 'take bill approval back', bill: id, by: chief() });
    if (savePaper(id)) postIt(id);
  };

  // ---- The rest ----

  const tellMatching = () => {
    const what = between(1, 8);
    if (what <= 5) {
      const found = party(true);
      if (!found || ((found.above.length === 0 || found.below.length === 0) && !slip(0.2))) return;
      tell({ do: 'match', items: [...someOf(found.above, 3), ...someOf(found.below, 3)].map(({ id }) => id), by: accountant() });
    } else if (what <= 7) {
      const matches = money.matches().filter(({ undone, forGood }) => (undone === null && !forGood) || slip(0.15));
      if (matches.length > 0) tell({ do: 'undo', match: pick(matches).number, by: accountant() });
    } else {
      const found = party();
      if (!found) return;
      const { id, open } = pick([...found.above, ...found.below]);
      const isAll = inCents(size(open), found.currency) < 5_000;
      const tooMuch = amount(inCents(size(open), found.currency) + 1, found.currency);
      tell({
        do: 'write off', items: [{ item: id, ...(slip(0.2) ? { amount: tooMuch } : isAll ? {} : { amount: amount(between(1, 500), found.currency) }) }],
        reason: pick(['bank charge', 'early payment discount', 'small difference', 'will not be paid']), by: chance(0.7) ? 'accounts manager' : accountant(),
      });
    }
  };
  const tellDue = () => {
    const due = SIDES.flatMap((side) => money.items(side)).filter((item) => item.due !== null && !item.reversed);
    if (due.length === 0) return;
    const { id, date } = pick(due);
    tell({ do: 'change due', bill: id, due: addDays(date, slip(0.1) ? -1 : between(0, 60)), by: accountant() });
  };
  const tellReversal = () => {
    const known = [...billsNow().map((bill) => ({ ...bill, isBill: true })), ...paymentsNow().map((payment) => ({ ...payment, isBill: false }))]
      .filter(({ status }) => status === 'posted' || (status !== 'draft' && slip(0.05)));
    if (known.length === 0) return;
    const { id, date, isBill } = pick(known);
    const rest = { as: newId(isBill ? 'N' : 'Y'), date: slip(isBill ? 0.05 : 0.2) ? addDays(date, -1) : chance(0.3) && isOpen(date) ? date : today(), by: chief() };
    if (isBill) reverseBill(id, rest);
    else tell({ do: 'reverse payment', payment: id, ...rest });
  };
  const reverseBill = (bill: string, rest: { as: string; date: Day; by: MoneyWho }) => {
    const reversing = { do: 'reverse money bill', bill, ...rest } as const;
    const lost = lostRate(bill);
    if (!lost || slip(0.7)) {
      const answer = tell(reversing);
      if (answer.ok || !lost) return;
    }
    // Its rate was corrected since: the old one is entered again, and corrected again after the reversal.
    tell({ do: 'save exchange rate', rate: { ...lost, buys: money.showBill(bill).rate! }, by: 'accounts manager' });
    tell({ ...reversing, by: 'accounts manager' });
    tell({ do: 'save exchange rate', rate: lost, by: 'accounts manager' });
  };
  /** The rate that is now where the one of a posted bill was, if that one is gone. */
  const lostRate = (id: string): ExchangeRate | undefined => {
    const { currency, date, rate } = money.showBill(id);
    const all = money.exchangeRates().filter((one) => one.currency === currency);
    return all.length === 0 || all.some(({ buys }) => Number(buys) === Number(rate)) ? undefined : all.filter(({ from }) => from <= date).at(-1);
  };
  /** Goods without an order are taken back though they are billed: what was bought can be, what was sold only after its bill (rule 52). */
  const tellPlainBack = () => {
    const some = sides.map(plain).map((moved) => moved.filter(({ id, lines }) => lines.some(({ line }) => money.billed({ movement: id, line }) !== '0'))).filter(({ length }) => length > 0);
    // Only a purchase comes back while it is billed.
    if (some.length > 0) tell({ do: 'reverse', movement: pick(chance(0.7) ? some.at(-1)! : some[0]).id, as: newId('M'), date: today(), by: 'manager' });
  };
  /** Somebody finds that a rate was mistyped, and corrects it where it stands. */
  const tellCorrectedRate = () => {
    const used = billsNow().filter(({ status, currency }) => status === 'posted' && currency !== 'USD');
    if (used.length === 0) return;
    const { id, currency, date } = pick(used);
    const { from, buys } = money.exchangeRates().filter((one) => one.currency === currency && one.from <= date).at(-1)!;
    const buysNow = currency === 'JPY' ? decimal(Math.round(Number(buys) * between(95, 105)), 2) : decimal(Math.round(Number(buys) * 1_000 * between(95, 105)), 5);
    tell({ do: 'save exchange rate', rate: { currency, from, buys: buysNow }, by: slip(0.1) ? 'accounts' : 'accounts manager' });
    if (on('reversal') && chance(0.5)) reverseBill(id, { as: newId('N'), date: today(), by: chief() });
  };
  const tellOldDraft = () => {
    const bills = billsNow().filter(({ status }) => status === 'draft');
    if (bills.length > 0) return postIt(pick(bills).id);
    const payments = paymentsNow().filter(({ status }) => status === 'draft');
    if (payments.length > 0) tell({ do: 'post payment', payment: pick(payments).id, by: accountant() });
  };
  const tellCreditLimit = () => {
    if (chance(0.5)) {
      const customer = pick(['CU1', 'CU2']);
      const owes = Number(money.exposure(customer));
      const limit = chance(0.4) ? null : slip(0.5) ? decimal(between(0, 10_000), 2) : decimal(Math.ceil(Math.max(0, owes) * 100) + between(0, 50_000_000), 2);
      tell({ do: 'set credit', customer, limit, onHold: slip(0.25), by: chief() });
    } else {
      // Drawn only where there is one, so that other stories stay as they were.
      const approved = orders('sales').filter((order) => order.approved === true);
      if (approved.length > 0 && chance(0.8)) return void tell({ do: 'take approval back', order: pick(approved).id, by: chief() });
      const some = orders('sales').filter(({ status }) => status === 'draft' || status === 'confirmed');
      if (some.length > 0) tell({ do: 'approve credit', order: pick(some).id, by: chief() });
    }
  };
  const tellBroughtOver = () => {
    const side = pick(SIDES);
    const id = newId('N');
    const date = someDate();
    if (chance(0.6)) {
      const partner = pick(side === 'sales' ? ['CU1', 'CU2'] : ['SU1', 'SU2']);
      const currency = pick(['USD', 'JPY']);
      const whole = between(1, 500_000);
      const known = billsNow().filter((bill) => bill.kind === 'opening' && bill.side === side && bill.partner === partner && bill.status === 'posted');
      const former = slip(0.08) ? undefined : slip(0.15) && known.length > 0 ? ` ${(known[0].reference ?? known[0].number)!.toLowerCase()} ` : `Old-${id}`;
      const rest = { ...(side === 'sales' ? { reference: former } : { number: former }), ...(chance(0.4) ? {} : { due: addDays(date, between(-30, 10)) }) };
      tell({ do: 'save money bill', bill: { id, side, kind: 'opening', partner, currency, date, ...rest, amount: amount(slip(0.15) ? 0 : chance(0.3) ? -whole : whole, currency) }, by: chief() });
    } else {
      const some = orders(side).filter(({ id: order, status, lines }) => (status === 'confirmed' || status === 'closed') && lines.some(({ line }) => Number(money.toBill({ order, line })) > 0));
      if (some.length === 0) return;
      const { id: order, partner, currency, lines } = pick(some);
      const ready = lines.filter(({ line }) => Number(money.toBill({ order, line })) > 0).map(({ line }): BillLine => (
        { goods: { order, line }, quantity: money.toBill({ order, line }), ...(chance(0.3) ? { amount: '0' } : side === 'purchase' ? { amount: amount(between(0, 90_000), currency) } : {}) }
      ));
      if (!tell({ do: 'save money bill', bill: { id, side, kind: 'settled outside', partner, currency, date: today(), lines: ready }, by: chief() }).ok) return;
    }
    if (model.money.bills().includes(id)) tell({ do: 'post money bill', bill: id, by: chief() });
  };
  const tellClosing = () => {
    const closed = stockClosedThrough();
    if (closed < addDays(today(), -100) && !slip(0.2)) return;
    // Now and then they are reopened by an earlier day.
    tell({ do: 'close accounts', through: addDays(closed, slip(0.1) ? 1 : -between(0, 3)), by: chief() });
  };
  const tellExport = () => {
    const made = money.exports().filter(({ status }) => status === 'made');
    if (made.length > 0 && chance(0.3)) tell({ do: 'take back money export', export: slip(0.4) ? money.exports()[0].id : made.at(-1)!.id, by: chief() });
    else tell({ do: 'make export', as: newId('X'), through: addDays(today(), -between(0, 8)), by: accountant() });
  };

  return [
    ...(sides.length > 0 ? [[14, tellBill], [4, tellByHand], [3, tellChangedAndClosed]] satisfies [number, () => void][] : []),
    ...(does('credits') ? [[6, tellCredit], [6, tellSentBack]] satisfies [number, () => void][] : []),
    ...(does('payments') ? [[9, tellPayment], [3, tellDeposit]] satisfies [number, () => void][] : []),
    ...(does('matching') ? [[8, tellMatching], [1, tellDue]] satisfies [number, () => void][] : []),
    ...(on('reversal') ? [[3, tellReversal]] satisfies [number, () => void][] : []),
    ...(sides.length > 0 ? [[1, tellOldDraft]] satisfies [number, () => void][] : []),
    ...(does('credit limits') ? [[2, tellCreditLimit]] satisfies [number, () => void][] : []),
    ...(on('reversal') && sides.length > 0 ? [[1, tellPlainBack]] satisfies [number, () => void][] : []),
    ...(does('corrected rates') ? [[2, tellCorrectedRate]] satisfies [number, () => void][] : []),
    ...(does('brought over') ? [[2, tellBroughtOver]] satisfies [number, () => void][] : []),
    ...(does('closed accounts') ? [[1, tellClosing]] satisfies [number, () => void][] : []),
    ...(does('exports') ? [[3, tellExport]] satisfies [number, () => void][] : []),
    ...(isAskedFor('approvals') ? [[3, () => tellAmounts()], [12, tellApprovedPayment], [6, tellApprovedBill], [6, tellMoneyOut]] satisfies [number, () => void][] : []),
    ...(isAskedFor('deposits first') ? [[32, tellDepositFirst]] satisfies [number, () => void][] : []),
    ...(isAskedFor('payment holds') ? [[2, () => tellHold()], [isAskedFor('approvals') ? 4 : 10, tellApprovedPayment]] satisfies [number, () => void][] : []),
  ];
}
