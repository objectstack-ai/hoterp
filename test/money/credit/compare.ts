import { expect } from 'vitest';
import { SIDES } from '../../../src/objects/money';
import type { AccountsOffice } from '../accounts-office';
import type { Model } from '../../oracle/model';
import { credit } from './credit';

type Side = keyof typeof SIDES;
const cents = (amounts: number[]) => Math.round(amounts.reduce((sum, amount) => sum + amount * 1000, 0)) / 1000 || 0;
const plus = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Holds ageing on these days and a statement of everybody against the second calculation, and against themselves: the ageing of a day adds up to what is open, and a statement ends at the balance that the
 * next one begins with. `nameOf` gives the name that the story has for a bill or payment here.
 */
export const compareWhoOwes = async (office: Pick<AccountsOffice, 'call' | 'idOf' | 'codeOf' | 'press' | 'rows'>, model: Model, sides: readonly Side[], today: string, nameOf: (id: string) => string | undefined) => {
  const { ageing, statement } = credit(office as AccountsOffice);
  let compared = 0;
  for (const side of sides) {
    const there = model.money.items(side);
    for (const day of [plus(today, -40), plus(today, -6), today, plus(today, 25)]) {
      const here = await ageing(side, day);
      const rows = Object.fromEntries(Object.entries(here).filter(([who]) => !who.startsWith('sum ')));
      const columns = { notDue: 'not_due', to30: 'to_30', to60: 'to_60', to90: 'to_90', more: 'more', notUsed: 'not_used', total: 'total' } as const;
      expect(rows, `ageing of ${side} on ${day}`).toEqual(Object.fromEntries(model.money.ageing(side, day).map((row) => [
        `${row.partner} ${row.currency}`, Object.fromEntries(Object.entries(columns).map(([name, column]) => [column, Number(row[name as keyof typeof columns])]).filter(([, amount]) => amount !== 0)),
      ])));
      for (const [who, { total = 0, ...parts }] of Object.entries(here)) expect(cents(Object.values(parts)), `${who} on ${day}`).toBe(total);
      if (day >= today) for (const currency of new Set(there.map((item) => item.currency)))
        expect(here[`sum ${currency}`]?.total ?? 0, `open in ${currency}`).toBe(cents(there.filter((item) => item.currency === currency).map(({ open }) => Number(open))));
    }
    const numbers = new Map((await office.rows(`erp_${SIDES[side].item}`)).map((item) => [item.source_document_number as string, nameOf(item.source_record)]));
    for (const who of new Set(there.map(({ partner, currency }) => `${partner} ${currency}`))) {
      const [partner, currency] = who.split(' ');
      let last: number | undefined;
      for (const [from, to] of [[plus(today, -90), plus(today, -12)], [plus(today, -11), plus(today, -3)], [plus(today, -2), today]]) {
        const [own, other] = [await statement(partner, { currency, from_date: from, to_date: to }, side), model.money.statement(side, partner, { currency, from, to })];
        const title = `statement of ${who} from ${from} to ${to}`;
        // Those of a kind stand in the order of their numbers, which are others here. So what is compared is each day with the balance at its end, and then the order of the kinds.
        const byDay = (rows: { date: string; document: string | undefined; written: boolean; amount: number; balance: number }[]) =>
          [...new Set(rows.map(({ date }) => date))].map((date) => {
            const own = rows.filter((row) => row.date === date);
            return { date, balance: own.at(-1)!.balance, rows: own.map(({ document, written, amount }) => `${document} ${written ? 'written off ' : ''}${amount}`).sort() };
          });
        const moved = own.movedLines.map((line) => ({
          date: String(line.line_date).slice(0, 10), document: numbers.get(line.document_number), written: /^writ/.test(line.kind), amount: Number(line.amount), balance: Number(line.balance),
        }));
        const movedThere = other.rows.map((row) => ({ date: row.date, document: row.document, written: row.kind === 'write-off', amount: Number(row.amount), balance: Number(row.balance), place: row.place }));
        expect({ before: own.before, after: own.after, rows: byDay(moved) }, title).toEqual({ before: Number(other.before), after: Number(other.end), rows: byDay(movedThere) });
        // Each line here takes the place that the same line has there. Of two that are alike the first takes the first.
        const free = [...movedThere];
        const places = moved.map((line) => {
          const [there] = free.splice(free.findIndex((row) => row.date === line.date && row.document === line.document && row.written === line.written && row.amount === line.amount), 1);
          return `${line.date} ${there.place}`;
        });
        expect(places, `the order of the ${title}`).toEqual(movedThere.map(({ date, place }) => `${date} ${place}`));
        const open = own.openLines.map((line) => `${numbers.get(line.document_number)} ${Number(line.open_amount)}`);
        // An item of a payment for an order is named after both.
        expect(open.sort(), `open in the ${title}`).toEqual(other.open.map((one) => `${one.item.split('/')[0]} ${Number(one.open)}`).sort());
        expect(cents(own.open.map(([, amount]) => amount as number)), `what is open and the balance, ${title}`).toBe(own.after);
        if (last !== undefined) expect(own.before, title).toBe(last);
        last = own.after;
        compared += moved.length;
      }
    }
  }
  return compared;
};
