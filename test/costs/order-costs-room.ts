import { expect } from 'vitest';
import config from '../fixtures/config';
import { day } from '../fixtures/stock-company';
import { issueRoom } from '../making/issues/issues';
import { jobsIn } from '../making/work-orders/jobs';
import { workshop, type BillOf } from '../making/workshop';
import { openCosting, type CostingJob } from './costing-room';

type Row = Record<string, any>;
const cents = (amount: number) => Math.round(amount * 100) / 100 + 0;
const dayText = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

/** The workshop with costs: *Cost (part 4C)* of docs/stages/04/examples.md. The bill of DESK is used without SCREW and GLUE there. */
export const DESK: BillOf = {
  item: 'DESK', makes: 1,
  lines: [{ item: 'TOP', quantity: 1, how_taken: 'when_reported' }, { item: 'LEG', quantity: 4, how_taken: 'when_reported' }],
  operations: [
    { operation_number: 10, name: 'Assemble', setup_minutes: 5, minutes: 12, reported: true, work_center: 'BENCH' },
    { operation_number: 20, name: 'Check', setup_minutes: 0, minutes: 3, reported: true, work_center: 'CHECK' },
  ],
};

const accounts = config.permissions!.find(({ name }) => name === 'erp_accounts')!;
/** Accounts of a company of its own, without *See and enter costs*. */
const own = { ...accounts, name: 'own_accounts', label: 'own_accounts', isDefault: false, systemPermissions: accounts.systemPermissions!.filter((held) => held !== 'erp_see_costs') };
const AMOUNTS = Object.values(config.objects!).flatMap(({ fields }) => Object.entries(fields)).filter(([, { type }]) => type === 'currency').map(([name]) => name);

export const openOrderCosts = async () => {
  const costs = await openCosting({ permissions: [...config.permissions!, own] } as object);
  const shop = { ...costs, ...workshop(costs) };
  const jobs = jobsIn(shop as never);
  const room = { ...shop, ...jobs, ...issueRoom(jobs) };
  const good = async (answer: ReturnType<typeof room.press>) => {
    const { ok, code, message, data } = await answer;
    expect(ok, `${code} ${message}`).toBe(true);
    return data?.result ?? data;
  };
  const run = async (job?: CostingJob) => expect(await costs.run(job)).toBeUndefined();
  const rates = async (rates: Record<string, number>) => {
    for (const [code, hourly_rate] of Object.entries(rates)) await costs.write('erp_work_center', { id: await room.workCenter(code), hourly_rate });
  };
  const receive = (date: string, item: string, quantity: number, unit_cost: number) => costs.receive('MAIN', [{ item, quantity, unit_cost }], { date });
  const leave = (date: string, item: string, quantity: number) => costs.issue('MAIN', [{ item, quantity }], { date });
  /** What was written about what a report made: `[kind, expected, quantity, amount]` for each kind, up to a day. */
  const rowsOf = async (report: string, on = day(0)) => {
    const ledger = (await costs.rows('erp_stock_ledger', { source_record: report, reason: 'made' })).map(({ id }) => id);
    return (await costs.rows('erp_value_ledger')).filter((row) => ledger.includes(row.stock_ledger) && dayText(row.value_date) <= on);
  };
  const added = (rows: Row[], kind: string, expected?: boolean) => cents(rows.filter((row) => row.kind === kind && (expected === undefined || Boolean(row.expected) === expected)).reduce((sum, { amount }) => sum + Number(amount), 0));
  /** The losses as they are now: what an order itself lost has a line for each day on which that changed. */
  const losses = async () => {
    const lines = new Map<string, Row>();
    for (const row of await costs.rows('erp_production_loss')) {
      const line = `${row.kind} ${row.source_record} ${row.stock_ledger}`;
      lines.set(line, { ...row, amount: cents(Number(row.amount) + Number(lines.get(line)?.amount ?? 0)) });
    }
    return [...lines.values()].filter(({ amount, kind }) => amount || kind === 'at_no_cost');
  };
  return {
    ...room, good, run, rates, receive, leave, rowsOf,
    /** Whoever holds no *See and enter costs* gets the rows of these objects as Accounts does, in the order of their default views, and no amount in them. */
    async amountsAreHidden(objects: [name: string, views: { list?: unknown }][]) {
      const email = 'own_accounts@example.com';
      (costs.tokens as Row)[email] = await costs.stack.signUp(email);
      const [{ id: user_id }] = await costs.rows('sys_user', { email });
      await costs.stack.seed('sys_user_permission_set', [{ user_id, permission_set: own.name }]);
      for (const [object, { list }] of objects) {
        // The page of a work order lists them in that order, and an order by a hidden field is refused.
        const sort = (list as { sort: { field: string; order: string }[] }).sort.map(({ field, order }) => (order === 'desc' ? `-${field}` : field)).join(',');
        const [all, some] = await Promise.all(['accounts', email].map(async (by) => {
          const answer = await costs.call(by as never, 'GET', `/data/${object}?sort=${sort}`);
          expect(answer).toMatchObject({ ok: true });
          return answer.data.records as Row[];
        }));
        const shown = (rows: Row[]) => rows.flatMap((row) => AMOUNTS.filter((field) => row[field] != null));
        expect(some!.map(({ id }) => id)).toEqual(all!.map(({ id }) => id));
        expect(shown(all!).length, object).toBeGreaterThan(0);
        expect(shown(some!), object).toEqual([]);
      }
    },
    /** What orders took the last pieces of, by day. */
    takenOff: async (item: string) => (await costs.rows('erp_production_loss', { kind: 'taken_off' })).filter((row) => costs.codeOf(row.item) === item).map((row) => [dayText(row.loss_date), Number(row.amount)]).sort(),
    /** What an order itself lost, by day. */
    lostOn: async (work_order: string) => (await costs.rows('erp_production_loss', { source_record: work_order })).map((row) => [dayText(row.loss_date), row.kind, Number(row.amount)]).sort(),
    /** Everything of the bill of DESK, with its rates, and MAIN full of what is needed. */
    async full() {
      await rates({ BENCH: 36, CHECK: 24 });
      await receive(day(-20), 'TOP', 1000, 20);
      await receive(day(-20), 'LEG', 1000, 2.5);
      await room.activeBill(DESK);
    },
    /** "Assemble 10 in 130 minutes" is `did(order, 10, 10, 130)`. Answers the report. */
    async did(work_order: string, number: number, good_quantity: number, minutes: number | null = null, others: Row = {}) {
      const operation = (await room.operation(work_order, number)).id;
      const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation, good_quantity, ...(minutes !== null && { minutes }), ...others });
      await good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
      await run();
      return id as string;
    },
    undo: async (report: string, report_date = day(0)) => {
      await good(room.press('erp_production_report', 'erp_reverse_production_report', report, 'production', { report_date }));
      await run();
    },
    finished: async (order: string) => {
      await room.finish(order, true);
      await run();
    },
    /** Of a report: expected material and work, and what a Finish added. */
    async valued(report: string, on?: string) {
      const rows = await rowsOf(report, on);
      return { material: [added(rows, 'material', true), added(rows, 'material', false)], work: [added(rows, 'work', true), added(rows, 'work', false)] };
    },
    costOf: async (work_order: string) => {
      const [cost] = await costs.rows('erp_work_order_cost', { work_order });
      return Object.fromEntries(['material', 'work', 'total', 'made_value', 'in_progress'].map((field) => [field, cost[field] === null || cost[field] === undefined ? null : cents(Number(cost[field]))]));
    },
    /** What is listed as lost: kind, amount, item, quantity. */
    lost: async () => (await losses()).map((row) => [row.kind, cents(Number(row.amount)), ...(row.item ? [costs.codeOf(row.item), row.quantity === null || row.quantity === undefined ? null : Number(row.quantity)] : [])]).sort(),
    async inStock(item: string) {
      const cost = (await costs.itemCosts()).get(item)!;
      return [Number(cost.quantity), cents(Number(cost.value))];
    },
    /** Every value of every day, by the ledger row and the kind. */
    async everything() {
      const sums = new Map<string, number>();
      for (const row of await costs.rows('erp_value_ledger')) {
        const key = `${row.stock_ledger} ${dayText(row.value_date)} ${row.kind}`;
        sums.set(key, cents((sums.get(key) ?? 0) + Number(row.amount)));
      }
      return { rows: Object.fromEntries([...sums].filter(([, amount]) => amount).sort()), lost: (await losses()).map(({ kind, amount, source_record, item, quantity }) => [kind, Number(amount), source_record, item ?? null, quantity === null ? null : Number(quantity)].join(' ')).sort() };
    },
    /** Runs it once, and answers what it failed with. */
    failing: (job?: CostingJob) => costs.run(job),
    /** What is worked out at once at the end of a test is dated its own day then. */
    forgetClosing: () => costs.remove('erp_accounts_closing'),
    /** What was ever made of what, by which the job knows what goes round and what rests on what. It stays from one test to the next. */
    forgetMadeFrom: () => costs.remove('erp_item_made_from'),
    /** As if the job had never been there, but for the expected cost, which depends on when it was. */
    async forget() {
      for (const kind of ['average', 'taken_off']) await costs.remove('erp_value_ledger', { kind });
      // What a Finish added stays while the order is open again.
      const finished = new Set((await costs.rows('erp_work_order')).filter(({ finished_on }) => finished_on).map(({ id }) => id));
      const reports = (await costs.rows('erp_production_report')).filter(({ work_order }) => finished.has(work_order)).map(({ id }) => id);
      for (const source_record of reports) await costs.remove('erp_value_ledger', { source_record, expected: false });
      await costs.remove('erp_production_loss');
      await costs.remove('erp_goods_without_cost');
      await costs.remove('erp_item_cost');
      for (const { id } of await costs.rows('erp_work_order_cost')) await costs.write('erp_work_order_cost', { id, looked_at: null });
    },
  };
};
