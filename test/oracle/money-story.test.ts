import { describe, expect, it } from 'vitest';
import type { Bill } from './bills';
import { brokenExports, inNoExport, sheetsOf } from './export-holds';
import { booksOf, broken } from './holds';
import { createModel, type Answer, type Model } from './model';
import { parseDecimal } from './decimal';
import { brokenMoney, moneyBooksOf, writtenIntoClosed, type MoneyBooks } from './money-holds';
import { APPROVAL_STEPS, DEPOSIT_STEPS, HOLD_STEP, MONEY_KINDS, MONEY_STEPS } from './money-story';
import { KINDS, play, settle, story, world, type AnyStep, type Kind, type StoryOptions } from './story';

const TODAY = '2026-12-23';
/** Early in a month, what is undone or reversed is often of the month before, so that both go into an export. */
const EARLY = '2027-01-04';
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

/** Plays a story with bills from the beginning, the way a posting card's test does. */
function retell({ today = TODAY, ...options }: Omit<StoryOptions, 'today'> & { today?: string }, look: (model: Model, step: AnyStep, answer: Answer) => void = () => {}) {
  const steps = story({ today, trade: true, money: true, length: 300, ...options });
  const moments: number[] = [];
  const places = world(today, true, options.making !== undefined, true);
  let moment = Date.parse(today);
  const model = createModel({ now: () => moment, billing: true });
  settle(model, places);
  const answers = steps.map((step) => {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    const answer = play(model, step, moments, places);
    look(model, step, answer);
    return answer;
  });
  return { steps, answers, model, ends: new Date(moment).toISOString().slice(0, 10) };
}
const exportTheRest = ({ model: { money }, ends }: ReturnType<typeof retell>) => expect(money.makeExport('the rest', ends)).toEqual({ ok: true });
const NOTHING: MoneyBooks = { items: [], entries: [], bills: [], payments: [], billed: [], exports: [] };

describe('random stories with bills and payments', () => {
  it.each(SEEDS.slice(0, 25))('seed %i leaves what the design promises', (seed) => {
    let books = NOTHING;
    let closed = '';
    let state: string | undefined;
    const { model } = retell({ seed }, (model, step, answer) => {
      const now = moneyBooksOf(model);
      const told = JSON.stringify([now, model.money.matches(), model.ledger(), model.orders().map((id) => model.order(id))]);
      expect(brokenMoney(now), JSON.stringify(step)).toEqual([]);
      expect(writtenIntoClosed(books, now, closed), JSON.stringify(step)).toEqual([]);
      if (!answer.ok && state !== undefined) expect(told, `${JSON.stringify(step)} was refused`).toBe(state);
      [books, state, closed] = [now, told, model.accountsClosedThrough()];
    });
    expect(broken(booksOf(model))).toEqual([]);
  });

  it('bill an order as it was last confirmed, whatever was typed on it since', () => {
    type Line = Pick<ReturnType<Model['order']>['lines'][number], 'quantity' | 'unit' | 'price' | 'discount' | 'taxRate'>;
    let changed = 0;
    for (const seed of SEEDS) {
      const agreed = new Map<string, Line>();
      retell({ seed }, (model, step, answer) => {
        if (!answer.ok) return;
        if (step.do === 'confirm') for (const line of model.order(step.order).lines) agreed.set(`${step.order} ${line.line}`, line);
        if (step.do !== 'bill') return;
        for (const { goods, quantity, unit, price, discount, taxRate } of (answer.made ?? []).flatMap((id) => model.money.showBill(id).lines)) {
          if (!goods || !('order' in goods)) continue;
          const now = model.order(goods.order).lines.find(({ line }) => line === goods.line)!;
          const then = agreed.get(`${goods.order} ${goods.line}`)!;
          if ([now.quantity, now.unit, now.price, now.discount, now.taxRate].join() !== [then.quantity, then.unit, then.price, then.discount, then.taxRate].join()) changed++;
          expect([discount, taxRate]).toEqual([then.discount, then.taxRate]);
          if (unit === then.unit) {
            expect(price).toBe(then.price);
            const isAll = !answer.drafts && model.money.toBill(goods) === now.ordered;
            if (isAll) expect(quantity).toBe(then.quantity);
          } else expect(unit).toBe(model.item(now.item).unit);
        }
      });
    }
    expect(changed).toBeGreaterThan(30);
  });

  it('are the same for the same seed, and leave the stories without bills as they were', () => {
    expect(story({ seed: 7, today: TODAY, trade: true, money: true })).toEqual(story({ seed: 7, today: TODAY, trade: true, money: true }));
    expect(story({ seed: 7, today: TODAY, trade: true, money: false })).toEqual(story({ seed: 7, today: TODAY, trade: true }));
  });

  it('reach what bills and payments can do, and most of what refuses them', () => {
    const met = new Set<string>();
    const accepted = new Set<string>();
    const postings = { all: 0, accepted: 0 };
    const times = { 'two terms, two bills': 0, 'billed, and taken back': 0 };
    // More stories than the other tests have, for what is rare.
    for (let seed = 1; seed <= 80; seed++) {
      const saved = new Map<string, Bill>();
      const steps: AnyStep[] = [];
      const told = retell({ seed, today: seed % 2 === 0 ? EARLY : TODAY }, (now, step, answer) => {
        const isPosting = step.do === 'post money bill' || step.do === 'post payment';
        if (isPosting) postings.all++;
        if (!answer.ok) return void met.add(`${MONEY_STEPS.has(step.do) ? 'money' : step.do} ${answer.rule}`);
        if (isPosting) postings.accepted++;
        accepted.add(step.do);
        if (step.do === 'post money bill') {
          const { side, kind, lines, currency, total, accepted: isAccepted } = now.money.showBill(step.bill);
          const orders = new Set(lines.flatMap(({ goods }) => (goods && 'order' in goods ? [goods.order] : [])));
          const which = [
            `${side} ${kind}`, currency, ...(total === '0' ? ['a total of zero'] : []), ...(isAccepted ? ['a difference accepted'] : []), ...(orders.size > 1 ? ['one bill for several orders'] : []),
            ...lines.map(({ goods, credits, quantity, forGoodsSentBack }) =>
              (forGoodsSentBack ? 'for goods sent back' : credits ? `${side} credit ${quantity === null ? 'price only' : 'with quantity'}` : goods && 'movement' in goods ? 'a plain line' : '')),
          ];
          for (const one of which) accepted.add(one);
        }
        if (step.do === 'post payment') {
          const { kind, lines } = now.money.payment(step.payment);
          accepted.add(kind);
          for (const { order, writeOff } of lines) if (order || writeOff) accepted.add(order ? 'a deposit' : 'paid and written off');
        }
        if (step.do === 'bill' && answer.passedOver) accepted.add('an order passed over');
        if (step.do === 'bill' && new Set((answer.made ?? []).map((id) => now.money.showBill(id)).map(({ partner, currency }) => partner + currency)).size < (answer.made ?? []).length) times['two terms, two bills']++;
        if (step.do === 'post money bill' && now.money.showBill(step.bill).kind === 'opening' && Number(now.money.showBill(step.bill).total) > 0) {
          accepted.add(saved.get(step.bill)!.due === undefined ? 'opening without a due date' : 'opening with a due date');
        }
        if (step.do === 'save money bill') saved.set(step.bill.id, step.bill);
        if (step.do === 'write off' && step.items.length === 1 && now.money.item(step.items[0].item).open !== '0') accepted.add('a part written off');
        if (step.do === 'reverse payment') {
          const { lines } = now.money.payment(step.payment);
          if (lines.some(({ order }) => order) && lines.some(({ item }) => item)) accepted.add('a payment for a deposit and a bill comes back');
        }
        if (step.do === 'reverse' && now.movement(step.movement).lines.some(({ line }) => now.money.billed({ movement: step.movement, line }) !== '0')) times['billed, and taken back']++;
        if (step.do === 'save exchange rate') accepted.add('a rate overwritten');
        if (step.do === 'reverse money bill') {
          // Rule 59: every figure is the opposite of the original's, and the rate is the same.
          const [bill, back] = [step.bill, step.as].map((id) => now.money.showBill(id));
          expect([back.rate, Number(back.company) + Number(bill.company)]).toEqual([bill.rate, 0]);
          const figures = ({ net, total, taxes, lines }: typeof bill, sign: number) =>
            [net, total, ...taxes.map(({ tax }) => tax), ...lines.flatMap(({ amount, tax, company }) => [amount, tax, company])].map((one) => sign * Number(one ?? 0) + 0);
          expect(figures(back, -1)).toEqual(figures(bill, 1));
          const { currency, rate } = bill;
          if (currency !== 'USD' && now.money.exchangeRates().every((one) => one.currency !== currency || Number(one.buys) !== Number(rate))) accepted.add('reversed though no day has its rate any more');
        }
        steps.push(step);
      });
      const { model } = told;
      exportTheRest(told);
      if (model.money.matches().some(({ items }) => items.some((item) => item.includes('/')))) accepted.add('a deposit used');
      for (const { id } of model.money.exports()) {
        const { bills, matches } = model.money.exported(id);
        if (bills.some(({ reverses }) => reverses !== null)) accepted.add('a reversal exported');
        if (matches.some(({ isUndo }) => isUndo)) accepted.add('an Undo exported');
      }
    }
    // Rare, but not told once by chance.
    expect(Math.min(...Object.values(times)), JSON.stringify(times)).toBeGreaterThanOrEqual(5);
    const rules = [2, 30, 52, 54, 55, 56, 57, 58, 59, 60, 62, 63, 64, 65, 66, 68, 69, 71, 72, 86, 87, 90, 'role'];
    expect(rules.filter((rule) => !met.has(`money ${rule}`))).toEqual([]);
    expect(['confirm 85', 'post document 85', 'reverse document 40', 'reverse 59', 'cancel 32'].filter((one) => !met.has(one))).toEqual([]);
    const all = [
      ...[...MONEY_STEPS].filter((step) => !([...APPROVAL_STEPS, ...DEPOSIT_STEPS, HOLD_STEP] as readonly string[]).includes(step)), 'sales bill', 'sales credit', 'sales opening', 'sales settled outside', 'purchase bill', 'purchase credit', 'purchase opening', 'purchase settled outside',
      'USD', 'JPY', 'KWD', 'a total of zero', 'a difference accepted', 'one bill for several orders', 'for goods sent back', 'a plain line', 'sales credit price only',
      'sales credit with quantity', 'purchase credit price only', 'purchase credit with quantity', 'received', 'paid back', 'paid', 'received back', 'a deposit', 'a deposit used',
      'paid and written off', 'an order passed over', 'a reversal exported', 'an Undo exported',
      'opening without a due date', 'opening with a due date', 'a part written off', 'a payment for a deposit and a bill comes back', 'a rate overwritten',
      'reversed though no day has its rate any more',
    ];
    expect(all.filter((name) => !accepted.has(name))).toEqual([]);
    expect(postings.accepted / postings.all).toBeGreaterThan(2 / 3);
  });

  it('hold nothing that is refused when refusals are off', () => {
    for (const seed of SEEDS) {
      const { steps, answers } = retell({ seed, kinds: { refusals: false } });
      expect(steps.length).toBeGreaterThanOrEqual(300);
      expect(answers.filter((answer) => !answer.ok)).toEqual([]);
    }
  });

  it('enter numbers that are alike where that is asked for, and say that it is another paper', () => {
    const met = { named: 0, 'let through': 0, 'typed once more': 0 };
    for (const seed of SEEDS.slice(0, 10)) {
      let named = '';
      const { model } = retell({ seed, money: { 'alike numbers': true } }, (_, step, answer) => {
        if (!answer.ok && answer.alike !== undefined && step.do === 'post money bill') {
          if (named === step.bill) met['typed once more']++;
          named = step.bill;
          met.named++;
        } else if (answer.ok && step.do === 'post money bill' && step.bill === named) met['let through']++;
      });
      expect(brokenMoney(moneyBooksOf(model))).toEqual([]);
    }
    expect(Object.values(met).every((times) => times > 0), JSON.stringify(met)).toBe(true);
  });

  /** Rule 95, looked at from outside: what was posted, with the amounts in Settings and the rates as they were then. */
  it('let no large payment or bill through without an approval where that is asked for, and stop nothing while the amounts are empty', () => {
    const met: Record<string, number> = {};
    const meet = (what: string) => (met[what] = (met[what] ?? 0) + 1);
    for (const seed of SEEDS) {
      let amounts: { payments: string | null; bills: string | null } = { payments: null, bills: null };
      let books = '[]';
      let approved = new Set<string>();
      const { model } = retell({ seed, money: { approvals: true } }, ({ money }, step, answer) => {
        const title = `seed ${seed}: ${JSON.stringify(step)}`;
        const most = step.do === 'post payment' ? amounts.payments : amounts.bills;
        const drafts = [...money.payments().map((id) => money.payment(id)), ...money.bills().map((id) => money.showBill(id))];
        const [before, now] = [{ books, approved }, JSON.stringify(drafts)];
        [books, approved] = [now, new Set(drafts.filter(({ status, approval }) => status === 'draft' && approval).map(({ id }) => id))];
        if (answer.ok && (APPROVAL_STEPS as readonly string[]).includes(step.do)) meet(step.do);
        // Rules 64 and 66: what a payment took out is undone and written off by the accounts manager.
        const touched = step.do === 'undo' ? money.matches().filter(({ number, reason }) => (number === step.match || step.also?.includes(number)) && reason === null).flatMap(({ items }) => items)
          : step.do === 'write off' ? step.items.map(({ item }) => item)
          : step.do === 'post payment' ? money.payment(step.payment).lines.flatMap(({ item, writeOff }) => (item !== undefined && writeOff !== undefined ? [item] : [])) : [];
        if (touched.some((id) => money.payments().includes(money.item(id).document) && ['paid', 'paid back'].includes(money.payment(money.item(id).document).kind))) {
          const what = `${step.do} of money out by ${'by' in step ? step.by : ''}`;
          if (answer.ok) meet(amounts.payments === null ? 'money out while the amount is empty' : what);
          else if (answer.says.includes('took out the money')) meet(`${what} is refused`);
          if (answer.ok && amounts.payments !== null) expect('by' in step && step.by, title).toBe('accounts manager');
        }
        if (!answer.ok) {
          // A Post that is refused for want of an approval leaves *needed* on the draft, and nothing else.
          const waiting = answer.rule === 95 && (step.do === 'post payment' ? step.payment : step.do === 'post money bill' && step.bill);
          const wanted = waiting ? JSON.stringify(JSON.parse(before.books).map((one: { id: string }) => (one.id === waiting ? { ...one, approvalState: 'needed' } : one))) : before.books;
          expect(now, `${title} was refused`).toBe(wanted);
          if (waiting && wanted !== before.books) meet('needed since a Post was refused');
          if (step.do === 'undo' && step.also && !step.also.includes(step.match)) meet(`several to undo, ${answer.notUndone!.length > 1 ? 'more than one' : 'one'} refused`);
          if (answer.rule === 95 && (step.do === 'post payment' || step.do === 'post money bill')) {
            expect(most, title).not.toBeNull();
            for (const why of ['above', 'no exchange rate', 'in advance on', 'are left over']) if (answer.says.includes(why)) meet(`${step.do}: ${why}`);
            if (answer.says.includes('were approved')) meet('refused with an approval');
            if (answer.says.includes('when it was approved')) meet('more above the order than was approved');
          }
        } else if (step.do === 'undo' && step.also) {
          meet(step.also.includes(step.match) ? 'a match ticked twice' : 'several undone');
          for (const number of [step.match, ...step.also]) expect(money.matches().find((one) => one.number === number)!.undone, title).not.toBeNull();
        } else if (step.do === 'set approval amounts') {
          amounts = { payments: step.payments, bills: step.bills };
          for (const [name, value] of Object.entries(amounts)) meet(`${name} ${value === null ? 'empty' : value === '0' ? 'zero' : 'filled in'}`);
        } else if (answer.needsNone) {
          meet('needs none');
          expect(now, title).toBe(before.books);
        } else if (step.do === 'approve payment') {
          // The page showed the same just before, and still does.
          const { amount: _, ...shown } = answer.approved!;
          expect(money.toApprove(step.payment), title).toEqual(shown);
          if (shown.orders.some(({ above }) => above !== '0')) meet('a line above its order is approved');
        } else if (step.do === 'save payment' || step.do === 'save money bill') {
          const [id, state] = step.do === 'save payment' ? [step.payment.id, money.payment(step.payment.id)] : [step.bill.id, money.showBill(step.bill.id)];
          if (before.approved.has(id)) meet(state.approval ? 'an approval stays with a save' : 'an approval goes with a save');
        } else if (most !== null && (step.do === 'post payment' || step.do === 'post money bill')) {
          const inCompany = (value: string, currency: string, date: string) => {
            const rate = currency === 'USD' ? { buys: 1 } : money.exchangeRates().filter((one) => one.currency === currency && one.from <= date).at(-1);
            return rate && Number(value) / Number(rate.buys);
          };
          // A cent and a half for what is rounded.
          const isLarge = (value: string, currency: string, date: string) => (inCompany(value, currency, date) ?? Infinity) > Number(most) + 0.015;
          if (step.do === 'post payment') {
            const { kind, currency, date, amount, approval } = money.payment(step.payment);
            if (kind === 'received' || kind === 'received back') return void meet('money that comes in');
            // What is left over is the payment's own item, less what its lines took of it.
            const own = parseDecimal(amount)! - money.matches().filter(({ by, items }) => by === step.payment && items.includes(step.payment)).reduce((sum, one) => sum + parseDecimal(one.amount)!, 0n)
              - money.items(kind === 'paid' ? 'purchase' : 'sales').filter((item) => item.document === step.payment && item.kind === 'deposit').reduce((sum, item) => sum + parseDecimal(item.amount.replace('-', ''))!, 0n);
            if (!isLarge(amount, currency, date) && own === 0n) return;
            meet('a payment with an approval');
            expect(Number(approval?.amount ?? -1), title).toBeGreaterThanOrEqual(Number(amount));
            expect(parseDecimal(approval!.leftOver)! >= own, title).toBe(true);
          } else if (step.do === 'post money bill') {
            const { side, kind, currency, date, lines, approval } = money.showBill(step.bill);
            const without = lines.filter(({ goods }) => goods === null).reduce((sum, line) => sum + Number(line.amount) + Number(line.tax), 0);
            if (side === 'sales' || kind !== 'bill' || !isLarge(String(without), currency, date)) return;
            meet('a bill with an approval');
            expect(Number(approval?.amount ?? -1), title).toBeGreaterThanOrEqual(without - 0.000001);
          }
        }
      });
      expect(brokenMoney(moneyBooksOf(model))).toEqual([]);
    }
    const all = [
      ...APPROVAL_STEPS, 'payments empty', 'payments zero', 'payments filled in', 'bills empty', 'bills zero', 'bills filled in', 'needs none', 'money that comes in',
      'post payment: above', 'post payment: no exchange rate', 'post payment: in advance on', 'post payment: are left over', 'post money bill: above', 'refused with an approval',
      'more above the order than was approved', 'needed since a Post was refused', 'a line above its order is approved', 'several undone', 'a match ticked twice', 'several to undo, one refused', 'several to undo, more than one refused',
      'an approval stays with a save', 'an approval goes with a save', 'a payment with an approval', 'a bill with an approval',
      ...['undo', 'write off', 'post payment'].flatMap((what) => [`${what} of money out by accounts is refused`, `${what} of money out by accounts manager`]), 'money out while the amount is empty',
    ];
    expect(all.filter((what) => (met[what] ?? 0) < 5), JSON.stringify(met)).toEqual([]);
  });

  it('let no delivery out before the deposit of its orders is in or the accounts manager let them through', () => {
    const met: Record<string, number> = {};
    const meet = (what: string) => (met[what] = (met[what] ?? 0) + 1);
    for (const seed of SEEDS) {
      let isOn = false;
      /** Worked out here from the steps: what each order was let through for. */
      const letThrough = new Map<string, number>();
      retell({ seed, money: { 'deposits first': true } }, (model, step, answer) => {
        const { money } = model;
        const title = `seed ${seed}: ${JSON.stringify(step)}`;
        /** All that was paid for the order, less what anything but its own bills took of it. */
        const missing = (id: string) => {
          const paid = money.items('sales').filter(({ kind, order, reversed }) => kind === 'deposit' && order === id && !reversed);
          const isOfOrder = (item: string) => money.bills().includes(money.item(item).document) && money.showBill(money.item(item).document).lines.some(({ goods }) => goods && 'order' in goods && goods.order === id);
          const elsewhere = money.matches().filter(({ undone, items, reason }) => undone === null && items.some((item) => paid.some((one) => one.id === item)) && (reason !== null || !items.some(isOfOrder)));
          const collected = paid.reduce((sum, { amount }) => sum - Number(amount), 0) - elsewhere.reduce((sum, { amount }) => sum + Number(amount), 0);
          if (elsewhere.length > 0) meet('a deposit that went elsewhere');
          if (paid.some(({ id: item }) => money.matches().some(({ undone, items }) => undone === null && items.includes(item) && items.some(isOfOrder)))) meet('a deposit that a bill of the order used');
          return Number(money.depositState(id)?.asked ?? 0) - collected;
        };
        const isMissing = (id: string) => missing(id) > 0.000001;
        if (step.do === 'set deposit first') {
          if (answer.ok) isOn = step.on;
          return void meet(answer.ok ? `switched ${step.on ? 'on' : 'off'}` : 'switched by somebody else');
        }
        if (step.do === 'deliver without deposit') {
          if (!answer.ok) return void meet(step.by !== 'accounts manager' ? 'let through by somebody else' : isOn ? 'asks for none' : 'let through while it is off');
          expect([isOn, isMissing(step.order)], title).toEqual([true, !answer.depositIsIn]);
          if (answer.depositIsIn) return void meet('the deposit is in');
          meet('let through');
          letThrough.set(step.order, Number(money.depositState(step.order)!.asked));
        } else if (step.do === 'ask for deposit again') {
          if (answer.ok) meet('asked for again');
          if (answer.ok) letThrough.delete(step.order);
        } else if (step.do === 'confirm' && answer.ok && letThrough.has(step.order)) {
          const isMore = Number(money.depositState(step.order)?.asked ?? 0) > letThrough.get(step.order)!;
          meet(isMore ? 'a higher deposit asks again' : 'no higher deposit does not');
          if (isMore) letThrough.delete(step.order);
        } else if (step.do === 'post document') {
          const document = model.document(step.document);
          const of = [...new Set(document.lines.map(({ order }) => order))];
          const isDelivery = document.kind === 'delivery' && document.side === 'sales';
          if (!isDelivery && !answer.ok) expect(answer.rule, title).not.toBe(61);
          if (!isDelivery) return void (isOn && answer.ok && document.side === 'sales' && of.some(isMissing) && meet('a return before the deposit'));
          const waiting = of.filter((id) => isMissing(id) && !letThrough.has(id));
          if (answer.ok) {
            if (isOn) expect(waiting, title).toEqual([]);
            meet(!isOn ? (waiting.length > 0 ? 'delivered while it is off' : 'nothing to wait for') : of.some(isMissing) ? 'delivered without the deposit' : of.some((id) => money.depositState(id)) ? 'delivered with the deposit' : 'delivered where none is asked for');
          } else if (answer.rule === 61) {
            expect([isOn, waiting.some((id) => answer.says.includes(id)), /\d[.,]\d/.test(answer.says)], title).toEqual([true, true, false]);
            meet('refused');
          }
        }
        for (const id of model.orders()) {
          const state = money.depositState(id);
          if (state) expect([id, state.letThrough && Number(state.letThrough.deposit)], title).toEqual([id, letThrough.get(id) ?? null]);
        }
      });
    }
    const all = [
      'switched on', 'switched off', 'switched by somebody else', 'let through by somebody else', 'asks for none', 'let through while it is off', 'the deposit is in', 'let through', 'asked for again', 'a higher deposit asks again',
      'no higher deposit does not', 'delivered while it is off', 'delivered without the deposit', 'delivered with the deposit', 'delivered where none is asked for', 'refused',
      'a deposit that went elsewhere', 'a deposit that a bill of the order used',
    ];
    expect(all.filter((what) => (met[what] ?? 0) < 5), JSON.stringify(met)).toEqual([]);
    // Rare: it needs a deposit that is taken back after the goods have left.
    expect(met['a return before the deposit']).toBeGreaterThan(0);
  });

  it('let no payment to a supplier on hold through without an approval of this hold, whatever the amounts in Settings are', () => {
    const met: Record<string, number> = {};
    const meet = (what: string) => (met[what] = (met[what] ?? 0) + 1);
    for (const approvals of [false, true]) {
      for (const seed of SEEDS) {
        /** How often a hold was set on each supplier, and with which of them each draft was approved: worked out here from the steps alone. */
        const holds = new Map<string, { number: number; reason: string }>();
        const given = new Map<string, number | null>();
        let set = 0;
        let isEmpty = true;
        let books = '[]';
        retell({ seed, money: { approvals, 'payment holds': true } }, ({ money }, step, answer) => {
          const title = `seed ${seed}: ${JSON.stringify(step)}`;
          const before = books;
          books = JSON.stringify(money.payments().map((id) => money.payment(id)));
          if (step.do === 'hold payments') {
            // Setting it changes no draft: the drafts say what they said.
            expect(books, title).toBe(before);
            if (!answer.ok) return void meet(step.by === 'accounts manager' ? 'without a reason' : 'by somebody else');
            const there = holds.get(step.supplier);
            meet(step.reason === null ? 'taken off' : there ? 'another reason' : 'set');
            if (step.reason === null) holds.delete(step.supplier);
            else holds.set(step.supplier, { number: there?.number ?? (set += 1), reason: step.reason });
            for (const { partner, open, onHold } of money.items('purchase')) {
              expect(onHold, title).toBe(open.startsWith('-') || open === '0' ? undefined : holds.get(partner)?.reason);
              if (onHold !== undefined) meet('owed and marked');
            }
          }
          if (step.do === 'set approval amounts' && answer.ok) isEmpty = step.payments === null;
          if (step.do !== 'approve payment' && step.do !== 'post payment') return;
          const { kind, partner, approval } = money.payment(step.payment);
          const hold = kind === 'paid' ? holds.get(partner) : undefined;
          if (step.do === 'approve payment') {
            if (!answer.ok) return;
            if (answer.needsNone) return void expect(hold, title).toBeUndefined();
            expect(answer.approved!.hold?.reason, title).toBe(hold?.reason);
            given.set(step.payment, hold?.number ?? null);
            return;
          }
          const mine = approval ? given.get(step.payment) : undefined;
          if (answer.ok) {
            if (hold) {
              expect(mine, title).toBe(hold.number);
              meet(`posted in spite of the hold, ${isEmpty ? 'with no amount in Settings' : 'with an amount in Settings'}`);
            } else if (holds.size > 0) {
              meet(`posted while another is on hold: ${kind}`);
            }
            if (!hold && typeof mine === 'number') meet('approved during a hold that is off');
          } else if (answer.says.includes('on hold')) {
            expect([answer.rule, answer.says.includes(hold!.reason), answer.says.includes(partner)], title).toEqual([95, true, true]);
            expect(mine, title).not.toBe(hold!.number);
            meet(approval === null ? 'refused without an approval' : mine === null ? 'approved before any hold' : 'approved during an earlier hold');
            expect(answer.says.includes('before this hold'), title).toBe(approval !== null);
          }
        });
      }
    }
    const all = [
      'set', 'another reason', 'taken off', 'without a reason', 'by somebody else', 'owed and marked', 'posted in spite of the hold, with no amount in Settings', 'posted in spite of the hold, with an amount in Settings',
      'approved during a hold that is off', 'refused without an approval', 'approved before any hold', 'approved during an earlier hold', ...['paid', 'received'].map((kind) => `posted while another is on hold: ${kind}`),
    ];
    expect(all.filter((what) => (met[what] ?? 0) < 5), JSON.stringify(met)).toEqual([]);
  });

  it('hold nothing that is refused with approvals either, when refusals are off', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      for (const money of [{ approvals: true }, { 'payment holds': true }, { approvals: true, 'payment holds': true }, { 'deposits first': true }]) {
        const { answers } = retell({ seed, kinds: { refusals: false }, money });
        expect(answers.filter((answer) => !answer.ok)).toEqual([]);
      }
    }
  });

  it('hold only the kinds that are switched on, and dates in the past only when asked for', () => {
    const off = Object.fromEntries(KINDS.map((kind) => [kind, false])) as Record<Kind, boolean>;
    const none = Object.fromEntries(MONEY_KINDS.map((kind) => [kind, false]));
    const doneBy = (money: StoryOptions['money']) =>
      new Set(SEEDS.slice(0, 10).flatMap((seed) => retell({ seed, kinds: { ...off, receipt: true, reversal: true }, money }).steps.map((step) => step.do)).filter((step) => MONEY_STEPS.has(step)));
    expect([...doneBy(none)]).toEqual([]);
    expect(doneBy({ ...none, "suppliers' bills": true })).toContain('post money bill');
    expect(doneBy({ ...none, "suppliers' bills": true })).not.toContain('save payment');
    expect(doneBy({ ...none, payments: true })).toContain('post payment');
    expect(doneBy({ ...none, exports: true })).toEqual(new Set(['make export', 'take back money export']));
    const { model } = retell({ seed: 3, kinds: { 'dates in the past': false, 'next day': false } });
    expect(new Set(model.money.bills().map((id) => model.money.showBill(id)).filter(({ status }) => status !== 'draft').map(({ date }) => date))).toEqual(new Set([TODAY]));
  });

  it('say the same in the balance, the ageing, the statement and the figures of a month', () => {
    const [from, middle, next] = ['2026-11-01', '2026-12-20', '2026-12-21'];
    for (const seed of SEEDS.slice(0, 20)) {
      const { money } = retell({ seed }).model;
      const through = '2026-12-26';
      for (const side of ['sales', 'purchase'] as const) {
        for (const day of [middle, through]) {
          for (const row of money.ageing(side, day)) {
            const { partner, currency, total } = row;
            const shown = money.statement(side, partner, { currency, from, to: day });
            expect([shown.end, shown.rows.at(-1)?.balance]).toEqual([total, total]);
            expect(money.balance(side, partner, { currency, through: day })).toBe(total);
            const { before } = money.statement(side, partner, { currency, from: next, to: through });
            if (day === middle) expect(before).toBe(total);
          }
        }
        const months = [money.monthOfMoney(from, middle), money.monthOfMoney(next, through), money.monthOfMoney(from, through)];
        const [first, second, both] = months.map((month) => month[side].billed);
        expect(Number(first) + Number(second), `seed ${seed}`).toBeCloseTo(Number(both), 5);
      }
    }
  });

  it('leave the accounting software with what is open here, and with no name that it does not have', () => {
    for (const seed of SEEDS) {
      const told = retell({ seed, today: seed % 2 === 0 ? EARLY : TODAY, kinds: { refusals: seed % 4 < 2 } });
      const { model } = told;
      const { money } = model;
      exportTheRest(told);
      const books = moneyBooksOf(model);
      expect(brokenExports(sheetsOf(model), books), `seed ${seed}`).toEqual([]);
      expect(inNoExport(books, money.matches(), sheetsOf(model), told.ends), `seed ${seed}`).toEqual([]);
      const items = new Map([...money.items('sales'), ...money.items('purchase')].map((item) => [item.id, item]));
      const documentOf = (item: string) => items.get(item)!.document;
      const isOpening = (id: string) => money.bills().includes(id) && money.showBill(id).kind === 'opening';
      const there = new Set<string>();
      const stands = new Map<string, number>();
      for (const { id, status } of money.exports()) {
        if (status !== 'made') continue;
        const { bills, lines, payments, matches } = money.exported(id);
        for (const one of [...bills, ...payments]) there.add(one.id);
        const named = [
          ...[...bills, ...payments].flatMap(({ reverses }) => reverses ?? []),
          ...lines.flatMap(({ credits }) => (credits === null || credits === 'settled outside' ? [] : credits.bill)),
          ...matches.flatMap((match) => match.items.filter((item) => !match.opening.some((one) => one.item === item)).map(documentOf)),
          ...payments.flatMap(({ settled }) => settled.filter(({ opening }) => opening === undefined).map(({ item }) => documentOf(item))),
        ];
        expect(named.filter((document) => !there.has(document)), `seed ${seed}`).toEqual([]);
        for (const { items: both, amount, reason } of matches) {
          // A write-off has the sign of its item already.
          for (const item of both) stands.set(item, (stands.get(item) ?? 0) - (reason === null ? Math.sign(Number(items.get(item)!.amount)) : 1) * Number(amount));
        }
      }
      for (const { id, document, amount, open } of items.values()) {
        // An opening item that was reversed is not known there as reversed.
        if (isOpening(document) && money.showBill(document).status !== 'posted') continue;
        const has = there.has(document) || isOpening(document) ? Number(amount) + (stands.get(id) ?? 0) : 0;
        expect(has, `seed ${seed}: ${id}`).toBeCloseTo(Number(open), 5);
      }
    }
  });

  it('leave the figures of a day as they were when something is reversed later', () => {
    let looked = 0;
    for (const seed of SEEDS.slice(0, 25)) {
      let today = TODAY;
      let yesterday = '';
      let figures = '';
      retell({ seed, kinds: { 'dates in the past': false } }, (model, step, answer) => {
        if (step.do === 'next day') [yesterday, today] = [today, step.day];
        if (yesterday === '') return;
        const now = JSON.stringify(model.money.monthOfMoney('2000-01-01', yesterday));
        if ('as' in step && step.do.startsWith('reverse') && 'date' in step && (step.date ?? today) > yesterday && answer.ok) {
          looked++;
          expect(now, `seed ${seed}: ${JSON.stringify(step)}`).toBe(figures);
        }
        figures = now;
      });
    }
    expect(looked).toBeGreaterThan(50);
  });

  it('can be told together with those of making', () => {
    for (const seed of SEEDS.slice(0, 8)) {
      const { model, answers } = retell({ seed, making: true, kinds: { refusals: false } });
      expect(answers.filter(({ ok }) => !ok)).toEqual([]);
      expect(brokenMoney(moneyBooksOf(model))).toEqual([]);
      expect(model.making.orders().length).toBeGreaterThan(0);
    }
  });
});

describe('the checks', () => {
  /** A story in which everything happened, with one thing changed. */
  let told: MoneyBooks | undefined;
  const books = () => (told ??= moneyBooksOf(retell({ seed: 1 }).model));
  const wrong = (change: (books: MoneyBooks) => void) => {
    const copy = structuredClone(books());
    change(copy);
    return brokenMoney(copy);
  };
  const posted = (kind: string) => (one: { kind: string; status: string }) => one.kind === kind && one.status === 'posted';

  it('find nothing in the model', () => expect(brokenMoney(books())).toEqual([]));
  it('find an open amount that its entries do not give', () =>
    expect(wrong(({ items }) => (items[0].open = '0.01'))).toContainEqual(expect.stringContaining('its entries say otherwise')));
  it('find an entry that is missing', () => expect(wrong(({ entries }) => entries.splice(entries.findIndex(({ kind }) => kind === 'matched'), 1))).not.toEqual([]));
  it('find an entry on another day', () =>
    expect(wrong(({ entries }) => (entries.find(({ kind }) => kind === 'matched')!.date = '2026-01-01'))).toContainEqual(expect.stringContaining('is open on 2026-01-01')));
  it('find a tax that does not add up', () =>
    expect(wrong(({ bills }) => (bills.find((bill) => posted('bill')(bill) && bill.taxes.length > 0)!.taxes[0].tax = '0.01'))).toContainEqual(expect.stringContaining('do not add up')));
  it('find a wrong billed quantity', () =>
    expect(wrong(({ billed }) => (billed.find((one) => one.billed !== '0')!.billed = '0.5'))).toContainEqual(expect.stringContaining('by the documents')));
  it('find a document that was exported twice', () => expect(wrong(({ exports, payments }) => exports.push([payments[0].id], [payments[0].id]))).not.toEqual([]));
  describe('find what is wrong in an export:', () => {
    // Told early in a month, a match and its Undo, or a document and its reversal, are now and then both exported.
    const told = retell({ seed: 21, today: EARLY });
    exportTheRest(told);
    const now = moneyBooksOf(told.model);
    type Sheet = ReturnType<typeof sheetsOf>[number];
    const spoilt = (spoil: (sheets: Sheet[]) => void) => {
      const sheets = structuredClone(sheetsOf(told.model));
      spoil(sheets);
      return sheets;
    };
    const having = <K extends 'bills' | 'lines' | 'taxes' | 'payments' | 'matches'>(sheets: Sheet[], what: K, which: (row: Sheet[K][number]) => boolean = () => true) => {
      const sheet = sheets.find((one) => (one[what] as Sheet[K][number][]).some(which))!;
      return { sheet, row: (sheet[what] as Sheet[K][number][]).find(which)! };
    };
    it('nothing in the model', () => {
      expect(brokenExports(sheetsOf(told.model), now)).toEqual([]);
      expect(inNoExport(now, told.model.money.matches(), sheetsOf(told.model), told.ends)).toEqual([]);
    });

    const balanced = { stock: '1', scrap: '-1' };
    // The story ends in December of 2026. A journal of 2027 comes after all of its own, and the days in between are before that.
    const [between, later, last] = ['2027-01-10', '2027-01-20', '2027-01-31'];
    const first = [{ through: later, lines: balanced }, { through: last, lines: balanced }];
    const second = { through: between, date: later, lines: { stock: '-1', scrap: '1' } };
    const again = (journals: Sheet['journals']) => (sheets: Sheet[]) => void sheets.push({ ...structuredClone(sheets[0]), customers: [], suppliers: [], bills: [], lines: [], taxes: [], payments: [], matches: [], journals });
    const closedBetween = (journals: Sheet['journals']) => (sheets: Sheet[]) => [first, journals].forEach((one) => again(one)(sheets));
    it('nothing in a closing through a day in between', () => {
      expect(brokenExports(spoilt(closedBetween([{ through: between, lines: balanced }, second, { through: later, lines: balanced }])), now)).toEqual([]);
    });
    const mistakes: [string, RegExp, (sheets: Sheet[]) => void][] = [
      ['a document twice', /^\S+ is exported twice/, (sheets) => sheets[0].payments.push(having(sheets, 'payments').row)],
      ['a match twice', /match \d+ is exported twice/, (sheets) => having(sheets, 'matches').sheet.matches.push(having(sheets, 'matches').row)],
      ['a total', /are not 0\.01$/, (sheets) => (having(sheets, 'bills').row.total = '0.01')],
      ['a line', /its lines are not/, (sheets) => (having(sheets, 'lines').row.amount = '0.01')],
      ['a tax', /its taxes are not/, (sheets) => (having(sheets, 'taxes').row.tax = '0.01')],
      ['a reversal of what is not known', /names nothing, which is in no export/, (sheets) => (having(sheets, 'bills', ({ reverses }) => reverses !== null).row.reverses = 'nothing')],
      ['an item that is not opening', /match \d+ names .* in no export/, (sheets) => {
        const { row } = having(sheets, 'matches', ({ opening }) => opening.length === 0);
        row.opening = [{ item: row.items[0], reference: 'old' }];
      }],
      ['what a payment settled', /what it settled is not/, (sheets) => having(sheets, 'payments', ({ settled }) => settled.length > 0).row.settled.pop()],
      ['a payment that settled another item', /what it settled is not/, (sheets) => {
        const { row } = having(sheets, 'payments', ({ settled }) => settled.length > 0);
        row.settled[0].item = now.items.find(({ id, document }) => id !== row.settled[0].item && document !== row.id && now.exports.flat().includes(document))!.id;
      }],
      ['a settled item that is not opening', /^\S+ names .* in no export/, (sheets) => (having(sheets, 'payments', ({ settled }) => settled.some(({ opening }) => opening === undefined)).row.settled.find(({ opening }) => opening === undefined)!.opening = 'old')],
      ["a payment's reversal of what is not known", /names nothing, which is in no export/, (sheets) => (having(sheets, 'payments', ({ reverses }) => reverses !== null).row.reverses = 'nothing')],
      ['a credit of what is not known', /names nothing, which is in no export/, (sheets) => (having(sheets, 'lines', ({ credits }) => credits !== null && credits !== 'settled outside').row.credits = { bill: 'nothing', line: 1 })],
      ['an Undo without its match', /the Undo of match \d+ is exported without/, (sheets) => {
        const { row } = having(sheets, 'matches', ({ isUndo }) => isUndo);
        for (const sheet of sheets) sheet.matches = sheet.matches.filter(({ match, isUndo }) => isUndo || match !== row.match);
      }],
      ['a match and its Undo of one month', /and its Undo are of one month/, (sheets) => {
        const { sheet, row } = having(sheets, 'matches', ({ isUndo }) => !isUndo);
        sheet.matches.push({ ...row, isUndo: true });
      }],
      ['a journal out of balance', /out of balance by 1$/, (sheets) => sheets[0].journals.push({ through: '2026-12-01', lines: { stock: '1' } })],
      ['a second entry that is missing', /^there are journals of 2027-01-10, and not of 2027-01-10, 2027-01-10 on 2027-01-20$/, closedBetween([{ through: between, lines: balanced }])],
      ['a second entry before its first', /^there are journals of/, closedBetween([second, { through: between, lines: balanced }])],
      ['a second entry without a first', /^there are journals of/, closedBetween([second])],
      ['two second entries', /^there are journals of/, closedBetween([{ through: between, lines: balanced }, second, second])],
      ['a second entry on a later day than the next', /^there are journals of/, closedBetween([{ through: between, lines: balanced }, { ...second, date: last }])],
      ['a second entry for a day that had a journal', /^there are journals of/, closedBetween([{ through: later, lines: balanced }, { ...second, through: later, date: last }])],
      ['a second entry that is not the opposite', /the second entry of 2027-01-10 is not the opposite/, closedBetween([{ through: between, lines: balanced }, { ...second, lines: balanced }])],
      ['a write-off with the other sign', /has the wrong sign/, (sheets) => {
        const { row } = having(sheets, 'matches', ({ reason }) => reason !== null);
        row.amount = row.amount.startsWith('-') ? row.amount.slice(1) : `-${row.amount}`;
      }],
      ['the amount that a payment settled', /what it settled is not/, (sheets) => (having(sheets, 'payments', ({ settled }) => settled.length > 0).row.settled[0].amount = '0.01')],
      ['journals out of order', /are not in order/, (sheets) => sheets[0].journals.push({ through: '2026-12-02', lines: balanced }, { through: '2026-12-01', lines: balanced })],
    ];
    it.each(mistakes)('%s', (_, says, spoil) => expect(brokenExports(spoilt(spoil), now)).toContainEqual(expect.stringMatching(says)));

    const without = (what: 'payments' | 'bills' | 'matches', which: (row: any) => boolean) => {
      let gone: any;
      const sheets = spoilt((all) => {
        const { sheet, row } = having(all, what, which);
        gone = row;
        (sheet as any)[what] = (sheet[what] as unknown[]).filter((one) => one !== row);
      });
      return { gone, found: inNoExport(now, told.model.money.matches(), sheets, told.ends) };
    };
    it('a document that is missing', () => {
      const { gone, found } = without('payments', ({ id, reverses }) => reverses === null && now.payments.some((one) => one.id === id && one.status === 'posted'));
      expect(found).toEqual([gone.id]);
    });
    it('a reversal of the same month whose document is there', () => {
      // Exported before it was reversed, so the reversal has to follow.
      const { gone, found } = without('bills', ({ id, reverses }) => reverses !== null && now.bills.some((one) => one.id === reverses && one.date.slice(0, 7) === now.bills.find((other) => other.id === id)!.date.slice(0, 7)));
      expect(found).toContain(gone.id);
    });
    it('a document and its reversal of another month, but not one of the same month', () => {
      const paid = (id: string, date: string, reverses: string | null = null) => ({ id, kind: 'received' as const, status: reverses ? 'reversal' as const : 'reversed' as const, date, amount: '1', reverses });
      const reversedOn = (date: string) => inNoExport({ items: [], bills: [], payments: [paid('M', '2026-12-30'), paid('R', date, 'M')] }, [], [], '2027-01-31');
      expect([reversedOn('2026-12-31'), reversedOn('2027-01-01')]).toEqual([[], ['M', 'R']]);
    });
    it('a match, and an Undo, that is missing', () => {
      for (const isUndo of [false, true]) {
        const { gone, found } = without('matches', (row) => row.isUndo === isUndo && told.model.money.matches().some((one) => one.number === row.match && (one.undone !== null) === isUndo));
        expect(found).toEqual([`${isUndo ? 'the Undo of match' : 'match'} ${gone.match}`]);
      }
    });
  });
  it('find what was written into a closed day', () => {
    const later = structuredClone(books());
    later.entries.push({ ...later.entries[0], amount: '1' });
    expect(writtenIntoClosed(books(), later, '2026-12-31')).toHaveLength(1);
    expect(writtenIntoClosed(books(), later, '2020-01-01')).toEqual([]);
  });
});
