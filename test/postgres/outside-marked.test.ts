import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { runShop } from '../outside/shop';
import { ordering } from '../outside/ordering';

/** Lines of outside work from before an update, which the job marks (src/logic/orders/fill-in-orders.ts) while people confirm their orders. */
describe('Confirm beside the job that marks the lines of outside work', () => {
  const open = async () => {
    const shop = await runShop('test/outside/filling-in/objectstack.config.ts');
    return { ...shop, ...ordering(shop) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
    await room.ready();
  }, 180_000);
  afterAll(() => room?.close());
  const sql = <Row extends object>(text: string) => room.app.database.query<Row>(text);

  it('refuses no Confirm, fails no run and meets no deadlock', async () => {
    const operation = (await room.operation((await room.usualOrder()).id, 20)).id;
    const answers: Answer[] = [];
    for (let round = 0; round < 5; round++) {
      const orders: string[] = [];
      for (let k = 0; k < 3; k++) {
        const { id } = await room.create('purchasing', 'erp_purchase_order', { supplier: room.idOf('Bright Coating'), currency: 'USD' });
        const lines = Array.from({ length: 75 }, () => ({ purchase_order: id, work_order_operation: operation, quantity: 1 }));
        for (const half of [lines, lines]) await room.good(room.call('purchasing', 'POST', '/data/erp_purchase_order_line/createMany', half as never));
        orders.push(id);
      }
      // As the update leaves them: the platform adds a new column empty.
      await sql(`update erp_purchase_order_line set outside_work = null where purchase_order in ('${orders.join("', '")}')`);
      answers.push(...(await Promise.all(orders.map((id) => room.confirmOrder(id)))));
    }
    expect(answers.filter(({ ok }) => !ok)).toEqual([]);
    await expect.poll(() => sql("select id from erp_purchase_order_line where work_order_operation is not null and outside_work is not true"), { timeout: 60_000, interval: 500 }).toEqual([]);
    expect(await sql("select error from sys_job_run where job_name = 'erp_fill_in_orders' and status = 'failed'")).toEqual([]);
    expect(await sql('select deadlocks from pg_stat_database where datname = current_database()')).toEqual([{ deadlocks: '0' }]);
  }, 600_000);
});
