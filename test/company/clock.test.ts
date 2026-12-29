import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Answer, User } from '../kit/app';
import type { TestDatabase } from '../kit/database';
import { buildOnce, LOAD_CLOCK, openCompany, type Company, type Day } from './company';

/**
 * The whole test of the company rests on this: a server that lives on a day of the story (docs/company-test/design.md, *Days*). It is tried in a month before the real one and in one after it, because the
 * two go wrong in different ways, and the story itself, of March 2027, is the one today and the other some day.
 */
const PIECE = 'H87';
const PEOPLE = {
  masterData: 'erp_master_data', clerk: 'erp_stock_clerk', manager: 'erp_stock_manager', purchasing: 'erp_purchasing', production: 'erp_production', accountsManager: 'erp_accounts_manager',
};
type Person = keyof typeof PEOPLE;
const [HOUR, DAY] = [3_600_000, 86_400_000];
const dayOf = (moment: number | string | Date) => new Date(moment).toISOString().slice(0, 10);
const year = new Date().getUTCFullYear();

const seconds = (what: string, since: number) => console.log(`${what}: ${((performance.now() - since) / 1000).toFixed(1)} s`);

/** Every column of every table that shows the real day, the one before or the one after, as a day, inside a text or as a number of (milli)seconds, with one of its values. */
const columnsOnTheRealDay = async (database: TestDatabase) => {
  const tables = await database.query<{ name: string }>(`select quote_ident(tablename) as name from pg_tables where schemaname = 'public' order by 1`);
  expect(tables.length).toBeGreaterThan(150);
  const days = [-1, 0, 1].map((later) => dayOf(Date.now() + later * DAY)).join('|');
  const shown = `${days}|\\m${String(Date.now()).slice(0, 5)}(\\d{5}|\\d{8})\\M`;
  const found = await database.query<{ name: string; example: string }>(tables.map(({ name }) =>
    `select '${name}.' || field.key as name, min(field.value) as example from ${name} as record, jsonb_each_text(to_jsonb(record)) as field where field.value ~ '${shown}' group by field.key`).join(' union all '));
  return found.map(({ name, example }) => `${name}: ${example.slice(0, 200)}`);
};

/** The tables with a row that was changed last before the story began, or more than a minute later than now. The scan above does not see a moment that is wrong but not of the real day. */
const changedOutsideTheStory = async (database: TestDatabase, from: Date, now: Date) => {
  const until = new Date(+now + 60_000); // the jobs go on while this looks
  const tables = await database.query<{ name: string }>(`select quote_ident(table_name) as name from information_schema.columns
    where table_schema = 'public' and column_name = 'updated_at' and data_type = 'timestamp with time zone' order by 1`);
  expect(tables.length).toBeGreaterThan(150);
  return database.query(tables.map(({ name }) =>
    `select '${name}' as name, min(updated_at) as first, max(updated_at) as last from ${name} having min(updated_at) < '${from.toISOString()}' or max(updated_at) > '${until.toISOString()}'`).join(' union all '));
};

let built: Awaited<ReturnType<typeof buildOnce>>;
beforeAll(async () => {
  const began = performance.now();
  built = await buildOnce();
  seconds('Build', began);
});
afterAll(() => built?.remove());

it('the clock file moves every way to ask for the time, in a process, its threads and the processes it starts, and no timer', async () => {
  const asked = `({ now: Date.now(), made: +new Date(), text: Date.parse(Date()), kept: new Date(5).getTime(), parts: new Date(2020, 1, 29).getDate(), isDate: new Date() instanceof Date,
    own: +new (class extends Date {})(), same: new Date().constructor === Date })`;
  const script = `
    const { Worker } = require('node:worker_threads'), { execFileSync } = require('node:child_process');
    const began = performance.now();
    const thread = new Worker('require("node:worker_threads").parentPort.postMessage(${asked.replace(/\s+/g, ' ')})', { eval: true });
    thread.once('message', (thread) => setTimeout(() => console.log(JSON.stringify({ here: ${asked}, thread,
      child: JSON.parse(execFileSync(process.execPath, ['-p', 'JSON.stringify(${asked.replace(/\s+/g, ' ')})'], { encoding: 'utf8' })), waited: performance.now() - began })), 300));`;
  const movedBy = -400 * DAY;
  const { stdout } = await promisify(execFile)(process.execPath, ['-e', script], {
    env: { PATH: process.env.PATH, NODE_OPTIONS: LOAD_CLOCK, COMPANY_CLOCK_MOVED_BY: String(movedBy) },
  });
  const { waited, ...places } = JSON.parse(stdout);
  for (const [place, { now, made, text, own, ...others }] of Object.entries<Record<string, any>>(places)) {
    for (const [way, moment] of Object.entries({ now, made, text, own })) expect(Math.abs(moment - movedBy - Date.now()), `${place}, ${way}`).toBeLessThan(30_000);
    expect(others, place).toEqual({ kept: 5, parts: 29, isDate: true, same: true });
  }
  expect(Object.keys(places)).toEqual(['here', 'thread', 'child']);
  expect(waited).toBeGreaterThan(290);
  expect(waited).toBeLessThan(30_000);
});

describe.each([['before', year - 1], ['after', year + 1]])('in a March %s the real day', (_, ofYear) => {
  const FIRST = `${ofYear}-03-01`;
  const NEXT = `${ofYear}-03-03`;
  const LATER = `${ofYear}-03-15`;
  let company: Company<Person>;
  let day: Day<Person>;
  /** Since when this server runs, by its own clock. */
  let began: string;
  const ids = {} as Record<'main' | 'desk' | 'top' | 'holz' | 'opening', string>;

  const start = async (date: string) => {
    const since = performance.now();
    began = `${date}T09:00:00.000Z`;
    day = await company.start(built.artifact, began);
    seconds(`Start on ${date}, everybody signed in`, since);
  };
  beforeAll(async () => {
    company = await openCompany(PEOPLE);
    await start(FIRST);
  });
  afterAll(() => company?.close());

  const well = (answer: Answer) => {
    expect(answer, `${answer.code} ${answer.message}`).toMatchObject({ ok: true });
    return answer.data;
  };
  const press = async (by: User, object: string, action: string, id: string) => well(await by.action(object, action, {}, id));
  const only = async (sql: string) => {
    const rows = await company.database.query<Record<string, any>>(sql);
    expect(rows, sql).toHaveLength(1);
    return rows[0];
  };
  /** It was so on this server: not before it started, and not later than its clock says now. */
  const expectNow = (moment: unknown, what: string) => {
    const at = moment instanceof Date ? moment.toISOString() : String(moment);
    expect(at >= began && at <= day.now().toISOString(), `${what}: ${at}, not between ${began} and ${day.now().toISOString()}`).toBe(true);
  };
  const soon = <T>(look: () => Promise<T>) => vi.waitFor(look, { timeout: 40_000, interval: 300 });
  /** Saves a movement of goods that does not say its date, and posts it. */
  const moved = async (values: Record<string, unknown>, line: Record<string, unknown>, by = day.people.manager) => {
    const { id } = await by.create('erp_stock_movement', values);
    await by.create('erp_stock_movement_line', { stock_movement: id, ...line });
    await press(by, 'erp_stock_movement', 'erp_post_movement', id);
    return id;
  };
  const costOf = async (item: string) => only(`select quantity::float as quantity, value::float as value, cost_missing, valued_through from erp_item_cost where item = '${item}'`);
  const newestRun = () => only('select status, asked_by, asked_at, started_at, ended_at from erp_planning_run order by run_number desc limit 1');
  const jobRuns = () => company.database.query<Record<string, any>>(`select job_name, status, error, started_at, completed_at from sys_job_run where started_at >= '${began}'`);

  it('a document has the day of the story, and tomorrow is in the future', async () => {
    const { masterData, manager } = day.people;
    const { id: keeper } = await only(`select id from sys_user where email = 'manager@example.com'`);
    ids.main = (await masterData.create('erp_warehouse', { code: 'MAIN', name: 'Main Warehouse', keeper })).id;
    ids.desk = (await masterData.create('erp_item', { code: 'DESK', name: 'Desk', base_unit: PIECE, decimals: 0 })).id;
    ids.top = (await masterData.create('erp_item', { code: 'TOP', name: 'Top', base_unit: PIECE, decimals: 0 })).id;
    ids.holz = (await masterData.create('erp_supplier', { code: 'HOLZ', name: 'Holz', currency: 'EUR' })).id;

    ids.opening = await moved({ movement_type: 'receipt', reason: 'opening_stock', to_warehouse: ids.main }, { item: ids.desk, quantity: 10, unit_cost: 5 });
    const posted = await only(`select status, movement_date::text as date, created_at from erp_stock_movement where id = '${ids.opening}'`);
    expect(posted).toMatchObject({ status: 'posted', date: FIRST });
    expectNow(posted.created_at, 'made');
    const row = await only(`select ledger_date::text as date, posted_at from erp_stock_ledger where source_record = '${ids.opening}'`);
    expect(row.date).toBe(FIRST);
    expectNow(row.posted_at, 'posted');

    const { id } = await manager.create('erp_stock_movement', { movement_type: 'receipt', reason: 'found', to_warehouse: ids.main, movement_date: dayOf(Date.parse(FIRST) + DAY) });
    await manager.create('erp_stock_movement_line', { stock_movement: id, item: ids.desk, quantity: 1, unit_cost: 5 });
    expect(await manager.action('erp_stock_movement', 'erp_post_movement', {}, id)).toMatchObject({ ok: false, code: 'DATE_IN_FUTURE' });
  });

  it('what was bought in euros before the company chose its own currency has a purchase order and a receipt of that day', async () => {
    const { purchasing, clerk } = day.people;
    const order = await purchasing.create('erp_purchase_order', { supplier: ids.holz, warehouse: ids.main });
    const { id: line } = await purchasing.create('erp_purchase_order_line', { purchase_order: order.id, item: ids.top, quantity: 10, price: 8 });
    await press(purchasing, 'erp_purchase_order', 'erp_confirm_purchase_order', order.id);
    const receipt = await clerk.create('erp_purchase_receipt', { supplier: ids.holz, warehouse: ids.main });
    await clerk.create('erp_purchase_receipt_line', { purchase_receipt: receipt.id, order_line: line, quantity: 10 });
    await press(clerk, 'erp_purchase_receipt', 'erp_post_receipt', receipt.id);
    expect(await only(`select o.order_date::text as ordered, r.receipt_date::text as received from erp_purchase_order o, erp_purchase_receipt r`)).toEqual({ ordered: FIRST, received: FIRST });
    expect(await day.owner.call('PUT', '/../settings/localization', { currency: 'USD' })).toMatchObject({ ok: true }); // outside /api/v1
  });

  it('a job has it too, on its own thread: it values what was posted, and asks for the plan of the night within seconds', async () => {
    await soon(async () => {
      const cost = await costOf(ids.desk);
      expect(cost).toMatchObject({ quantity: 10, value: 50 });
      expectNow(cost.valued_through, 'valued'); // from the clock of the thread
      expect(await costOf(ids.top)).toMatchObject({ quantity: 10, cost_missing: true, valued_through: null }); // it waits for an exchange rate
    });
    const [{ id: settings }] = await company.database.query<{ id: string }>('select id from erp_settings');
    well(await day.people.masterData.call('PATCH', `/data/erp_settings/${settings}`, { main_warehouse: ids.main }));
    expect(await company.database.query('select id from erp_planning_run')).toEqual([]);
    well(await day.people.masterData.call('PATCH', `/data/erp_item/${ids.top}`, { planned_by: 'need', get_it_by: 'buying' }));
    const since = performance.now();
    await soon(async () => {
      const run = await newestRun();
      expect(run).toMatchObject({ status: 'done', asked_by: null });
      for (const moment of ['asked_at', 'started_at', 'ended_at']) expectNow(run[moment], moment);
    });
    seconds('The plan of the night, from the first item planned by need', since);
    // Otherwise a job would run on the thread of the server, and this would say nothing about the clock of another one.
    expect(company.serverLog()).not.toContain("on the server's own thread");
  });

  it('nothing in the database shows the real day', async () => {
    await soon(async () => expect((await jobRuns()).filter(({ status }) => status === 'success').length).toBeGreaterThan(14)); // each of the seven twice
    expect(await columnsOnTheRealDay(company.database)).toEqual([]);
    expect(await changedOutsideTheStory(company.database, new Date(`${FIRST}T09:00:00Z`), day.now())).toEqual([]);
  });

  it('on the next day of the story a new server has the data, whoever was signed in still is, and the night has asked for its plan', async () => {
    const before = day;
    const since = performance.now();
    await company.stop();
    seconds('Stop', since);
    await start(NEXT);
    seconds('Restart in all', since);
    expect(await only('select status, movement_date::text as date from erp_stock_movement where status = \'posted\'')).toEqual({ status: 'posted', date: FIRST });
    // Two days old, and a session lasts seven.
    const still = well(await before.people.clerk.at(day.origin).call('GET', '/auth/get-session'));
    expect(still.user.email).toBe('clerk@example.com');
    await soon(async () => {
      const run = await newestRun();
      expect(run).toMatchObject({ status: 'done', asked_by: null });
      expectNow(run.asked_at, 'asked');
    });
  });

  it('people go on where they stopped, and the costing job values what they post', async () => {
    const issue = await moved({ movement_type: 'issue', reason: 'own_use', from_warehouse: ids.main }, { item: ids.desk, quantity: 4 }, day.people.clerk);
    expect(await only(`select movement_date::text as date from erp_stock_movement where id = '${issue}'`)).toEqual({ date: NEXT });
    const { posted_at } = await only(`select posted_at from erp_stock_ledger where source_record = '${issue}'`);
    expectNow(posted_at, 'posted');
    await soon(async () => {
      const cost = await costOf(ids.desk);
      expect(cost).toMatchObject({ quantity: 6, value: 30 });
      expect(cost.valued_through > posted_at).toBe(true);
    });
    // The rows that the job has written are dated by the day of the goods and by the moment of the job.
    for (const { date, posted_at: at } of await company.database.query<any>(`select value_date::text as date, posted_at from erp_value_ledger where kind = 'average' and source_record = '${issue}'`)) {
      expect(date).toBe(NEXT);
      expectNow(at, 'valued');
    }
  });

  it('the item that waited for an exchange rate has its cost once there is one', async () => {
    // One dollar buys 0.80 euros: 10 pieces at 8.00 EUR are 100.00 USD.
    await day.people.accountsManager.create('sys_exchange_rate', { currency: 'EUR', rate: 0.8, effective_date: NEXT });
    await soon(async () => expect(await costOf(ids.top)).toMatchObject({ quantity: 10, value: 100, cost_missing: false }));
  });

  it('two weeks later the old sessions have ended, and everybody signs in anew', async () => {
    const before = day;
    await company.stop();
    await start(LATER);
    expect((await before.people.clerk.at(day.origin).call('GET', '/data/erp_stock_balance')).status).toBe(401);
    const { data } = await day.people.clerk.call('GET', '/data/erp_stock_balance');
    expect(data.records.map((row: any) => [row.item_code, Number(row.on_hand)]).sort()).toEqual([['DESK', 6], ['TOP', 10]]);
  });

  it('no job has failed, and still nothing shows the real day', async () => {
    await soon(async () => expect((await jobRuns()).filter(({ status }) => status === 'success').length).toBeGreaterThan(14));
    expect((await company.database.query<any>(`select job_name, error from sys_job_run where status not in ('success', 'running')`))).toEqual([]);
    expect(await columnsOnTheRealDay(company.database)).toEqual([]);
    expect(await changedOutsideTheStory(company.database, new Date(`${FIRST}T09:00:00Z`), day.now())).toEqual([]);
    await company.stop();
  });
});
