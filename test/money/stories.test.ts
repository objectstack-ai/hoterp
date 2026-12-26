import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIDES } from '../../src/objects/money';
import { day } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';
import { createModel, type Model } from '../oracle/model';
import { brokenMoney, moneyBooksOf } from '../oracle/money-holds';
import type { MoneyStep } from '../oracle/money-story';
import { play, settle, story, world, type AnyStep } from '../oracle/story';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';
import app from './objectstack.config';
import { compareWhoOwes } from './credit/compare';
import { paying, type Side } from './payment-steps';

/** How many stories, and from which seed: `STORIES=40 FROM_SEED=100 LENGTH=700 pnpm vitest run test/money/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 2) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
/** Few of the steps are payments. The others are told to the second calculation only, until the app has what comes of them. */
const LENGTH = Number(process.env.LENGTH ?? 350);

const BOTH = ['sales', 'purchase'] as const;

/**
 * Random stories of bills, credits, deposits, payments, matches, write-offs, their undoing and reversals, on both sides and in three currencies, told to the app and to the second calculation
 * (test/oracle/README.md, *Checking bills and payments*). Everything of payments is pressed in the app, and so are Post and Reverse of a credit to a customer, which matches it with its bills. Orders and
 * bills belong to other cards: the app gets each as the second calculation has it, bills by the probes of probes.ts, which write open items by the functions that all cards share.
 */
describe('Stories of bills and payments come out as the second calculation has them', () => {
  const today = day();
  const places = world(today, true, false, true);
  let office: AccountsOffice;
  beforeAll(async () => {
    office = await openAccountsOffice(app);
  });
  afterAll(() => office?.close());
  afterEach(() => vi.useRealTimers());
  beforeEach(async () => {
    await office.empty();
    for (const [object, partners] of [['erp_customer', places.market!.customers], ['erp_supplier', places.market!.suppliers]] as const)
      for (const { code, currency } of partners) office.know(code, (await office.stack.seed(object, [{ code, name: code, currency: currency ?? 'USD' }]))[0].id as string);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(today) + 12 * 3_600_000 });
    for (const { currency, from, buys } of places.rates!.exchange) await office.exchange(currency, Number(buys), from);
    for (const { code, kind, currency } of places.office!.accounts) office.know(code, (await office.create('accountsManager', 'erp_money_account', { name: code, kind, currency })).id);
  });

  const tell = (model: Model) => {
    /** What the app has of the story: by its name there, the id here. */
    const orders = new Map<string, { id: string; line: string; status: string }>();
    const bills = new Map<string, { id: string; side: Side; kind: string }>();
    /** The line here that has what a line of a bill in the story asks. */
    const billLines = new Map<string, string>();
    const payments = new Map<string, { id: string; side: Side }>();
    const { rows, press, write, idOf } = office;
    const { act: pay, same } = paying(office, () => bills, () => orders, payments);

    const saveOrders = async () => {
      for (const name of model.orders()) {
        const { kind, partner, currency, status, revision } = model.order(name);
        const known = orders.get(name);
        if (known?.status === status) continue;
        const { order, party } = SIDES[kind];
        const values = { status, ...(revision ? { first_confirmed_at: new Date(0).toISOString() } : {}) };
        if (known) await write(order, { id: known.id, ...values });
        else {
          const [{ id }] = await office.stack.seed(order, [{ [party]: idOf(partner), currency, ...values }]);
          const [line] = await office.stack.seed(`${order}_line`, [{ [order.slice(4)]: id, line_number: 1, item: idOf('DESK'), warehouse: idOf('MAIN'), quantity: 1, unit: 'H87', base_unit: 'H87' }]);
          orders.set(name, { id: id as string, line: line.id as string, status });
        }
        orders.get(name)!.status = status;
      }
    };
    const act = async (step: MoneyStep): Promise<Answer | undefined> => {
      switch (step.do) {
        case 'post money bill': {
          const { side, kind, partner, currency, date, due, useDeposits, lines } = model.money.showBill(step.bill);
          const item = model.money.items(side).find(({ document }) => document === step.bill);
          if (!item) return; // of a total of zero, or settled outside
          const { bill } = SIDES[side];
          const opening = kind === 'opening';
          if (kind === 'credit' && side === 'sales') {
            // What it gives back of each line, with the tax, as *price only*: goods and tax are for the stories of credits.
            const { id } = await office.draftSalesBill({
              with: partner, currency, bill_date: date, kind,
              lines: lines.map(({ credits, amount, tax }) => ({ quantity: 1, price: Math.round((Number(amount) + Number(tax)) * 1000) / 1000, price_only: true, ...(credits ? { credited_line: billLines.get(`${credits.bill}/${credits.line}`)! } : {}) })),
            });
            await write(bill, { id, bill_number: step.bill });
            bills.set(step.bill, { id, side, kind });
            return press(bill, 'erp_post_sales_bill', id, 'accountsManager');
          }
          // One line for each order and one for the rest, with their tax: the lines, and how their amounts are worked out, are for the tests of bills.
          const parts = new Map<string | null, number>();
          for (const { amount, tax, goods } of opening ? [] : lines) {
            const order = goods && 'order' in goods ? (goods.order as string) : null;
            parts.set(order, Math.round(((parts.get(order) ?? 0) + Number(amount) + Number(tax)) * 1000) / 1000);
          }
          // A bill to a customer takes the price from the order.
          for (const [order, price] of parts) if (order && side === 'sales') await write('erp_sales_order_line', { id: orders.get(order)!.line, price });
          const { id, lines: made } = await office[side === 'sales' ? 'draftSalesBill' : 'draftPurchaseBill']({
            with: partner, currency, bill_date: date, kind, due_date: due, use_deposits: useDeposits, ...(opening ? { opening_amount: Number(item.amount) } : {}),
            lines: [...parts].map(([order, amount]) => ({ quantity: amount < 0 ? -1 : 1, price: Math.abs(amount), ...(order ? { order_line: orders.get(order)!.line } : {}) })),
          } as Parameters<AccountsOffice['draftSalesBill']>[0]);
          // The lines of a supplier's credit work out nothing until card 6 of stage 3 has landed.
          if (kind === 'credit') for (const [i, amount] of [...parts.values()].entries()) await write(`${bill}_line`, { id: made[i], amount, rate_date: date });
          await write(bill, { id, bill_number: step.bill, ...(kind === 'credit' ? { total: Math.round([...parts.values()].reduce((sum, amount) => sum + amount, 0) * 1000) / 1000 } : {}) });
          bills.set(step.bill, { id, side, kind });
          for (const { line, goods } of lines) billLines.set(`${step.bill}/${line}`, made[[...parts.keys()].indexOf(goods && 'order' in goods ? (goods.order as string) : null)]);
          // A supplier's credit is matched with the bills it names, for the amounts of its lines (rule 58). The probe is told with how much.
          const against: Record<string, number> = {};
          if (kind === 'credit') for (const { items, amount } of model.money.matches().filter((match) => match.items.includes(step.bill))) {
            const [{ id: other }] = await rows(`erp_${SIDES[side].item}`, { source_record: bills.get(items.find((one) => one !== step.bill)!)!.id });
            against[other] = Math.abs(Number(amount));
          }
          return press(bill, side === 'sales' ? 'probe_post_bill' : 'probe_post_purchase_bill', id, 'accountsManager', { against: JSON.stringify(against) });
        }
        case 'reverse money bill': {
          const known = bills.get(step.bill);
          if (!known) return;
          const { bill } = SIDES[known.side];
          const answer = await press(bill, known.kind === 'credit' && known.side === 'sales' ? 'erp_reverse_sales_bill' : known.side === 'sales' ? 'probe_reverse_bill' : 'probe_reverse_purchase_bill', known.id, 'accountsManager', { bill_date: step.date });
          if (answer.ok) bills.set(step.as, { id: (await rows(bill, { reverses: known.id }))[0].id, side: known.side, kind: known.kind });
          return answer;
        }
        case 'change due': {
          const known = bills.get(step.bill);
          if (!known) return;
          const [{ id }] = await rows(`erp_${SIDES[known.side].item}`, { source_record: known.id });
          await write(`erp_${SIDES[known.side].item}`, { id, due_date: step.due });
          return;
        }
        case 'save payment': {
          const answer = await pay(step);
          // Items of the same day are matched in the order of their numbers.
          const saved = payments.get(step.payment.id);
          if (answer!.ok) await write(SIDES[saved!.side].payment, { id: saved!.id, payment_number: step.payment.id });
          return answer;
        }
        default:
          return pay(step);
      }
    };

    /** Ageing and statements (card 7). Answers how many lines the statements had. */
    const whoOwes = (today: string) => {
      const names = new Map([...bills, ...payments].map(([name, { id }]) => [id, name]));
      return compareWhoOwes(office, model, BOTH, today, (id) => names.get(id));
    };
    return { act, same, saveOrders, whoOwes };
  };

  /** What the app does by itself here. Of the others it gets what came of them. */
  const PRESSED = new Set(['save payment', 'delete payment', 'post payment', 'reverse payment', 'match', 'write off', 'undo']);
  const FOLLOWED = new Set(['post money bill', 'reverse money bill', 'change due']);

  it.each(SEEDS)('seed %i', async (seed) => {
    const moments: number[] = [];
    const model = createModel({ billing: true, now: () => moments.at(-1) ?? Date.now() });
    settle(model, places);
    const { act, same, saveOrders, whoOwes } = tell(model);
    const steps: AnyStep[] = story({
      seed, today, length: LENGTH, trade: { reservations: false, returns: false }, money: { 'credit limits': false, 'closed accounts': false, exports: false },
      kinds: { count: false, 'fill batches': false, transfer: false, issue: false, closing: false, 'master data': false },
    });
    const done: Record<string, number> = {};
    let [changes, stated] = [0, 0];
    for (const [i, step] of steps.entries()) {
      const pressed = PRESSED.has(step.do);
      if (step.do === 'next day') vi.setSystemTime(Date.parse(step.day));
      // An amount is typed for one item only (rule 64).
      if (step.do === 'write off' && step.items.length > 1) for (const one of step.items) delete one.amount;
      // Since then some matches of the story were not made, and those after them have other numbers.
      if (step.do === 'undo' && !model.money.matches().some(({ number }) => number === step.match)) {
        moments.push(Date.now());
        vi.setSystemTime(Date.now() + 1000);
        continue;
      }
      const answer = pressed ? await act(step as MoneyStep) : undefined;
      moments.push(Date.now());
      const expected = play(model, step, moments, places);
      const title = `step ${i}, ${JSON.stringify(step)}: ${answer?.code} ${answer?.message ?? ''} The second calculation says ${JSON.stringify(expected)}`;
      if (pressed) expect(answer!.ok, title).toBe(expected.ok);
      if (FOLLOWED.has(step.do) && expected.ok) expect((await act(step as MoneyStep)) ?? { ok: true }, title).toMatchObject({ ok: true });
      if (/order|confirm|reopen|cancel|close/.test(step.do) && expected.ok) await saveOrders();
      if (expected.ok && (pressed || FOLLOWED.has(step.do))) {
        await same(model, BOTH).catch((error) => { throw new Error(`After ${title}`, { cause: error }); });
        expect(brokenMoney(moneyBooksOf(model)), title).toEqual([]);
        done[step.do] = (done[step.do] ?? 0) + 1;
        if (++changes % 15 === 0) stated += await whoOwes(new Date().toISOString().slice(0, 10)).catch((error) => { throw new Error(`After ${title}`, { cause: error }); });
      }
      vi.setSystemTime(Date.now() + 1000);
    }
    // Otherwise the story tells nothing about payments.
    expect(done['post payment'], JSON.stringify(done)).toBeGreaterThan(5);
    expect(Object.keys(done).length, JSON.stringify(done)).toBeGreaterThan(5);
    expect(stated).toBeGreaterThan(20);
  }, 300_000);
});
