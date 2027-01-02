import assert from 'node:assert/strict';
import config from '../fixtures/config';
import { countroom } from '../counts/countroom';
import { openCosts } from './costs-office';

/** What the clock starts. */
export type CostingJob = 'erp_work_out_costs' | 'erp_work_out_costs_again' | 'erp_fill_in_to_bill' | typeof IN_PARTS | typeof NO_TIME | typeof NO_TURN | typeof ONE_TURN | typeof OTHERS_FIRST | typeof NIGHT_WITHOUT_TURN | typeof NEVER_A_TURN;
/** The first of them, which works an item and its margins out in parts as soon as it has three rows: otherwise only one with thousands is (src/logic/costs/average.ts and margins.ts). */
export const IN_PARTS = 'costs_in_parts';
const MARGINS_IN_PARTS = 'margins_in_parts';
const inParts = (name: string, of: string, rows: RegExp, few: string) => {
  const { body, ...job } = config.jobs!.find((one) => one.name === of)! as { body?: { source: string } };
  const source = body!.source.replace(rows, few);
  assert.equal(source.length, body!.source.length - 2);
  return { ...job, name, body: { ...body, source } } as unknown as NonNullable<typeof config.jobs>[number];
};
/** The run of the night, with no time left when it begins. */
export const NO_TIME = 'costs_of_a_full_night';
const withoutTime = () => {
  const { body, ...job } = config.jobs!.find(({ name }) => name === 'erp_work_out_costs_again')! as { body?: { source: string } };
  const source = body!.source.replace(/until = Date\.now\(\) \+ 8 \* MINUTE\d*;/, 'until = Date.now() - 1;');
  assert.notEqual(source, body!.source);
  return { ...job, name: NO_TIME, body: { ...body, source } } as unknown as NonNullable<typeof config.jobs>[number];
};
/** The run of every ten minutes, whose time is over as soon as the first item was valued for the turns of its orders. */
export const NO_TURN = 'costs_without_time_for_a_turn';
/** And the one whose time is over after the first turn. */
export const ONE_TURN = 'costs_with_time_for_one_turn';
/** One of which an order that takes no turn took all the time. */
export const OTHERS_FIRST = 'costs_with_time_for_others_only';
/** And the run of the night, whose time is over as soon as the first item was valued for the turns. */
export const NIGHT_WITHOUT_TURN = 'costs_of_a_night_without_time_for_a_turn';
/** One that does all that comes before the first turn, and has no time for that. */
export const NEVER_A_TURN = 'costs_with_time_for_all_but_turns';
const timeIsUpWhen = (name: string, condition: string, of = 'erp_work_out_costs') => {
  const { body, ...job } = config.jobs!.find((one) => one.name === of)! as { body?: { source: string } };
  const source = body!.source.replace(/Date\.now\(\) > until(\) return timeIsUp\(\))/, `${condition}$1`);
  assert.notEqual(source, body!.source);
  return { ...job, name, body: { ...body, source } } as unknown as NonNullable<typeof config.jobs>[number];
};

/** The room of costs with its jobs, in this process. Only the test starts one: the clock would do it a second time. */
export const openCosting = async (app: { data?: unknown[] } = {}) => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  const jobs = [...config.jobs!, inParts(IN_PARTS, 'erp_work_out_costs', /ROWS_AT_ONCE = 5e3;/, 'ROWS_AT_ONCE = 2;'), inParts(MARGINS_IN_PARTS, 'erp_work_out_margins', /NEW_AT_ONCE = 2e3;/, 'NEW_AT_ONCE = 2;'), withoutTime(), timeIsUpWhen(NO_TURN, 'due.for_now.size'), timeIsUpWhen(ONE_TURN, 'got_on'), timeIsUpWhen(OTHERS_FIRST, 'others_did'), timeIsUpWhen(NEVER_A_TURN, 'level % 1 === 0.5'), timeIsUpWhen(NIGHT_WITHOUT_TURN, 'due.for_now.size', 'erp_work_out_costs_again')].map((job) => ({ ...job, schedule: { type: 'cron', expression: '0 0 29 2 *' } }));
  const costs = await openCosts({ ...config, ...app, jobs } as typeof config);
  const room = { ...costs, ...countroom(costs), addMovementLine: costs.addLine }; // `addLine` is that of a count
  const job = costs.stack.kernel.getService<any>('job');
  const day = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
  return {
    ...room,
    /** Runs it once, and the margins after it as the clock does, and answers what failed first. */
    async run(name: CostingJob = 'erp_work_out_costs') {
      const once = async (one: string) => {
        await job.trigger(one).catch(() => undefined);
        const last = (await job.getExecutions(one)).at(-1); // not by the time of its start: a test can have moved the clock
        return last.error as string | undefined;
      };
      const failed = await once(name);
      if (name === 'erp_fill_in_to_bill' || name === NO_TIME) return failed;
      const night = name === 'erp_work_out_costs_again' || name === NIGHT_WITHOUT_TURN;
      return failed ?? (await once(name === IN_PARTS ? MARGINS_IN_PARTS : night ? 'erp_work_out_margins_again' : 'erp_work_out_margins'));
    },
    /** As if everything had been posted, and whatever is valued been valued, so many minutes ago. */
    async earlier(minutes: number) {
      for (const [object, field] of [['erp_stock_ledger', 'posted_at'], ['erp_value_ledger', 'posted_at'], ['erp_item_cost', 'valued_through'], ['erp_item_cost', 'looked_at'], ['erp_item_cost', 'orders_from'], ['erp_item_cost', 'margins_from'], ['erp_work_order_cost', 'looked_at'],
        ['erp_production_report', 'posted_at'], ['erp_material_issue', 'posted_at']] as const)
        for (const row of await room.rows(object)) if (row[field]) await room.write(object, { id: row.id, [field]: new Date(Number(new Date(row[field])) - minutes * 60_000).toISOString() });
    },
    /** What each item costs, by its code. */
    itemCosts: async () => new Map((await room.rows('erp_item_cost')).map((row) => [room.codeOf(row.item), row])),
    /** What the goods of a document are worth on a day, all value rows added up: of its first line, or of another. */
    async worth(document: string, on: string, line = 1) {
      const [ledger] = await room.rows('erp_stock_ledger', { source_record: document, source_line_number: line });
      const rows = (await room.rows('erp_value_ledger', { stock_ledger: ledger.id })).filter((row) => day(row.value_date) <= on);
      return Math.round(rows.reduce((sum, { amount }) => sum + Number(amount), 0) * 100) / 100;
    },
  };
};
export type Costingroom = Awaited<ReturnType<typeof openCosting>>;
