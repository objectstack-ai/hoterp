import { expect } from 'vitest';
import type { Model } from '../oracle/model';

const cents = (amount: unknown) => Math.round(Number(amount ?? 0) * 100) / 100 + 0;
type Room = { rows(object: string, where?: object): Promise<Record<string, any>[]>; codeOf(id: string): string | null | undefined };

/** What every order cost, what of that is in what it made, what is in progress, and every line of the losses: rules 130 to 133 of docs/stages/04/design.md. */
export const expectSameProductCosts = async ({ room, orders }: { room: Room; orders: Map<string, string> }, { making, costs }: Model, outside = false) => {
  const { cost, output, expected, inProgress, losses, notSettled, beside, atZero, takenOff } = costs.making;
  const names = new Map([...orders].map(([name, id]) => [id, name]));
  const progress = inProgress();
  const inApp: Record<string, unknown> = {};
  const inModel: Record<string, unknown> = {};
  for (const row of await room.rows('erp_work_order_cost')) {
    const name = names.get(row.work_order)!;
    const [spent, made, first] = [cost(name), output(name), expected(name)];
    inApp[name] = {
      material: cents(row.material), work: cents(row.work), ...(outside && { outside: cents(row.outside), expected_outside: cents(row.expected_outside) }), made: cents(row.made_value), expected: [cents(row.expected_material), cents(row.expected_work), Number(row.expected_quantity)], missing: Boolean(row.cost_missing),
      progress: row.in_progress == null ? null : cents(row.in_progress),
    };
    inModel[name] = {
      material: cents(spent.material), work: cents(spent.work), ...(outside && { outside: cents(spent.outside), expected_outside: cents(first?.outside) }), made: cents(made.together), expected: [cents(first?.material), cents(first?.work), Number(first?.toMake)], missing: Boolean(first?.withoutValue.length),
      progress: making.order(name).status === 'finished' ? null : cents(progress[name]?.together),
    };
  }
  expect(inApp).toEqual(inModel);

  const listed = (await room.rows('erp_production_loss')).map((row): Record<string, any> => ({ ...row, order: names.get(row.work_order) }));
  const of = (kind: string) => listed.filter((row) => row.kind === kind);
  const byOrder = (kind: string) => Object.fromEntries([...new Set(of(kind).map(({ order }) => order))].map((name) => [name, cents(of(kind).filter(({ order }) => order === name).reduce((sum, { amount }) => sum + Number(amount), 0))] as const).filter(([, amount]) => amount).sort());
  const together = (lost: Record<string, { together: string }>) => Object.fromEntries(Object.entries(lost).map(([order, amounts]) => [order, cents(amounts.together)]).filter(([, amount]) => amount).sort());
  expect(byOrder('nothing_made')).toEqual(together(losses()));
  expect(byOrder('used_again')).toEqual(together(notSettled()));
  const { returns, reports } = beside();
  expect(cents(of('reversed').reduce((sum, { amount }) => sum + Number(amount), 0))).toBe(cents(Number(returns) + Number(reports)));
  const lines = (rows: Record<string, any>[], field: 'quantity' | 'amount') => rows.map((row) => `${room.codeOf(row.item)} ${Number(row[field])}`).sort();
  expect(lines(of('at_no_cost'), 'quantity')).toEqual(atZero().map(({ item, quantity }) => `${item} ${Number(quantity)}`).sort());
  // By line: what came back when a report was reversed or a Finish undone has a day of its own (rule 73).
  const off = [...new Set(of('taken_off').map((row) => row.stock_ledger))].map((id) => {
    const some = of('taken_off').filter((row) => row.stock_ledger === id);
    return { ...some[0], amount: cents(some.reduce((sum, { amount }) => sum + Number(amount), 0)) };
  }).filter(({ amount }) => amount);
  expect(lines(off, 'amount')).toEqual(takenOff().map(({ item, amount }) => `${item} ${-Number(amount)}`).sort());
};
