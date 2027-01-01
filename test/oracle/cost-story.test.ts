import { describe, expect, it } from 'vitest';
import { brokenCosts, brokenMonth, changedWhenClosed, costBooksOf, outOfBalance, summed, type CostBooks } from './cost-holds';
import { COST_KINDS } from './cost-story';
import { formatDecimal, parseDecimal } from './decimal';
import { brokenExports, inNoExport, sheetsOf } from './export-holds';
import { brokenInMaking, makingBooksOf } from './making-holds';
import { createModel, type Answer, type Model } from './model';
import { addDays } from './money-data';
import { brokenMoney, moneyBooksOf } from './money-holds';
import { divide } from './sharing';
import { play, settle, story, world, type AnyStep, type StoryOptions } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

/** Plays a story with costs from the beginning, the way a posting card's test does. */
function retell(options: Omit<StoryOptions, 'today'>, look: (model: Model, step: AnyStep, answer: Answer, at: number) => void = () => {}) {
  const steps = story({ today: TODAY, trade: true, money: true, costs: true, length: 250, ...options });
  const moments: number[] = [];
  const places = world(TODAY, true, Boolean(options.making), true);
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment, costs: true });
  settle(model, places);
  const answers = steps.map((step, at) => {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    const answer = play(model, step, moments, places);
    look(model, step, answer, at);
    return answer;
  });
  return { steps, answers, model };
}
const sum = (amounts: string[]) => formatDecimal(amounts.reduce((all, one) => all + parseDecimal(one)!, 0n));
const minus = (amount: string) => sum([amount.startsWith('-') ? amount.slice(1) : `-${amount}`]);
/** What bills and credits of suppliers book to *cost of goods*, each at its own exchange rate and with the tax that is a cost. */
const boughtBy = (model: Model, through: string) => sum(model.money.bills().map((id) => model.money.showBill(id)).flatMap(({ side, kind, status, date, exchange, lines }) => {
  if (side !== 'purchase' || (kind !== 'bill' && kind !== 'credit') || status === 'draft' || date > through) return [];
  const [digits, scale] = exchange!.split('/').map(BigInt);
  return lines.flatMap(({ item, category, company, tax, taxRate }) => {
    if (category !== null || model.item(item!).kind === 'service') return [];
    const cost = sum([company!, taxRate === 'DUTY' ? formatDecimal(divide(parseDecimal(tax!)! * scale, digits, 1000n)) : '0']);
    return [kind === 'credit' ? minus(cost) : cost];
  });
}));
/** What came from nobody in particular: its bill is booked in the accounting software directly. */
const notNamed = (model: Model, through: string) => {
  const movements = model.movements().map((id) => model.movement(id)).filter(({ reason, partner }) => reason === 'purchase' && partner === undefined);
  const reversed = new Set(model.ledger().filter(({ reverses, date }) => reverses !== null && date <= through).map(({ reverses }) => reverses));
  const rows = model.ledger().filter(({ row, document, reverses }) => reverses === null && !reversed.has(row) && movements.some(({ id }) => id === document)).map(({ row }) => row);
  return sum(model.costs.valueRows().filter(({ row, kind, date }) => kind !== 'added' && date <= through && rows.includes(row)).map(({ amount }) => amount));
};
const isOfCosts = ({ do: what }: AnyStep) => ['cost entry', 'reverse cost entry', 'close accounts', 'export', 'take back export'].includes(what);
const state = (model: Model) => JSON.stringify([model.costs.valueRows(), model.costs.entries(), model.costs.closings(), model.accountsClosedThrough()]);

describe('random stories with costs', () => {
  it('are the same for the same seed, with bills or without', () => {
    for (const money of [true, false]) {
      const told = () => story({ seed: 7, today: TODAY, trade: true, costs: true, money });
      expect(told()).toEqual(told());
    }
  });

  it.each(SEEDS)('seed %i leaves what the design promises', (seed) => {
    let before: CostBooks | undefined;
    let last = '';
    const { model } = retell({ seed }, (now, step, answer, at) => {
      // Looking takes long, so not after every step.
      if (at % 5 !== 0 && !isOfCosts(step)) return void (last = '');
      const reached = state(now);
      if (!answer.ok && last !== '') expect(reached, JSON.stringify(step)).toBe(last);
      last = reached;
      const books = costBooksOf(now);
      expect(brokenCosts(books), JSON.stringify(step)).toEqual([]);
      if (before) expect(changedWhenClosed(before, books), JSON.stringify(step)).toEqual([]);
      before = books;
    });

    // The value ledger, the items and the month in figures say the same.
    const { values, ledger } = costBooksOf(model);
    expect(summed(values)).toEqual(values);
    const today = model.costs.figures(null, '2026-12-31');
    expect(brokenMonth(today)).toEqual([]);
    expect(sum(values.map(({ amount }) => amount))).toBe(today.end);
    const items = [...new Set(ledger.map(({ item }) => item))];
    expect(sum(items.map((item) => model.costs.onDay(item).value))).toBe(today.end);
    expect(sum(items.flatMap((item) => model.costs.byWarehouse(item).map(({ value }) => value)))).toBe(today.end);
    for (const month of model.costs.closings()) expect(brokenMonth(month)).toEqual([]);
  });

  // In the last three another export would take some of the journals before.
  it.each([...SEEDS, 188, 268, 536])('seed %i gives journals that balance and, with the bills, come to the cost of what was sold', (seed) => {
    // No export before this one: it has every journal.
    const { model } = retell({ seed, costs: { exports: false }, money: { exports: false } });
    const lastDay = [...new Set(model.ledger().map(({ date }) => date))].sort().filter((day) => day > model.accountsClosedThrough() && day < TODAY).at(-1);
    if (lastDay !== undefined) {
      expect(model.close(lastDay)).toMatchObject({ ok: true });
      model.costs.run();
      expect(model.closeAccounts(lastDay)).toMatchObject({ ok: true });
    }
    expect(brokenMoney(moneyBooksOf(model))).toEqual([]);
    const journals = model.costs.export();
    if (!Array.isArray(journals)) throw new Error('refused');
    expect(journals.map(outOfBalance)).toEqual(journals.map(() => '0'));
    if (journals.length === 0) return;
    const through = journals.at(-1)!.through;
    const account = (name: string) => sum(journals.map(({ lines }) => lines[name] ?? '0'));
    const { end, receivedNotBilled, billedNotHere, deliveredNotBilledAtCost, cameBackStillBilledAtCost, changes } = model.costs.figures(null, through);
    const delivered = sum([deliveredNotBilledAtCost, minus(cameBackStillBilledAtCost)]);
    expect([account('stock'), account('received, not billed'), account('billed, not here'), account('delivered, not billed')])
      .toEqual([end, minus(receivedNotBilled), billedNotHere, delivered]);
    expect(sum(model.costs.notBilled(through).map(({ cost }) => cost))).toBe(delivered);
    // What was sold, without what no customer was billed for yet.
    const cost = sum([minus(changes.sold ?? '0'), minus(delivered)]);
    expect(sum([account('cost of goods'), boughtBy(model, through), notNamed(model, through)])).toBe(cost);
    // The margins of a time add up to what was billed in it.
    const earned = model.costs.margins()!.filter(({ date }) => date <= through).map(({ amount }) => amount);
    expect(sum(['0', ...earned])).toBe(model.money.monthOfMoney('2026-01-01', through).sales.billed);
  });

  it('export what was approved and posted, and nothing that waits for an approval', () => {
    const met = { waiting: 0, approved: 0, journals: 0 };
    for (const seed of SEEDS.slice(0, 15)) {
      const { model } = retell({ seed, money: { approvals: true, exports: false }, costs: { exports: false } });
      const { money } = model;
      const day = [...new Set(model.ledger().map(({ date }) => date))].sort().filter((one) => one > model.accountsClosedThrough() && one < TODAY).at(-1);
      if (day === undefined) continue;
      expect(model.close(day), `seed ${seed}`).toMatchObject({ ok: true });
      model.costs.run();
      expect(model.closeAccounts(day), `seed ${seed}`).toMatchObject({ ok: true });
      expect(Array.isArray(model.costs.export()), `seed ${seed}`).toBe(true);
      const [books, sheets] = [moneyBooksOf(model), sheetsOf(model)];
      expect(brokenExports(sheets, books), `seed ${seed}`).toEqual([]);
      expect(inNoExport(books, money.matches(), sheets, money.exports().at(-1)!.through), `seed ${seed}`).toEqual([]);
      expect(brokenMoney(books), `seed ${seed}`).toEqual([]);
      expect(brokenCosts(costBooksOf(model)), `seed ${seed}`).toEqual([]);
      const documents = [...money.payments().map((id) => money.payment(id)), ...money.bills().map((id) => money.showBill(id))];
      const waiting = documents.filter(({ status, approvalState }) => status === 'draft' && approvalState !== 'not needed').map(({ id }) => id);
      const text = JSON.stringify(sheets);
      expect(waiting.filter((id) => text.includes(`"${id}"`)), `seed ${seed}`).toEqual([]);
      met.waiting += waiting.length;
      met.approved += documents.filter(({ id, status, approval }) => status === 'posted' && approval !== null && text.includes(`"${id}"`)).length;
      met.journals += sheets.flatMap((one) => one.journals).length;
    }
    expect(Object.entries(met).filter(([, count]) => count < 10), JSON.stringify(met)).toEqual([]);
  });

  it('leave exports whose journals, added up, are the figures of each closing, also when accounts are reopened and closed again', () => {
    let added = 0;
    let inBetween = 0;
    for (const seed of SEEDS) {
      const { model } = retell({ seed, costs: { exports: false }, money: { exports: false } });
      const done = (answer: unknown) => expect(answer, `seed ${seed}`).toMatchObject({ ok: true });
      const closeAndExport = (day: string) => {
        done(model.close(day));
        model.costs.run();
        done(model.closeAccounts(day));
        expect(Array.isArray(model.costs.export()), `seed ${seed}`).toBe(true);
        const books = moneyBooksOf(model);
        const sheets = sheetsOf(model);
        expect(brokenExports(sheets, books), `seed ${seed}`).toEqual([]);
        expect(inNoExport(books, model.money.matches(), sheets, model.money.exports().at(-1)!.through), `seed ${seed}`).toEqual([]);
        const { end, receivedNotBilled, billedNotHere, deliveredNotBilledAtCost, cameBackStillBilledAtCost } = model.costs.figures(null, day);
        expect(booksOn(day), `seed ${seed}, ${day}`).toEqual([end, minus(receivedNotBilled), billedNotHere, sum([deliveredNotBilledAtCost, minus(cameBackStillBilledAtCost)])]);
        if (sheets.flatMap((one) => one.journals).filter(({ through }) => through <= day).length > 1) added++;
      };
      const booksOn = (day: string) => {
        const journals = sheetsOf(model).flatMap((one) => one.journals).filter(({ through, date = through }) => date <= day);
        return ['stock', 'received, not billed', 'billed, not here', 'delivered, not billed'].map((name) => sum(journals.map(({ lines }) => lines[name] ?? '0')));
      };
      const days = [...new Set(model.ledger().map(({ date }) => date))].sort().filter((day) => day > model.accountsClosedThrough() && day < TODAY).slice(-3);
      days.forEach(closeAndExport);
      if (days.length < 3) continue;
      const [first, second, third] = days;
      done(model.closeAccounts(first));
      done(model.close(first));
      // A day that had no journal, before the second or after it: the later days stay as they were exported.
      const between = [addDays(first, 1), addDays(second, 1)].find((day) => day < third && day !== second);
      const { item, warehouse: to } = model.ledger().find(({ batch, item: code }) => batch === null && model.item(code).active !== false)!;
      done(model.save({ id: 'late', type: 'receipt', reason: 'purchase', to, date: between ?? second, note: 'Found later', lines: [{ item, quantity: 3, unitCost: 7 }] }));
      done(model.post('late'));
      for (const day of [second, third, ...(between ? [between] : [])].sort()) {
        const later = () => [second, third].filter((one) => one > day).map(booksOn);
        const before = later();
        closeAndExport(day);
        if (day !== between) continue;
        expect(later(), `seed ${seed}, ${day}`).toEqual(before);
        inBetween++;
      }
    }
    expect(added).toBeGreaterThan(50);
    expect(inBetween).toBeGreaterThan(5);
  });

  it('take back goods at what they came in at, but for the two cases of rule 77', () => {
    const met = { 'at what it came in at': 0, 'all that there was': 0, 'too little left': 0, delivered: 0, 'came back': 0 };
    // In 348, 645 and 874 everything goes back at once, at another average than it came in at; in the last four what goes back came in at more than all is worth now.
    for (const seed of [...SEEDS, 348, 645, 874, 104, 257, 439, 507]) {
      const { model } = retell({ seed, making: seed % 2 === 0, length: 300 });
      const ledger = model.ledger();
      const back = model.costs.wentBack();
      for (const [item, date] of new Map(back.map((one) => [`${one.item} ${one.date}`, [one.item, one.date] as const])).values()) {
        const rows = back.filter((one) => one.item === item && one.date === date);
        const all = ledger.filter((one) => one.item === item && one.reason !== 'transfer' && one.date === date);
        const [leaving, worth] = [new Set(all.filter(({ quantity }) => quantity.startsWith('-')).map(({ row }) => row)), new Map<number, string>()];
        for (const { row, amount } of model.costs.valueRows()) if (leaving.has(row)) worth.set(row, sum([worth.get(row) ?? '0', amount]));
        // The day before anything left.
        const { quantity, value } = model.costs.onDay(item);
        const later = ledger.filter((one) => one.item === item && one.reason !== 'transfer' && one.date > date).map(({ row }) => row);
        const laterWorth = model.costs.valueRows().filter(({ row }) => later.includes(row)).map(({ amount }) => amount);
        const there = sum([quantity, ...ledger.filter(({ row }) => later.includes(row) || leaving.has(row)).map((one) => minus(one.quantity))]);
        const worthAll = sum([value, ...laterWorth.map(minus), ...[...worth.values()].map(minus)]);
        const [taken, cameInAt] = [sum(rows.map(({ row }) => minus(ledger[row - 1].quantity))), sum(rows.map((one) => one.cameInAt))];
        const isAll = taken === there;
        const isOwn = isAll ? worthAll === cameInAt : Number(worthAll) > Number(cameInAt);
        // Goods that are worth nothing, and came in at nothing, do not tell the two apart.
        if (worthAll !== cameInAt || isOwn) met[isOwn ? 'at what it came in at' : isAll ? 'all that there was' : 'too little left']++;
        if (isOwn) expect(rows.map(({ leftAt }) => leftAt), `seed ${seed}, ${item} on ${date}`).toEqual(rows.map((one) => one.cameInAt));
        // The average of everything, to a cent for each row.
        else for (const { row, leftAt } of rows) expect(Math.abs(Number(leftAt) - (Number(worthAll) * -Number(ledger[row - 1].quantity)) / Number(there)), `seed ${seed}, row ${row}`).toBeLessThan(0.01 * (leaving.size + 1));
      }
      for (const { quantity } of model.costs.notBilled()) met[quantity.startsWith('-') ? 'came back' : 'delivered']++;
    }
    expect(Object.entries(met).filter(([, times]) => times < 3), JSON.stringify(met)).toEqual([]);
  });

  it('leave what the design promises with work orders besides', () => {
    const met = { made: 0, 'used in making': 0, 'brought back': 0, closings: 0, 'back at another price': 0, 'back and reversed': 0 };
    let refusedForMaking = 0;
    for (const seed of [...SEEDS, 43, 70, 107]) {
      const { model } = retell({ seed, making: true, length: 300, money: seed % 2 === 0 }, ({ making }, step, answer) => {
        // Rules 75 and 76: a cost entry names receipts only.
        if (step.do !== 'cost entry' || !step.entry.lines!.some(({ document }) => making.issues().includes(document) || making.reports().includes(document))) return;
        expect(answer.ok, `seed ${seed}: ${JSON.stringify(step)}`).toBe(false);
        refusedForMaking++;
      });
      const books = costBooksOf(model);
      expect(brokenCosts(books), `seed ${seed}`).toEqual([]);
      expect(brokenInMaking(makingBooksOf(model)), `seed ${seed}`).toEqual([]);
      for (const month of model.costs.closings()) expect(brokenMonth(month), `seed ${seed}`).toEqual([]);
      expect(brokenExports(sheetsOf(model), moneyBooksOf(model)), `seed ${seed}`).toEqual([]);
      const { end, changes } = model.costs.figures(null, '2026-12-31');
      expect(sum(books.values.map(({ amount }) => amount)), `seed ${seed}`).toBe(end);

      const ledger = model.ledger();
      const ofMaking = new Set([...model.making.issues(), ...model.making.reports()]);
      // A stock movement may say that goods were made or used in making, too.
      const rows = new Map(model.ledger().filter(({ document, reason }) => ofMaking.has(document) || reason === 'made' || reason === 'used in making').map(({ row, reason }) => [row, reason]));
      expect(sum(books.values.filter(({ row, kind }) => rows.has(row) && kind !== 'added').map(({ amount }) => amount)), `seed ${seed}`).toBe(changes.production ?? '0');
      for (const reason of rows.values()) met[reason as keyof typeof met]++;
      met.closings += model.costs.closings().length;
      // Rules 129 and 132: what left for work orders is in the cost of one of them, but for the difference of reversed returns.
      const isTakenBack = (document: string) => model.making.reports().includes(document) && model.making.reportOf(document).status !== 'posted';
      const used = ledger.filter(({ document, reason }) => ofMaking.has(document) && reason !== 'made' && !isTakenBack(document)).map(({ row }) => row);
      expect(sum([...model.making.orders().map((id) => model.costs.making.cost(id).material), model.costs.making.beside().returns]), `seed ${seed}`)
        .toBe(minus(sum(books.values.filter(({ row, kind }) => used.includes(row!) && kind !== 'added').map(({ amount }) => amount))));
      // The same goods were bought at another price after some of them had left for the order.
      const orderOf = (document: string) => (model.making.issues().includes(document) ? model.making.issue(document) : model.making.reportOf(document)).order;
      for (const back of ledger.filter(({ document, reason, reverses }) => ofMaking.has(document) && reason === 'brought back' && reverses === null)) {
        const same = ledger.filter(({ item, batch, date }) => item === back.item && batch === back.batch && date <= back.date);
        const left = same.filter(({ document, reason, date }) => reason === 'used in making' && ofMaking.has(document) && date < back.date && orderOf(document) === orderOf(back.document));
        if (left.some(({ date }) => same.some((row) => row.reason === 'purchase' && row.date > date))) met['back at another price']++;
        if (ledger.some(({ reverses }) => reverses === back.row)) met['back and reversed']++;
      }
    }
    expect(Object.entries(met).filter(([, times]) => times < 10)).toEqual([]);
    expect(refusedForMaking).toBeGreaterThan(0);
  });

  it('between them do everything and meet every reason to refuse', () => {
    const met = new Set<number | string>();
    const accepted = new Set<string>();
    const all = { steps: 0, refused: 0 };
    // In 50 the accounts are closed twice.
    for (const seed of [...SEEDS, 50]) {
      const { model } = retell({ seed }, (_, step, answer) => {
        if (!isOfCosts(step) && step.do !== 'save exchange rate' && step.do !== 'value') return;
        all.steps++;
        if (!answer.ok) {
          all.refused++;
          return void met.add(answer.rule);
        }
        accepted.add(step.do);
        if (step.do === 'cost entry') {
          accepted.add(step.entry.kind);
          if (answer.setUntil) accepted.add('set cost, after its goods went');
          if ('bill' in step.entry) accepted.add('added cost from a bill');
          if (step.entry.date < TODAY) accepted.add(`${step.entry.kind}, dated back`);
        }
      });
      if (model.costs.addedToGone().length > 0) accepted.add('added to goods that are gone');
      if (model.costs.missing().length > 0) accepted.add('costs missing');
      if (model.costs.closings().length > 1) accepted.add('closed twice');
      for (const { kind, expected } of model.costs.valueRows()) accepted.add(`${kind}${expected ? ', expected' : ''}`);
      for (const cause of Object.keys(model.costs.figures(null, '2026-12-31').changes)) accepted.add(cause);
    }
    expect([...met].map(String).sort()).toEqual(['18', '75', '76', '8', '86', '87', '88', '90', 'document', 'role']);
    const wanted = [
      'save exchange rate', 'cost entry', 'reverse cost entry', 'value', 'close accounts', 'export', 'take back export', 'set cost', 'added cost',
      'set cost, dated back', 'set cost, after its goods went', 'added cost, dated back', 'added cost from a bill', 'added to goods that are gone', 'costs missing', 'closed twice', 'price', 'price, expected', 'added',
      'average', 'bought', 'sent back to suppliers', 'sold', 'own use', 'samples', 'scrap', 'opening stock', 'other', 'brought back', 'counts', 'production',
    ];
    expect(wanted.filter((name) => !accepted.has(name))).toEqual([]);
    expect(all.refused / all.steps).toBeLessThan(1 / 3);
  });

  it('hold nothing that is refused when refusals are off, and only the kinds that are switched on', () => {
    for (const seed of SEEDS) {
      const { answers } = retell({ seed, kinds: { refusals: false } });
      expect(answers.filter((answer) => !answer.ok)).toEqual([]);
    }
    const none = Object.fromEntries(COST_KINDS.map((kind) => [kind, false]));
    const doneBy = (costs: StoryOptions['costs']) => new Set(SEEDS.flatMap((seed) => retell({ seed, costs, money: { 'corrected rates': false } }).steps.map((step) => step.do)));
    const bare = doneBy(none);
    for (const step of ['save exchange rate', 'cost entry', 'reverse cost entry', 'close accounts', 'export', 'take back export'] as const) expect(bare).not.toContain(step);
    expect(bare).toContain('value');
    expect(doneBy({ ...none, 'added costs': true })).toContain('cost entry');
  });
});
