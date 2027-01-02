import { expect } from 'vitest';
import type { Answer } from '../kit/app';
import { PEOPLE, type Person } from './company-data';
import { openCompany, type Built, type Company, type Day } from './company';

export type Row = Record<string, any>;
type Values = Record<string, unknown>;

/** What only jobs write, or write too. They run beside whoever is refused, so they say nothing about what a refusal has changed. */
const WRITTEN_BY_JOBS = ['erp_plan', 'erp_plan_item', 'erp_plan_late_line', 'erp_plan_message', 'erp_planning_run', 'erp_suggestion', 'erp_item_cost', 'erp_goods_without_cost', 'erp_value_ledger', 'erp_sales_margin', 'erp_job_turn', 'erp_work_order_cost', 'erp_outside_cost', 'erp_production_loss', 'erp_item_made_from',
  'erp_check', 'erp_difference', 'erp_check_notice', 'erp_stock_open', 'erp_accounts_open'];
const FIELDS_OF_JOBS = ['updated_at', 'reserved_quantity'];
/**
 * What says that somebody lacks the right: the platform's word where the whole button is not theirs, and the app's where the button is, but not for a delivery with goods. Whether somebody has a button whose window shows a field
 * which they may not read is not even said: to them there is no such action. ⚠ A misspelt one answers the same, so somebody else presses it with success right after.
 */
const MISSING_RIGHT = { PERMISSION_DENIED: 403, GOODS_ON_DELIVERY: 403, RESOURCE_NOT_FOUND: 404 };
export type MissingRight = keyof typeof MISSING_RIGHT;

const explain = ({ status, code, message }: Answer) => `${status} ${code} ${message}`;
/** A number of decimals as a number: some come as text. Nothing stays nothing. */
export const number = (value: unknown) => (value == null || value === '' ? null : Number(value));
export const dayOf = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
export const sum = (numbers: number[]) => Math.round(numbers.reduce((all, one) => all + one, 0) * 1e5) / 1e5 + 0;

/**
 * The month of the company: the day it is, the people of that day, and the records by the names that the story and the steps give them, such as `SO-1`. Everything goes over HTTP, as the person who is named, by the
 * button or the save that their screen uses.
 */
export const month = (company: Company<Person>) => {
  const ids: Record<string, string> = {};
  let day: Day<Person> | undefined;
  let began = '';
  const now = () => day!.now().toISOString();

  const theMonth = {
    company,
    /** The records by name. Another server, and another version of the app, goes on with them. */
    ids,
    get day() {
      return day ?? expect.fail('No day has begun.');
    },
    /** The id of a record that has a name. */
    of: (name: string) => ids[name] ?? expect.fail(`Nothing is called ${name}`),
    know: (name: string, id: string) => (ids[name] = id),

    /** Starts the server at a moment and signs everybody in. The server of the day before is stopped. */
    async begin(built: Built, moment: string) {
      await company.stop();
      began = new Date(moment).toISOString();
      day = await company.start(built, began);
    },
    /** The plan of the night of today. It is asked for once an item is planned by need, and soon after every start, because it is past two. */
    async planOfTheNight() {
      await theMonth.soon('the plan of the night', async () => {
        const [run] = await company.database.query<Row>('select status, why_it_failed, asked_by, asked_at from erp_planning_run order by run_number desc limit 1');
        expect(run).toMatchObject({ status: 'done', asked_by: null });
        expect(new Date(run.asked_at).toISOString() >= began).toBe(true);
      });
    },
    /** Looks until it is so, for what a job brings about. */
    soon: async <T>(what: string, look: () => Promise<T>): Promise<T> => {
      // ⛔ Not `vi.waitFor`: layer 4 runs in Playwright, where Vitest has nothing but `expect`.
      for (const deadline = Date.now() + 60_000; ; await new Promise((done) => setTimeout(done, 250))) {
        try {
          return await look();
        } catch (error) {
          if (Date.now() < deadline) continue;
          if (error instanceof Error) error.message = `Within a minute not so: ${what}. ${error.message}`;
          throw error;
        }
      }
    },
    /** A run of these jobs that began after everything that has been done until now has ended well. So what they write is there, and what is not right then will not become so by waiting. */
    async jobsHaveRun(...jobs: string[]) {
      const since = now();
      await theMonth.soon(`${jobs.join(', ')} ran`, async () => {
        const runs = await company.database.query<{ job_name: string }>(
          `select distinct job_name from sys_job_run where status = 'success' and started_at >= '${since}' and job_name in (${jobs.map((job) => `'${job}'`).join(', ')})`);
        expect(runs.map(({ job_name }) => job_name).sort()).toEqual([...jobs].sort());
      });
    },
    costsAreWorkedOut: () => theMonth.jobsHaveRun('erp_work_out_costs'),
    /** *Check Now*, which has to be done before stock is closed: nothing that is kept differs from the ledgers. `press` is how it is pressed, and answers the number of the check. */
    async nothingDiffers(press = async () => (await theMonth.press('stockManager', 'erp_stock_closing', 'erp_check_before_closing')).check as string) {
      const check_number = await press();
      const check = await theMonth.soon(`${check_number} is done`, async () => {
        const row = await theMonth.only('stockManager', 'erp_check', { check_number });
        expect(row.status).toBe('done');
        return row;
      });
      expect(check.looked, 'numbers looked at').toBeGreaterThan(100);
      expect(await company.database.query('select kind, record_name, kept, worked_out from erp_difference'), 'differences that a check found in the whole month').toEqual([]);
    },

    /** Presses a button, and answers what Post, Finish and the others answered. */
    tried: (by: Person, object: string, action: string, name?: string, params: Values = {}): Promise<Answer> => theMonth.day.people[by].action(object, action, params, name === undefined ? undefined : ids[name] ?? name),
    async press(by: Person, object: string, action: string, name?: string, params: Values = {}): Promise<Row> {
      const answer = await theMonth.tried(by, object, action, name, params);
      if (!answer.ok) expect.fail(`${by} pressed ${action}: ${explain(answer)}`);
      return answer.data;
    },
    /** The same for ticked rows of a list. */
    pressTicked: (by: Person, object: string, action: string, names: string[], params: Values = {}) => theMonth.press(by, object, action, undefined, { ...params, _selectedIds: names.map((name) => ids[name] ?? name) }),
    /** Enters a record, which has this name from then on. */
    async enter(name: string, by: Person, object: string, values: Values): Promise<Row> {
      const record = await theMonth.day.people[by].create(object, values).catch((error: Error) => expect.fail(`${name}, by ${by}: ${error.message}`));
      ids[name] = record.id;
      return record;
    },
    async change(by: Person, object: string, name: string, values: Values) {
      const answer = await theMonth.day.people[by].call('PATCH', `/data/${object}/${ids[name] ?? name}`, values);
      if (!answer.ok) expect.fail(`${by} changed ${name}: ${explain(answer)}`);
    },

    /** The records of a list, as this person sees them. */
    async rows(by: Person, object: string, where: Values = {}): Promise<Row[]> {
      const answer = await theMonth.day.people[by].call('GET', `/data/${object}?limit=500&filter=${encodeURIComponent(JSON.stringify(where))}`);
      if (!answer.ok) expect.fail(`${by} read ${object}: ${explain(answer)}`);
      return answer.data.records;
    },
    async only(by: Person, object: string, where: Values = {}): Promise<Row> {
      const rows = await theMonth.rows(by, object, where);
      expect(rows, `${object} ${JSON.stringify(where)}`).toHaveLength(1);
      return rows[0];
    },
    /** A record that has a name. */
    one: (by: Person, object: string, name: string) => theMonth.only(by, object, { id: theMonth.of(name) }),
    /** The lines of a document in their order. */
    lines: async (by: Person, document: string, name: string, kind = 'line') =>
      (await theMonth.rows(by, `${document}_${kind}`, { [document.slice('erp_'.length)]: ids[name] ?? name })).sort((a, b) => (a.line_number ?? a.operation_number ?? a.position) - (b.line_number ?? b.operation_number ?? b.position)),
    /** What a report says, asked for as its page asks. */
    ask: (by: Person, datasetName: string, selection: Values) => theMonth.day.people[by].call('POST', '/analytics/dataset/query', { datasetName, selection }),

    /** Of each document, ledger and balance everything, but for what the jobs write. */
    async everything() {
      const tables = await company.database.query<{ name: string }>(`select tablename as name from pg_tables where schemaname = 'public' and tablename like 'erp\\_%' order by 1`);
      const looked = tables.filter(({ name }) => !WRITTEN_BY_JOBS.includes(name));
      expect(looked.length).toBeGreaterThan(80);
      const without = FIELDS_OF_JOBS.map((field) => ` - '${field}'`).join('');
      const rows = await company.database.query<{ name: string; count: string; content: string }>(looked.map(({ name }) =>
        `select '${name}' as name, count(*)::text as count, md5(coalesce(string_agg((to_jsonb(r)${without})::text, '|' order by r.id::text), '')) as content from "${name}" r`).join(' union all '));
      return Object.fromEntries(rows.map(({ name, count, content }) => [name, `${count} ${content}`]));
    },
    /** Somebody without the right tries it: the answer says that the right is missing, and nothing has changed. */
    async mayNot(by: Person, code: MissingRight, what: () => Promise<Answer>) {
      const before = await theMonth.everything();
      const answer = await what();
      expect({ ok: answer.ok, status: answer.status, code: answer.code }, `${by}: ${explain(answer)}`).toEqual({ ok: false, status: MISSING_RIGHT[code], code });
      expect(await theMonth.everything(), `what changed when ${by} was refused`).toEqual(before);
    },
    /** Whoever may do it is refused by a rule: the code and, where the rule has several, the sentence. */
    async refused(code: string, message: RegExp, what: Promise<Answer>) {
      const answer = await what;
      expect({ ok: answer.ok, code: answer.code }, explain(answer)).toEqual({ ok: false, code });
      expect(answer.message).toMatch(message);
    },
  };
  return theMonth;
};
export type Month = ReturnType<typeof month>;
/** An empty company with the people of the story. */
export const openMonth = async () => month(await openCompany(PEOPLE));
