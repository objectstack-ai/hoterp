import { describe, expect, it } from 'vitest';
import { createModel, type Movement } from './model';

// Points of the rules in docs/stages/01/design.md that no worked example reaches.

const NOON = Date.UTC(2026, 11, 23, 12);
const base = { type: 'receipt', reason: 'purchase', to: 'MAIN' } as const;

function start(now = () => NOON, timeZone?: string) {
  const model = createModel({ now, timeZone });
  for (const code of ['MAIN', 'SHOP']) model.saveWarehouse(code);
  model.saveItem({ code: 'DESK', unit: 'piece', decimals: 0, group: 'desks' });
  model.saveItem({ code: 'GLUE', unit: 'kilogram', decimals: 3, batches: true, group: 'supplies' });
  return model;
}

describe('rules without an example', () => {
  it('rule 12: today is the day in the time zone of the organization', () => {
    const tomorrow: Movement = { ...base, id: 'R', date: '2026-12-24', lines: [{ item: 'DESK', quantity: 1 }] };
    const london = start(() => Date.UTC(2026, 11, 23, 20), 'Europe/London');
    london.save(tomorrow);
    expect(london.post('R')).toMatchObject({ ok: false, rule: 12 });
    const shanghai = start(() => Date.UTC(2026, 11, 23, 20), 'Asia/Shanghai');
    shanghai.save(tomorrow);
    expect(shanghai.post('R')).toEqual({ ok: true });
  });

  it('rule 17: the earliest date of a batch counts, not the row that was posted first', () => {
    const model = start();
    for (const number of ['L1', 'L2']) model.saveBatch({ item: 'GLUE', number, expires: '2027-01-31' });
    const receive = (id: string, batch: string, date: string, to: string) => {
      model.save({ ...base, id, date, to, lines: [{ item: 'GLUE', batch, quantity: 2 }] });
      expect(model.post(id)).toEqual({ ok: true });
    };
    receive('R1', 'L1', '2026-12-20', 'MAIN');
    receive('R2', 'L2', '2026-12-22', 'MAIN');
    // Posted last and in another warehouse, and taken back again: it still makes L2 the older batch.
    receive('R3', 'L2', '2026-12-10', 'SHOP');
    expect(model.reverse('R3', 'X')).toEqual({ ok: true });
    model.save({ id: 'I', type: 'issue', reason: 'sale', from: 'MAIN', lines: [{ item: 'GLUE', quantity: 3 }] });
    model.fillBatches('I');
    expect(model.movement('I').lines.map((line) => [line.batch, line.quantity])).toEqual([['L2', '2'], ['L1', '1']]);
  });

  it('rule 18: the reversal of a transfer swaps the warehouses and mirrors every row', () => {
    const model = start();
    model.save({ ...base, id: 'R', lines: [{ item: 'DESK', quantity: 9 }] });
    model.post('R');
    model.save({ id: 'M', type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 4 }, { item: 'DESK', quantity: 3 }] });
    model.post('M');
    expect(model.reverse('M', 'X')).toEqual({ ok: true });
    expect(model.movement('X')).toMatchObject({ type: 'transfer', from: 'SHOP', to: 'MAIN', lines: [{ quantity: '4' }, { quantity: '3' }] });
    expect(model.ledger().slice(1).map((row) => [row.warehouse, row.quantity, row.line, row.reverses])).toEqual([
      ['MAIN', '-4', 1, null], ['SHOP', '4', 1, null], ['MAIN', '-3', 2, null], ['SHOP', '3', 2, null],
      ['MAIN', '4', 1, 2], ['SHOP', '-4', 1, 3], ['MAIN', '3', 2, 4], ['SHOP', '-3', 2, 5],
    ]);
  });

  it('rule 18: a reversal is not dated before the original', () => {
    const model = start();
    model.save({ ...base, id: 'R', date: '2026-12-20', lines: [{ item: 'DESK', quantity: 5 }] });
    model.post('R');
    expect(model.reverse('R', 'X', { date: '2026-12-19' })).toMatchObject({ ok: false, rule: 18 });
    expect(model.reverse('R', 'X', { date: '2026-12-20' })).toEqual({ ok: true });
  });

  it('rule 22: a reversal since the counting asks for a new count', () => {
    let now = NOON;
    const model = start(() => (now += 1000));
    model.save({ ...base, id: 'R', lines: [{ item: 'DESK', quantity: 9 }] });
    model.post('R');
    model.save({ id: 'I', type: 'issue', reason: 'sale', from: 'MAIN', lines: [{ item: 'DESK', quantity: 2 }] });
    model.post('I');
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.enter('C', 'DESK', null, 7);
    expect(model.reverse('I', 'X')).toEqual({ ok: true });
    expect(model.postCount('C')).toMatchObject({ ok: false, rule: 22, again: [{ item: 'DESK', batch: null }] });
    expect(model.onHand('DESK', 'MAIN')).toBe('9');
  });

  it('rule 19: an item group loads the groups below it, and only them', () => {
    const model = start();
    model.saveGroup('furniture');
    model.saveGroup('desks', 'furniture');
    model.saveGroup('supplies');
    model.saveBatch({ item: 'GLUE', number: 'L1' });
    model.save({ ...base, id: 'R', lines: [{ item: 'DESK', quantity: 5 }, { item: 'GLUE', batch: 'L1', quantity: 5 }] });
    model.post('R');
    model.startCount({ id: 'C', warehouse: 'MAIN', group: 'furniture' });
    model.loadStock('C');
    expect(model.count('C').lines.map((line) => line.item)).toEqual(['DESK']);
  });
});
