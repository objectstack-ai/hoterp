import { Pool, types } from 'pg';
import { expect } from 'vitest';
import * as objects from '../../src/objects';
import { checkedLongAhead, type Company as Goods, type Role } from '../fixtures/stock-company';
import { PERMISSION_SETS } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { issuesIn } from '../making/issues/issues';
import { jobsIn } from '../making/work-orders/jobs';
import { workshop } from '../making/workshop';
import { stockroom } from '../movements/stockroom';
import type { Stage } from '../movements/storyteller';
import { openCompany } from './company';
import { buttonOf } from './story-jobs';

type Row = Record<string, any>;
type Where = Record<string, unknown>;
/** Who reports work, by the names of the second calculation. */
export const REPORTERS = ['Ann', 'Ben', 'Cid'] as const;
const PEOPLE = { ...PERMISSION_SETS, employee2: undefined, Ann: undefined, Ben: undefined, Cid: undefined };
type Person = keyof typeof PEOPLE;

/** The numbers that the platform gives the rows of an object: how each is written, by its field. */
const NUMBERS = new Map(Object.values(objects).map(({ name, fields }) => [
  name as string,
  Object.entries(fields as Record<string, { type: string; autonumberFormat?: string }>).flatMap(([field, { type, autonumberFormat }]) => (type === 'autonumber' ? [[field, autonumberFormat!] as const] : [])),
]));

const quoted = (name: string) => `"${name.replaceAll('"', '')}"`;

/**
 * An empty company in the built app on PostgreSQL, with the hands of the rooms in which the other random stories are told, so that their steps and their comparisons are used as they are. Everything is asked of the
 * server over HTTP, by whoever's work it is, and read by the administrator. What those stories write beneath the app (`Stage['room']['stack']`) is written into the database here.
 */
export const openStoryRoom = async (artifact: string) => {
  const company = await openCompany<Person>(PEOPLE);
  const pool = new Pool({ connectionString: company.database.url, max: 2, types: { getTypeParser: (oid: number, format?: any) => (oid === types.builtins.NUMERIC ? Number : types.getTypeParser(oid, format)) } as any });
  // The server that holds the database ends its connections when the company is closed.
  pool.on('error', () => undefined);
  const close = async () => {
    await pool.end().catch(() => undefined);
    await company.close();
  };
  try {
    // The real clock: the server begins now.
    const { owner, people } = await company.start(artifact, new Date().toISOString());
    await checkedLongAhead(company.database.query);
    const users: Record<string, User> = { ...people, 'employee 2': people.employee2 };

    /** Up to 500 records come at once. */
    const rows = async (object: string, where: Where = {}): Promise<Row[]> => {
      // An inbox is only for the one whose it is.
      if (object === 'sys_inbox_message') return (await pool.query('select * from sys_inbox_message')).rows;
      const all: Row[] = [];
      for (;;) {
        const { ok, message, data } = await owner.call('GET', `/data/${object}?limit=500&offset=${all.length}&sort=id&filter=${encodeURIComponent(JSON.stringify(where))}`);
        if (!ok) expect.fail(`read ${object}: ${message}`);
        all.push(...data.records);
        if (data.records.length < 500) return all;
      }
    };
    const call = (as: Role | User, method: string, path: string, body?: unknown): Promise<Answer> => (typeof as === 'string' ? users[as] ?? expect.fail(`Nobody is called ${as}`) : as).call(method, path, body);
    // Not even an administrator sees prices and costs without a set that has them. Whoever reads here to compare sees everything.
    const [{ id: reader }] = await rows('sys_user', { email: owner.email });
    for (const permission_set of new Set(Object.values(PERMISSION_SETS))) {
      if (!permission_set) continue;
      const given = await owner.call('POST', '/data/sys_user_permission_set', { user_id: reader, permission_set, valid_until: '2099-12-31T00:00:00Z', reason: 'Reads what is compared' });
      if (!given.ok) expect.fail(`${permission_set}: ${given.message}`);
    }

    // ---- What the other stories do beneath the app ----

    const sql = async (text: string, values: unknown[] = []): Promise<Row[]> => (await pool.query(text, values)).rows;
    const condition = (where: Where, values: unknown[]) => Object.entries(where).map(([field, value]) => {
      if (value === null) return `${quoted(field)} is null`;
      if (typeof value === 'object') {
        const [[operator, than]] = Object.entries(value as object);
        if (operator !== '$ne' || (than !== null && than !== '')) throw new Error(`Not known here: ${JSON.stringify(where)}`);
        return `${quoted(field)} is not null`;
      }
      return `${quoted(field)} = $${values.push(value)}`;
    }).join(' and ') || 'true';
    const engine = {
      async update(object: string, { id, ...change }: Row, { where }: { where?: Where } = {}) {
        const values: unknown[] = [];
        const set = Object.entries(change).map(([field, value]) => `${quoted(field)} = $${values.push(value)}`).join(', ');
        await sql(`update ${quoted(object)} set ${set} where ${condition(where ?? { id }, values)}`, values);
      },
      async delete(object: string, { where }: { where: Where }) {
        // Whoever gets the same set again keeps it, see `give`.
        if (object === 'sys_user_permission_set') return;
        const values: unknown[] = [];
        await sql(`delete from ${quoted(object)} where ${condition(where, values)}`, values);
      },
      /** Empties the recycle bin of an object. */
      empty: (object: string) => sql('delete from sys_recycle_bin where object_name = $1', [object]),
    };

    /** The set that somebody of the workshop holds now, as the administrator gives and takes it. */
    const holds = new Map<string, string>();
    const give = async ({ user_id, permission_set }: Row) => {
      if (holds.get(user_id) === permission_set) return;
      for (const { id } of await rows('sys_user_permission_set', { user_id })) expect(await owner.call('DELETE', `/data/sys_user_permission_set/${id}`)).toMatchObject({ ok: true });
      const given = await owner.call('POST', '/data/sys_user_permission_set', { user_id, permission_set, valid_until: '2099-12-31T00:00:00Z', reason: 'The story says so' });
      expect(given, given.message).toMatchObject({ ok: true });
      holds.set(user_id, permission_set);
    };
    let numbersGiven = 0;
    /** Rows that nobody can enter. What one does not say is as on another row of the object: who made it and when. Its number has a T, so that the platform never gives the same one. */
    const seed = async (object: string, all: Row[]) => {
      const made: Row[] = [];
      for (const values of all) {
        if (object === 'sys_user_permission_set') {
          await give(values);
          continue;
        }
        const [like] = await sql(`select * from ${quoted(object)} limit 1`);
        if (!like) throw new Error(`There is no ${object} to write another one like it`);
        const kept = Object.fromEntries(Object.entries(like).filter(([field]) => /^(organization_id|created_|updated_|owner_id)/.test(field)));
        const unticked = Object.fromEntries(Object.entries(like).filter(([, value]) => typeof value === 'boolean').map(([field]) => [field, false]));
        const numbered = Object.fromEntries((NUMBERS.get(object) ?? []).map(([field, format]) => [field, format.replace(/\{0+\}/, () => `T${String(++numbersGiven).padStart(5, '0')}`)]));
        const row: Row = { ...unticked, ...kept, ...numbered, id: crypto.randomUUID(), ...values };
        const unknown = Object.keys(row).filter((field) => !(field in like));
        if (unknown.length) throw new Error(`${object} has no ${unknown.join(', ')}`);
        const fields = Object.keys(row);
        made.push((await sql(`insert into ${quoted(object)} (${fields.map(quoted).join(', ')}) values (${fields.map((_, i) => `$${i + 1}`).join(', ')}) returning *`, fields.map((field) => row[field])))[0]);
      }
      return made;
    };
    /** Runs one of the jobs that a story tells of, to its end. */
    const run = async (job: string) => {
      const { ok, code, message } = await owner.call('POST', `/actions/erp_item/${buttonOf(job)}`, { params: {} });
      if (!ok) expect.fail(`${job}: ${code} ${message}`);
    };
    const stack = {
      kernel: { getService: (name: string) => (name === 'job' ? { trigger: run } : engine) },
      seed,
      signIn: async () => '',
      raw: (path: string, { method, body }: { method: string; body: string }) => owner.call(method, `/..${path.replace(/^\/api/, '')}`, JSON.parse(body)),
    };

    const none = { items: {}, warehouses: {}, customers: {}, suppliers: {} } as unknown as Goods;
    const store = { ...stockroom(none, call as any, rows as any), stack, tokens: Object.fromEntries(Object.keys(users).map((name) => [name, name])) };
    const shop = { ...store, ...workshop(store as any) };
    return {
      database: company.database, serverLog: company.serverLog, owner, users, rows, call, run, sql, close,
      /** Where `draft` and `post` are about stock movements. */
      store: shop as unknown as Stage['room'],
      /** The same company, for work orders and issues. */
      room: issuesIn(jobsIn(shop as any)),
    };
  } catch (error) {
    await close().catch(() => undefined);
    throw error;
  }
};
export type StoryRoom = Awaited<ReturnType<typeof openStoryRoom>>;
