import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIDES } from '../../src/objects/money';
import { day, type Role } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';
import { createModel, type Model } from '../oracle/model';
import { brokenMoney, moneyBooksOf } from '../oracle/money-holds';
import type { MoneyStep } from '../oracle/money-story';
import { play, settle, story, world, type AnyStep } from '../oracle/story';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';
import app from './objectstack.config';

/** How many stories, and from which seed: `STORIES=40 FROM_SEED=100 LENGTH=700 pnpm vitest run test/money/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 2) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
/** Few of the steps are payments. The others are told to the second calculation only, until the app has what comes of them. */
const LENGTH = Number(process.env.LENGTH ?? 350);

type Side = keyof typeof SIDES;
const BOTH = ['sales', 'purchase'] as const;
const ROLES: Record<string, Role> = { 'accounts manager': 'accountsManager' };
const underscored = (words: string) => words.replaceAll(' ', '_');

/**
 * Random stories of bills, credits, deposits, payments, matches, write-offs, their undoing and reversals, on both sides and in three currencies, told to the app and to the second calculation
 * (test/oracle/README.md, *Checking bills and payments*). Everything of payments is pressed in the app. Orders and bills belong to other cards: the app gets each as the second calculation has it,
 * bills by the probes of probes.ts, which write open items by the text that all cards share.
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
    const bills = new Map<string, { id: string; side: Side }>();
    const payments = new Map<string, { id: string; side: Side }>();
    /** By the number of the second calculation, the entries of a match or a write-off here. */
    const matches = new Map<number, { side: Side; ids: string[] }>();
    const { call, rows, press, pressTicked, write, idOf, codeOf } = office;
    const nameOf = (known: Map<string, { id: string }>) => new Map([...known].map(([name, { id }]) => [id, name]));

    /** The open items here by their names in the story: `Y0012`, or `Y0012/P0007` for a deposit. */
    const itemsHere = async (side: Side) => {
      const [documents, names] = [new Map([...nameOf(bills), ...nameOf(payments)]), nameOf(orders)];
      return new Map((await rows(`erp_${SIDES[side].item}`)).map((item) => [documents.get(item.source_record) + (item.order ? `/${names.get(item.order)}` : ''), item]));
    };
    const itemIds = async (side: Side, items: string[]) => {
      const here = await itemsHere(side);
      return items.map((item) => here.get(item)!.id as string);
    };
    const sideOfItem = (item: string) => model.money.item(item).side;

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
      const by = ROLES[step.by] ?? (step.by as Role);
      switch (step.do) {
        case 'post money bill': {
          const { side, kind, partner, currency, date, due, useDeposits, lines } = model.money.showBill(step.bill);
          const item = model.money.items(side).find(({ document }) => document === step.bill);
          if (!item) return; // of a total of zero, or settled outside
          const { bill } = SIDES[side];
          const opening = kind === 'opening';
          // One line for each order and one for the rest, with their tax: the lines, and how their amounts are worked out, are for the tests of bills.
          const parts = new Map<string | null, number>();
          for (const { amount, tax, goods } of opening ? [] : lines) {
            const order = goods && 'order' in goods ? (goods.order as string) : null;
            parts.set(order, Math.round(((parts.get(order) ?? 0) + Number(amount) + Number(tax)) * 1000) / 1000);
          }
          // A bill to a customer takes the price from the order.
          for (const [order, price] of parts) if (order && side === 'sales') await write('erp_sales_order_line', { id: orders.get(order)!.line, price });
          const { id } = await office[side === 'sales' ? 'draftSalesBill' : 'draftPurchaseBill']({
            with: partner, currency, bill_date: date, kind, due_date: due, use_deposits: useDeposits, ...(opening ? { opening_amount: Number(item.amount) } : {}),
            lines: [...parts].map(([order, amount]) => ({ quantity: amount < 0 ? -1 : 1, price: Math.abs(amount), ...(order ? { order_line: orders.get(order)!.line } : {}) })),
          } as Parameters<AccountsOffice['draftSalesBill']>[0]);
          await write(bill, { id, bill_number: step.bill });
          bills.set(step.bill, { id, side });
          const answer = await press(bill, side === 'sales' ? 'probe_post_bill' : 'probe_post_purchase_bill', id, 'accountsManager');
          // A credit is matched with the bills it names as it is posted, which the probe does not know.
          if (kind === 'credit') for (const { items } of model.money.matches().filter((match) => !matches.has(match.number) && match.items.includes(step.bill)))
            expect(await pressTicked(`erp_${SIDES[side].item}`, `erp_match_${SIDES[side].item}s`, await itemIds(side, items), 'accounts')).toMatchObject({ ok: true });
          return answer;
        }
        case 'reverse money bill': {
          const known = bills.get(step.bill);
          if (!known) return;
          const { bill } = SIDES[known.side];
          const answer = await press(bill, known.side === 'sales' ? 'probe_reverse_bill' : 'probe_reverse_purchase_bill', known.id, 'accountsManager', { bill_date: step.date });
          if (answer.ok) bills.set(step.as, { id: (await rows(bill, { reverses: known.id }))[0].id, side: known.side });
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
          const { id: name, kind, partner, date, account, currency, amount, inAccount, lines = [] } = step.payment;
          const side: Side = ['received', 'paid back'].includes(kind) ? 'sales' : 'purchase';
          const { payment, party, item } = SIDES[side];
          const [known, there] = [payments.get(name), await itemsHere(side)];
          const operations = [
            { object: payment, action: 'delete', id: known?.id },
            { object: payment, action: 'create', data: {
              kind: underscored(kind), [party]: idOf(partner), payment_date: date, money_account: idOf(account), ...(currency ? { currency } : {}), amount: Number(amount),
              ...(inAccount ? { account_amount: Number(inAccount) } : {}),
            } },
          ];
          if (known && !(await call(by, 'DELETE', `/data/${payment}/${known.id}`)).ok) return { ok: false, status: 409 } as Answer;
          const saved = await call(by, 'POST', `/data/${payment}`, operations[1].data);
          if (!saved.ok) return saved;
          const id = (saved.data.record ?? saved.data).id as string;
          payments.set(name, { id, side });
          await write(payment, { id, payment_number: name });
          for (const { item: open, order, amount: paid, writeOff, reason } of lines) {
            const line = await call(by, 'POST', `/data/${payment}_line`, {
              [payment.slice(4)]: id, amount: Number(paid), ...(open ? { [item]: there.get(open)!.id } : {}), ...(order ? { order: orders.get(order)!.id } : {}),
              ...(writeOff ? { written_off: Number(writeOff), write_off_reason: underscored(reason!) } : {}),
            });
            expect(line, line.message).toMatchObject({ ok: true });
          }
          return saved;
        }
        case 'delete payment': {
          const { id, side } = payments.get(step.payment)!;
          return call(by, 'DELETE', `/data/${SIDES[side].payment}/${id}`);
        }
        case 'post payment': {
          const { id, side } = payments.get(step.payment)!;
          return press(SIDES[side].payment, `erp_post_${SIDES[side].payment.slice(4)}`, id, by);
        }
        case 'reverse payment': {
          const { id, side } = payments.get(step.payment)!;
          const { payment } = SIDES[side];
          const answer = await press(payment, `erp_reverse_${payment.slice(4)}`, id, by, { payment_date: step.date });
          if (answer.ok) payments.set(step.as, { id: (await rows(payment, { reverses: id }))[0].id, side });
          return answer;
        }
        case 'match': {
          const side = sideOfItem(step.items[0]);
          return pressTicked(`erp_${SIDES[side].item}`, `erp_match_${SIDES[side].item}s`, await itemIds(side, step.items), by);
        }
        case 'write off': {
          const side = sideOfItem(step.items[0].item);
          const ids = await itemIds(side, step.items.map(({ item }) => item));
          return pressTicked(`erp_${SIDES[side].item}`, `erp_write_off_${SIDES[side].item}s`, ids, by, { reason: underscored(step.reason) });
        }
        case 'undo': {
          const { side, ids } = matches.get(step.match)!;
          return press(SIDES[side].entry, `erp_undo_${SIDES[side].item}_entry`, ids[step.match % ids.length], by);
        }
        default:
          throw new Error(`No such step here: ${step.do}`);
      }
    };

    /** Both have the same open items, and the same entries on each. Finds the entries of every new match. */
    const same = async () => {
      const [items, entries] = [new Map<string, unknown>(), [] as { key: string; id: string; side: Side; undoes: string | null }[]];
      for (const side of BOTH) {
        const { item, entry, party } = SIDES[side];
        const here = await itemsHere(side);
        const names = new Map([...here].map(([name, { id }]) => [id as string, name]));
        for (const [name, row] of here)
          items.set(name, { side, partner: codeOf(row[party]), currency: row.currency, date: String(row.item_date).slice(0, 10), due: row.due_date ? String(row.due_date).slice(0, 10) : null, amount: Number(row.amount), open: Number(row.open_amount) });
        const all = await rows(entry);
        const partnerOf = (row: Record<string, any>) => all.find((other) => row.match_number && other.match_number === row.match_number && other[item] !== row[item])?.[item];
        const keyOf = (row: Record<string, any>) => [names.get(row[item]), row.kind, Number(row.amount), String(row.entry_date).slice(0, 10), row.reason, names.get(partnerOf(row)!)].join(' ');
        const byId = new Map(all.map((row) => [row.id, row]));
        for (const row of all) entries.push({ key: keyOf(row) + (row.reverses ? ` undoes ${keyOf(byId.get(row.reverses)!)}` : ''), id: row.id, side, undoes: row.reverses });
      }
      const inModel = BOTH.flatMap((side) => model.money.items(side));
      expect(Object.fromEntries(items)).toEqual(Object.fromEntries(inModel.map(({ id, side, partner, currency, date, due, amount, open }) =>
        [id, { side, partner, currency, date, due, amount: Number(amount), open: Number(open) }])));

      const [there, partners] = [model.money.entries(), new Map(model.money.matches().map(({ number, items: both }) => [number, both]))];
      const keyThere = ({ item, kind, amount, date, reason, match }: (typeof there)[number]) =>
        [item, underscored(kind), Number(amount), date, reason && underscored(reason), match === null ? undefined : partners.get(match)!.find((other) => other !== item)].join(' ');
      const keysThere = there.map((entry) => keyThere(entry) + (entry.reverses === null ? '' : ` undoes ${keyThere(there.find(({ row }) => row === entry.reverses)!)}`));
      expect(entries.map(({ key }) => key).sort()).toEqual([...keysThere].sort());

      const taken = new Set([...matches.values()].flatMap(({ ids }) => ids));
      for (const [i, { match, reverses }] of there.entries()) {
        if (match === null || reverses !== null || (matches.get(match)?.ids.length ?? 0) === partners.get(match)!.length) continue;
        const found = entries.find(({ key, id }) => key === keysThere[i] && !taken.has(id))!;
        taken.add(found.id);
        matches.set(match, { side: found.side, ids: [...(matches.get(match)?.ids ?? []), found.id] });
      }
    };
    return { act, same, saveOrders };
  };

  /** What the app does by itself here. Of the others it gets what came of them. */
  const PRESSED = new Set(['save payment', 'delete payment', 'post payment', 'reverse payment', 'match', 'write off', 'undo']);
  const FOLLOWED = new Set(['post money bill', 'reverse money bill', 'change due']);

  it.each(SEEDS)('seed %i', async (seed) => {
    const moments: number[] = [];
    const model = createModel({ billing: true, now: () => moments.at(-1) ?? Date.now() });
    settle(model, places);
    const { act, same, saveOrders } = tell(model);
    const steps: AnyStep[] = story({
      seed, today, length: LENGTH, trade: { reservations: false, returns: false }, money: { 'credit limits': false, 'closed accounts': false, exports: false },
      kinds: { count: false, 'fill batches': false, transfer: false, issue: false, closing: false, 'master data': false },
    });
    const done: Record<string, number> = {};
    for (const [i, step] of steps.entries()) {
      const pressed = PRESSED.has(step.do);
      if (step.do === 'next day') vi.setSystemTime(Date.parse(step.day));
      // The button writes off all that is open.
      if (step.do === 'write off') for (const one of step.items) delete one.amount;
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
        await same().catch((error) => { throw new Error(`After ${title}`, { cause: error }); });
        expect(brokenMoney(moneyBooksOf(model)), title).toEqual([]);
        done[step.do] = (done[step.do] ?? 0) + 1;
      }
      vi.setSystemTime(Date.now() + 1000);
    }
    // Otherwise the story tells nothing about payments.
    expect(done['post payment'], JSON.stringify(done)).toBeGreaterThan(5);
    expect(Object.keys(done).length, JSON.stringify(done)).toBeGreaterThan(5);
  }, 300_000);
});
