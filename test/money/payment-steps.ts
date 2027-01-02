import { expect } from 'vitest';
import { SIDES } from '../../src/objects/money';
import type { Role } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';
import type { Stage } from '../movements/storyteller';
import type { Model } from '../oracle/model';
import type { MoneyStep, MoneyWho } from '../oracle/money-story';
import { saveLines } from '../orders/storyteller';

export type Side = keyof typeof SIDES;
type Named = Iterable<[name: string, { id: string }]>;
type Paid = Map<string, { id: string; side: Side }>;
type Room = Pick<Stage['room'], 'call' | 'rows' | 'idOf' | 'codeOf'>;

const underscored = (words: string) => words.replaceAll(' ', '_');
const day = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
const roleOf = (by: MoneyWho): Role => (by === 'accounts manager' ? 'accountsManager' : by);

/**
 * The steps of a random story that are about payments and what is open, pressed in the app, and every open item with its entries held against the second calculation. `bills`, `orders` and
 * `payments` say what a story has so far in the app, by the names it gives; a payment that is saved or reversed is added here.
 */
export const paying = ({ call, rows, idOf, codeOf }: Room, bills: () => Named, orders: () => Named, payments: Paid) => {
  /** By the number of the second calculation, the entries of a match or a write-off here. */
  const matches = new Map<number, { side: Side; ids: string[] }>();
  const press = (object: string, action: string, id: string, by: MoneyWho, params: Record<string, unknown> = {}) => call(roleOf(by), 'POST', `/actions/${object}/${action}/${id}`, { params });
  /** The open items here by their names in the story: `Y0012`, or `Y0012/P0007` for a deposit. */
  const itemsHere = async (side: Side) => {
    const nameOf = (...known: Named[]) => new Map(known.flatMap((some) => [...some]).map(([name, { id }]) => [id, name]));
    const [documents, ordered] = [nameOf(bills(), payments), nameOf(orders())];
    return new Map((await rows(`erp_${SIDES[side].item}`)).map((item) => [documents.get(item.source_record) + (item.order ? `/${ordered.get(item.order)}` : ''), item]));
  };
  /** *Match* and *Write Off* on ticked items. All of them are of one side. */
  const ticked = async (action: 'match' | 'write_off', items: string[], by: MoneyWho, params: Record<string, unknown> = {}) => {
    const sales = await itemsHere('sales');
    const side = sales.has(items[0]) ? 'sales' : 'purchase';
    const here = side === 'sales' ? sales : await itemsHere(side);
    return call(roleOf(by), 'POST', `/actions/erp_${SIDES[side].item}/erp_${action}_${SIDES[side].item}s`, { params: { ...params, _selectedIds: items.map((item) => here.get(item)!.id) } });
  };

  /** Does the step in the app, and answers nothing when it is not about payments. */
  const act = async (step: MoneyStep): Promise<Answer | undefined> => {
    switch (step.do) {
      case 'save payment': {
        const { id: name, kind, partner, date, account, currency, amount, inAccount, lines = [] } = step.payment;
        const side: Side = ['received', 'paid back'].includes(kind) ? 'sales' : 'purchase';
        const { payment, party, item } = SIDES[side];
        const [before, there, ordered] = [payments.get(name), await itemsHere(side), new Map(orders())];
        const by = roleOf(step.by);
        const head = {
          kind: underscored(kind), [party]: idOf(partner), payment_date: date, money_account: idOf(account), ...(currency ? { currency } : {}), amount: Number(amount),
          ...(inAccount ? { account_amount: Number(inAccount) } : {}),
        };
        const valuesOf = ({ item: open, order, amount: paid, writeOff, reason }: (typeof lines)[number]) => ({
          amount: Number(paid), ...(open ? { [item]: there.get(open)!.id } : {}), ...(order ? { order: ordered.get(order)!.id } : {}),
          ...(writeOff ? { written_off: Number(writeOff), write_off_reason: underscored(reason!) } : {}),
        });
        // Saved again it is written anew, unless it corrects another one: that is on the draft alone.
        if (before && (await rows(payment, { id: before.id }))[0].corrects) {
          const nothing = { [item]: null, order: null, written_off: 0, write_off_reason: null };
          return saveLines({ room: { call, rows } } as unknown as Stage, by, `${payment}_line`, payment.slice(4), before.id, head, lines.map((line) => ({ line: (line as { line?: number }).line, values: { ...nothing, ...valuesOf(line) } })));
        }
        if (before) {
          const gone = await call(by, 'DELETE', `/data/${payment}/${before.id}`);
          if (!gone.ok) return gone;
        }
        const saved = await call(by, 'POST', `/data/${payment}`, head);
        if (!saved.ok) return saved;
        const id = (saved.data.record ?? saved.data).id as string;
        payments.set(name, { id, side });
        for (const one of lines) {
          const line = await call(by, 'POST', `/data/${payment}_line`, { [payment.slice(4)]: id, ...valuesOf(one) });
          expect(line, line.message).toMatchObject({ ok: true });
        }
        return saved;
      }
      case 'delete payment': {
        const { id, side } = payments.get(step.payment)!;
        return call(roleOf(step.by), 'DELETE', `/data/${SIDES[side].payment}/${id}`);
      }
      case 'post payment': {
        const { id, side } = payments.get(step.payment)!;
        return press(SIDES[side].payment, `erp_post_${SIDES[side].payment.slice(4)}`, id, step.by);
      }
      case 'reverse payment': {
        const { id, side } = payments.get(step.payment)!;
        const { payment } = SIDES[side];
        const answer = await press(payment, `erp_reverse_${payment.slice(4)}`, id, step.by, { payment_date: step.date });
        if (answer.ok) payments.set(step.as, { id: (await rows(payment, { reverses: id }))[0].id, side });
        return answer;
      }
      case 'match':
        return ticked('match', step.items, step.by);
      case 'write off':
        return ticked('write_off', step.items.map(({ item }) => item), step.by, {
          reason: underscored(step.reason), ...(step.items.length === 1 && step.items[0].amount ? { amount: Number(step.items[0].amount) } : {}),
        });
      case 'undo': {
        const { side, ids } = matches.get(step.match)!;
        // Several are ticked in the list.
        if (step.also)
          return call(roleOf(step.by), 'POST', `/actions/${SIDES[side].entry}/erp_undo_${SIDES[side].item}_entry`, {
            params: { _selectedIds: [step.match, ...step.also].map((match) => matches.get(match)!.ids).map((both) => both[step.match % both.length]) },
          });
        return press(SIDES[side].entry, `erp_undo_${SIDES[side].item}_entry`, ids[step.match % ids.length], step.by);
      }
    }
  };

  /** Both have the same open items, and the same entries on each. Finds the entries of every new match. */
  const same = async ({ money }: Model, sides: readonly Side[]) => {
    const items = new Map<string, unknown>();
    const entries: { key: string; id: string; side: Side }[] = [];
    for (const side of sides) {
      const { item, entry, party } = SIDES[side];
      const here = await itemsHere(side);
      const names = new Map([...here].map(([name, { id }]) => [id as string, name]));
      for (const [name, row] of here)
        items.set(name, {
          side, partner: codeOf(row[party]), currency: row.currency, kind: row.kind, date: day(row.item_date), due: day(row.due_date), amount: Number(row.amount), open: Number(row.open_amount),
        });
      const all = await rows(entry);
      const byId = new Map(all.map((row) => [row.id, row]));
      const keyOf = (row: Record<string, any>) => {
        const other = row.match_number && all.find((one) => one.match_number === row.match_number && one[item] !== row[item])?.[item];
        return [names.get(row[item]), row.kind, Number(row.amount), day(row.entry_date), row.reason, names.get(other)].join(' ');
      };
      for (const row of all) entries.push({ key: keyOf(row) + (row.reverses ? ` undoes ${keyOf(byId.get(row.reverses)!)}` : ''), id: row.id, side });
    }
    const allBills = new Set(money.bills());
    const inModel = sides.flatMap((side) => money.items(side));
    const takesBack = (document: string) => (allBills.has(document) ? money.showBill(document) : money.payment(document)).reverses !== null;
    expect(Object.fromEntries(items)).toEqual(Object.fromEntries(inModel.map(({ id, side, partner, currency, document, kind, date, due, amount, open }) =>
      [id, { side, partner, currency, kind: takesBack(document) ? 'reversal' : kind, date, due, amount: Number(amount), open: Number(open) }])));

    const known = new Set(inModel.map(({ id }) => id));
    const all = money.entries();
    const pairs = new Map(money.matches().map(({ number, items: both }) => [number, both]));
    const keyThere = ({ item, kind, amount, date, reason, match }: (typeof all)[number]) =>
      [item, underscored(kind), Number(amount), date, reason && underscored(reason), match === null ? undefined : pairs.get(match)!.find((other) => other !== item)].join(' ');
    const there = all.filter(({ item }) => known.has(item)).map((entry) => ({
      ...entry, key: keyThere(entry) + (entry.reverses === null ? '' : ` undoes ${keyThere(all.find(({ row }) => row === entry.reverses)!)}`),
    }));
    expect(entries.map(({ key }) => key).sort()).toEqual(there.map(({ key }) => key).sort());

    const taken = new Set([...matches.values()].flatMap(({ ids }) => ids));
    for (const { key, match, reverses } of there) {
      if (match === null || reverses !== null || (matches.get(match)?.ids.length ?? 0) === pairs.get(match)!.length) continue;
      const found = entries.find((entry) => entry.key === key && !taken.has(entry.id))!;
      taken.add(found.id);
      matches.set(match, { side: found.side, ids: [...(matches.get(match)?.ids ?? []), found.id] });
    }
  };
  return { act, same };
};
