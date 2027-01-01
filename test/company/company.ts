import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, expectOk, freePort, healthy, newSecrets, PASSWORD, spawnServer, User } from '../kit/app';
import { startCleanup } from '../kit/cleanup';
import { copyDatabase, createDatabase, type TestDatabase } from '../kit/database';
import { moveClock, watchClock } from './database-clock';

/** A server on one day of the story. It ends with `Company.stop`, and the people in it have to sign in again at the next. */
export interface Day<Name extends string> {
  origin: string;
  /** The administrator, who sets up. ⛔ No step of the story is the owner's. */
  owner: User;
  people: Record<Name, User>;
  /** What the clock of the server says at this moment. */
  now(): Date;
}

/** An app that is built: its artifact, and the command line that starts it when it is that of another version. */
export type Built = string | { artifact: string; cli: string };

/** A company as it was at a moment: the database that holds it, and the secrets without which nobody signs in to it. */
export interface KeptCompany {
  template: string;
  secrets: ReturnType<typeof newSecrets>;
}

/** One company through its story: one database and one group of people, on one server after another. */
export interface Company<Name extends string> {
  database: TestDatabase;
  /** Starts the server of a built app at a moment, from which its clock goes on. The first time everybody is registered, and then signed in again. */
  start(built: Built, moment: string): Promise<Day<Name>>;
  /** Ends the server as an administrator does, and waits until it has finished. */
  stop(): Promise<void>;
  /** What the servers have printed so far. */
  serverLog(): string;
  /** Keeps what the company has at this moment under a name of its own, for `openCompany` to go on from it. The server is stopped. ⛔ Whoever asks for it removes it. */
  keep(name: string): Promise<KeptCompany>;
  /** Removes the database and the files, and the server if there is one. An interrupted test run does the same by itself. */
  close(): Promise<void>;
}

/** ⛔ Not `--import`: Node 22 then leaves out a thread that is started from a text. The name of the folder may have a blank in it. */
export const LOAD_CLOCK = `--require=${JSON.stringify(join(import.meta.dirname, 'clock.cjs'))}`;

/** Builds the app of a config file once, for all the days that are started of it. `remove` deletes it. */
export const buildOnce = async (configFile = 'test/company/objectstack.config.ts') => {
  const directory = await mkdtemp(join(tmpdir(), 'hoterp-company-build-'));
  const cleanup = startCleanup();
  cleanup.add('directory', directory);
  const artifact = join(directory, 'objectstack.json');
  try {
    await build(configFile, artifact);
  } catch (error) {
    await cleanup.run().catch(() => undefined);
    throw error;
  }
  return { artifact, remove: cleanup.run };
};

/** An empty database, and who will work in it: each person by a name, with the permission set that they hold. Or a copy of a company that was kept, in which these people are already. */
export const openCompany = async <Name extends string>(permissionSets: Record<Name, string | undefined>, kept?: KeptCompany): Promise<Company<Name>> => {
  const cleanup = startCleanup();
  const home = await mkdtemp(join(tmpdir(), 'hoterp-company-'));
  cleanup.add('directory', home);
  const database = await createDatabase(cleanup, kept?.template);
  if (!kept) await watchClock(database);
  const secrets = kept?.secrets ?? newSecrets();
  let log = '';
  let server: ReturnType<typeof spawnServer> | undefined;
  let isFounded = Boolean(kept);

  const stop = async () => {
    if (!server) return;
    const ending = server;
    server = undefined;
    const ended = new Promise<number | null>((done) => ending.once('exit', done));
    if (ending.exitCode !== null) throw new Error(`The server had ended by itself:\n${log}`);
    ending.kill('SIGTERM');
    // The platform gives up after a minute, says so and ends with 1. Whoever waits no longer than that never reads it.
    const code = await Promise.race([ended, new Promise<string>((done) => setTimeout(done, 90_000, 'still at work after 90 seconds').unref())]);
    if (code !== 0) throw new Error(`The server did not end well: ${code}\n${log}`);
  };

  return {
    database,
    async start(built, moment) {
      if (server) throw new Error('One day at a time: stop the server first.');
      const origin = `http://localhost:${await freePort()}`;
      const movedBy = Date.parse(moment) - Date.now();
      await moveClock(database, movedBy);
      const { artifact, cli } = typeof built === 'string' ? { artifact: built, cli: undefined } : built;
      server = spawnServer(home, artifact, origin, {
        ...secrets, OS_DATABASE_URL: database.url, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} ${LOAD_CLOCK}`, COMPANY_CLOCK_MOVED_BY: String(movedBy),
      }, cli);
      if (server.pid) cleanup.add('processGroup', server.pid);
      for (const stream of [server.stdout!, server.stderr!]) stream.on('data', (chunk) => (log += chunk));
      await healthy(origin, server, () => log);

      const enter = async (path: '/auth/sign-up/email' | '/auth/sign-in/email', name: string) => {
        const email = `${name.toLowerCase()}@example.com`;
        const answer = await new User(origin, email, PASSWORD).call('POST', path, { email, password: PASSWORD, name });
        return new User(origin, email, PASSWORD, expectOk(answer, `${path} ${email}`).data.token);
      };
      const owner = await enter(isFounded ? '/auth/sign-in/email' : '/auth/sign-up/email', 'owner');
      const people = {} as Record<Name, User>;
      await Promise.all((Object.entries(permissionSets) as [Name, string | undefined][]).map(async ([name, permissionSet]) => {
        const account = { email: `${name.toLowerCase()}@example.com`, password: PASSWORD, name, mustChangePassword: false, permissionSet };
        if (!isFounded) expectOk(await owner.call('POST', '/auth/admin/create-user', account), `create ${name}`);
        people[name] = await enter('/auth/sign-in/email', name);
      }));
      isFounded = true;
      return { origin, owner, people, now: () => new Date(Date.now() + movedBy) };
    },
    stop,
    async keep(name) {
      if (server) throw new Error('Stop the server first.');
      await copyDatabase(database, name);
      return { template: name, secrets };
    },
    serverLog: () => log,
    close: cleanup.run,
  };
};
