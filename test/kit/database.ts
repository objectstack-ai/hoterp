import { randomBytes } from 'node:crypto';
import { Client, types } from 'pg';
import type { startCleanup } from './cleanup';

/** A PostgreSQL server the tests may create databases on. */
export const serverUrl = () => {
  const url = process.env.TEST_POSTGRES_URL;
  if (!url) {
    throw new Error('Set TEST_POSTGRES_URL to a PostgreSQL server the tests may create databases on. test/kit/README.md shows one command that starts one.');
  }
  return url;
};

/** A database of its own for one started app, so that test files never see each other's rows. Empty, or a copy of another one that nobody is connected to. */
export interface TestDatabase {
  url: string;
  query<Row>(sql: string): Promise<Row[]>;
  /** What is written in here becomes visible all at once, in one transaction. ⛔ For whatever is loaded in several steps beside a running app: a job that comes between two of them works out what the next one brings. */
  atOnce(write: (database: Pick<TestDatabase, 'query'>) => Promise<void>): Promise<void>;
}

const connected = async <T>(url: string, work: (client: Client) => Promise<T>): Promise<T> => {
  const client = new Client({
    connectionString: url,
    // Decimals stay text: a JavaScript number would round them before a test compares them.
    types: { getTypeParser: (oid, format) => (oid === types.builtins.NUMERIC ? (value: string) => value : types.getTypeParser(oid, format)) },
  });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
};
const run = <Row>(url: string, sql: string) => connected(url, async (client) => (await client.query(sql)).rows as Row[]);

export const createDatabase = async (cleanup: ReturnType<typeof startCleanup>, copyOf?: string): Promise<TestDatabase> => {
  const name = `hoterp_test_${randomBytes(6).toString('hex')}`;
  const url = new URL(serverUrl());
  cleanup.add('database', { server: url.href, name });
  // It sorts text like the databases of most customers, "a" before "B". A server set up otherwise would hide what goes wrong there.
  await run(url.href, `create database ${name} ${copyOf ? `template ${copyOf}` : "template template0 locale_provider icu icu_locale 'en-US'"}`);
  const own = new URL(url);
  own.pathname = `/${name}`;
  return {
    url: own.href,
    query: (sql) => run(own.href, sql),
    // A connection that ends without its commit leaves nothing behind.
    atOnce: (write) => connected(own.href, async (client) => {
      await client.query('begin');
      await write({ query: async <Row>(sql: string) => (await client.query(sql)).rows as Row[] });
      await client.query('commit');
    }),
  };
};

/** Keeps a copy under a name, instead of the one that had it. Nobody may be connected, and nothing removes it by itself. */
export const copyDatabase = async (database: TestDatabase, name: string) => {
  const url = serverUrl();
  await run(url, `drop database if exists ${name}`);
  await run(url, `create database ${name} template ${new URL(database.url).pathname.slice(1)}`);
};
