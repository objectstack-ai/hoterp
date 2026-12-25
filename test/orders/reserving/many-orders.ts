import { expect } from 'vitest';
import { day } from '../../fixtures/stock-company';
import type { confirming } from '../confirming/acts';
import type { Orderroom } from '../orderroom';

/** More than the thousand records of another object at which a condition on them ends, where the platform reads those first (issue 308). */
const ORDERS = 1_100;
const WAIT = 30;
const BATCHES = 1_200;
const EXPIRED = 100;

/**
 * 1,100 confirmed orders of one DESK each. All but 30 have theirs reserved. The 30 are promised for one of three days, and among those of one day the
 * higher numbers were confirmed first. Beside them 1,200 batches of GLUE with one litre in each, of which 100 have expired, an order that wants more of it than there
 * is, and a reorder level.
 *
 * The company is in New York: with a time zone set the platform reads for a job in another way than for a button. The copies are written past the app, in words that
 * SQLite and PostgreSQL both understand. `run` lets the job of rule 43 and the hourly check do their work once.
 */
export const servesTheThirtyWhoWait = async (
  room: Orderroom & ReturnType<typeof confirming>, query: (text: string) => Promise<Record<string, unknown>[]>, run: () => Promise<void>,
) => {
  const copy = async (object: string, of: string, name: string, times: number, values: Record<string, string>) => {
    const [record] = await query(`select * from ${object} where id = '${of}'`);
    const written = { id: `'${name}' || i`, ...values };
    const same = Object.keys(record).filter((field) => record[field] != null && !(field in written));
    await query(`
      insert into ${object} (${[...Object.keys(written), ...same].join(', ')})
      with recursive numbers (i) as (select 1 union all select i + 1 from numbers where i < ${times})
      select ${[...Object.values(written), ...same.map((field) => `r.${field}`)].join(', ')} from ${object} r, numbers where r.id = '${of}'`);
  };

  const others = ORDERS - WAIT;
  await room.receive('MAIN', [{ item: 'DESK', quantity: others }]);
  const { id, lines: [line] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1 }] });
  await copy('erp_sales_order', id, 'many-o', ORDERS - 1, { order_number: `case when i = ${ORDERS - 1} then 'FIRST' else 'MANY-' || (10000 + i) end` });
  await copy('erp_sales_order_line', line, 'many-l', ORDERS - 1, { sales_order: `'many-o' || i`, reserved_quantity: `case when i < ${others} then 1 else 0 end` });
  const waiting = Array.from({ length: WAIT }, (_, n) => ({ i: others + n, promised: n % 3, confirmed: new Date(Date.now() - n * 60_000).toISOString() }));
  for (const { i, promised, confirmed } of waiting) {
    await query(`update erp_sales_order set first_confirmed_at = '${confirmed}' where id = 'many-o${i}'`);
    await query(`update erp_sales_order_line set promised_on = '${day(promised)}' where id = 'many-l${i}'`);
  }
  const inTurn = [...waiting].sort((a, b) => a.promised - b.promised || (a.confirmed < b.confirmed ? -1 : 1)).map(({ i }) => `many-l${i}`);
  const served = async () => {
    const lines = await room.rows('erp_sales_order_line', { item: room.idOf('DESK') });
    expect(lines).toHaveLength(ORDERS);
    const have = new Set(lines.filter(({ reserved_quantity }) => Number(reserved_quantity) === 1).map((one) => one.id));
    const names = inTurn.filter((one) => have.has(one));
    expect(have.size - names.length, 'the others keep what they have').toBe(others);
    return names;
  };

  await room.batch('GLUE', 'GOOD', day(30));
  await room.receive('MAIN', [{ item: 'GLUE', batch: 'GOOD', quantity: 1 }]);
  const [{ id: balance }] = await room.rows('erp_stock_balance', { item: room.idOf('GLUE') });
  await copy('erp_batch', room.idOf('GOOD'), 'many-b', BATCHES - 1, { batch_number: `'MANY-' || i` });
  await copy('erp_stock_balance', balance, 'many-s', BATCHES - 1, { batch: `'many-b' || i`, batch_key: `'many-b' || i` });
  await query(`update erp_batch set expires_on = '${day(-3)}' where id in (${Array.from({ length: EXPIRED }, (_, i) => `'many-b${7 * i + 1}'`).join(', ')})`);
  const glue = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 5_000 }] });
  // Confirm found all of it. Given back, it is there for the job.
  expect((await room.line('sales', glue.lines[0])).reserved).toBe(BATCHES - EXPIRED);
  await query(`update erp_sales_order_line set reserved_quantity = 0 where id = '${glue.lines[0]}'`);
  const level = await room.create('manager', 'erp_reorder_level', { item: room.idOf('GLUE'), warehouse: room.idOf('MAIN'), minimum: 10, target: 20 });

  expect(await served()).toEqual([]);
  await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
  await run();
  expect(await served()).toEqual(inTurn.slice(0, 10));
  expect((await room.line('sales', glue.lines[0])).reserved).toBe(BATCHES - EXPIRED);
  const [{ usable_quantity }] = await room.rows('erp_reorder_level', { id: level.id });
  expect(Number(usable_quantity)).toBe(BATCHES - EXPIRED);
  await room.receive('MAIN', [{ item: 'DESK', quantity: WAIT }]);
  await run();
  expect(await served()).toEqual(inTurn);
  expect(await room.free('DESK')).toBe(10);

  // Beyond a thousand lines of one item: whom a refusal names, and which line a barcode picks.
  const refused = await room.post((await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'DESK', quantity: 11 }] })).id);
  expect(refused).toMatchObject({ code: 'RESERVED_FOR_OTHERS' });
  const numberOf = (one: string) => (one === `many-l${ORDERS - 1}` ? 'FIRST' : `MANY-${10_000 + Number(one.slice(6))}`);
  expect(refused.message).toContain([...inTurn.slice(0, 10).map(numberOf), '…'].join(', '));
  await query(`update erp_item set barcode = '4006381333931' where id = '${room.idOf('DESK')}'`);
  const { id: delivery } = await room.create('clerk', 'erp_delivery', { customer: room.idOf('NORTH'), warehouse: room.idOf('MAIN') });
  const scanned = await room.create('clerk', 'erp_delivery_line', { delivery, line_number: 1, scanned_barcode: '4006381333931', quantity: 1 });
  expect(scanned.order_line).toBe(`many-l${ORDERS - 1}`);
};
