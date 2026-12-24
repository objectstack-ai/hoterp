import { expect } from 'vitest';
import { runCompany } from '../../fixtures/stock-company';
import { loadOrders, loadVolume } from '../../fixtures/volume';
import { startApp } from '../../kit/app';

/** The orders of `loadOrders`, of which 5,000 lines wait for 50 more, and the job of rule 43. */
export const openWaiting = async () => {
  const app = await startApp('test/orders/reserving/objectstack.config.ts');
  const { users } = await runCompany(app);
  await loadVolume(app);
  await loadOrders(app);
  const query = <T>(text: string) => app.database.query<T>(text);
  const waits = `warehouse = 'volume-w5' and open_quantity > 0`;
  // The order of rule 43. Every one of these lines has a date, and no two orders were first confirmed at the same moment.
  const inTurn = `l.promised_on, o.first_confirmed_at, o.order_number, l.line_number`;

  return {
    stop: () => app.stop(),
    /** What the first `lines` lines wait for comes in, so that all of them can have it. */
    comesIn: (lines: number) => query(`
      update erp_stock_balance set on_hand = 150 where warehouse = 'volume-w5' and item in (
        select l.item from erp_sales_order_line l join erp_sales_order o on o.id = l.sales_order where l.${waits} order by ${inTurn} limit ${lines})`),
    /** One run that has up to 20 seconds, how long it took, and for how long any transaction was open meanwhile. In milliseconds. */
    async run() {
      let running = true;
      let longest = 0;
      const watched = (async () => {
        while (running) {
          const [{ open }] = await query<{ open: string }>(`
            select coalesce(max(extract(epoch from clock_timestamp() - xact_start)), 0) * 1000 as open from pg_stat_activity
            where datname = current_database() and pid <> pg_backend_pid() and backend_type = 'client backend' and state <> 'idle'`);
          longest = Math.max(longest, Number(open));
          await new Promise((done) => setTimeout(done, 50));
        }
      })();
      const start = performance.now();
      const answer = await users.sales.action('erp_sales_order', 'test_share_out', {});
      const took = performance.now() - start;
      running = false;
      await watched;
      expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
      return { took, longest };
    },
    /** How many lines have got what they wait for. They are the first in the order of rule 43, and none was written twice. */
    async served() {
      const lines = await query<{ id: string; reserved: string }>(`
        select l.id, l.reserved_quantity as reserved from erp_sales_order_line l join erp_sales_order o on o.id = l.sales_order where l.${waits} order by ${inTurn}`);
      expect(lines).toHaveLength(5_000);
      const count = lines.filter(({ reserved }) => Number(reserved) === 150).length;
      expect(lines.map(({ reserved }) => Number(reserved))).toEqual(lines.map((_, place) => (place < count ? 150 : 100)));
      const written = await query<{ times: string }>(`
        select count(*) as times from sys_audit_log where object_name = 'erp_sales_order_line' and action = 'update' and record_id like 'volume-ol%' group by record_id`);
      expect(written.map(({ times }) => Number(times))).toEqual(Array(count).fill(1));
      return count;
    },
  };
};
