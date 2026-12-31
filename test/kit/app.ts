import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { startCleanup } from './cleanup';
import { createDatabase, type TestDatabase } from './database';

const CLI = resolve(import.meta.dirname, '../../node_modules/.bin/objectstack');
export const PASSWORD = 'Test-Pass-123';

/** What the server answered: `data` when it did the work, `code` (the app's own when it declares one) and `message` when it refused. */
export interface Answer {
  ok: boolean;
  status: number;
  data?: any;
  code?: string;
  message?: string;
}

/** Someone signed in to the running app. Every call goes over HTTP with this person's own session. */
export class User {
  constructor(
    private readonly origin: string,
    readonly email: string,
    readonly password: string,
    private readonly token?: string,
  ) {}

  /** The same person with the same session at another address of the app, where another server on this database answers. */
  at(origin: string) {
    return new User(origin, this.email, this.password, this.token);
  }

  async call(method: string, path: string, body?: unknown): Promise<Answer> {
    const response = await fetch(`${this.origin}/api/v1${path}`, {
      method,
      // `origin` as the Console sends it: the server may refuse a sign-in without one.
      headers: { 'content-type': 'application/json', origin: this.origin, ...(this.token && { authorization: `Bearer ${this.token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      json = { error: { message: text } };
    }
    if (response.ok && json.success !== false) return { ok: true, status: response.status, data: json.data ?? json };
    // An action answers { error: { code, declaredCode, … } }, a record route { error: 'sentence', code, declaredCode }.
    const error = typeof json.error === 'object' ? json.error : { code: json.code, declaredCode: json.declaredCode, message: json.message ?? json.error };
    return { ok: false, status: response.status, code: error.declaredCode ?? error.code, message: error.userMessage ?? error.message };
  }

  /** Asks for a file, as a link in the app does. `path` is the whole one. */
  download(path: string): Promise<Response> {
    return fetch(`${this.origin}${path}`, { headers: { authorization: `Bearer ${this.token}` } });
  }

  /** Presses a button: runs an action, on one record when `recordId` is given. */
  action(object: string, name: string, params: Record<string, unknown>, recordId?: string) {
    return this.call('POST', `/actions/${object}/${name}${recordId ? `/${recordId}` : ''}`, { params });
  }

  /** Creates a record and returns it. Throws when refused: use `call` to test a refusal. */
  async create(object: string, values: Record<string, unknown>): Promise<{ id: string; [field: string]: any }> {
    const answer = expectOk(await this.call('POST', `/data/${object}`, values), `create ${object}`);
    return answer.data.record ?? answer.data;
  }
}

export const expectOk = (answer: Answer, doing: string) => {
  if (!answer.ok) throw new Error(`${doing}: ${answer.status} ${answer.code} ${answer.message}`);
  return answer;
};

export interface RunningApp {
  origin: string;
  database: TestDatabase;
  /** The first person to register: the administrator. Sets a test up; the work under test is done by `users`. */
  owner: User;
  /** Creates and signs in `count` people who hold one permission set, or none. */
  users(count: number, permissionSet?: string): Promise<User[]>;
  /**
   * Starts one more server on the same database, and answers its address: on the same build, as a customer does who runs several, or on that of another
   * config file, as a customer does who upgrades.
   */
  startAnother(configFile?: string): Promise<string>;
  /** Ends one of the servers at once, as a power cut does: nothing it was doing is finished. */
  kill(origin: string): Promise<void>;
  /** What the servers have printed so far, to look into a call that failed. */
  serverLog(): string;
  /** Ends the server and removes its database and files. An interrupted test run does the same by itself. */
  stop(): Promise<void>;
}

export const freePort = () =>
  new Promise<number>((done, fail) => {
    const probe = createServer().once('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => done(port));
    });
  });

/** Settings of the shell or of vitest (NODE_ENV=test) must not reach the server under test. */
export const ownSettings = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(OS_|NODE_ENV$|VITEST)/.test(name)));

/** Builds the app a config file describes into one file, the artifact. Another version of the app has a command line of its own. */
export const build = async (file: string, output: string, cli = CLI) => {
  const config = resolve(file);
  await promisify(execFile)(cli, ['build', basename(config), '--output', output], { cwd: dirname(config), env: ownSettings() }).catch((error) => {
    throw new Error(`The build of ${file} failed:\n${error.stdout}${error.stderr}`);
  });
};

/** One pair for each database: with another one nobody stays signed in, and the server cannot read what it encrypted. */
export const newSecrets = () => ({ OS_AUTH_SECRET: randomBytes(32).toString('hex'), OS_SECRET_KEY: randomBytes(32).toString('hex') });

/** Starts a built artifact as a customer does (docker-compose.yml). `healthy` says when it answers. Another version of the app has a command line of its own. */
export const spawnServer = (directory: string, artifact: string, origin: string, settings: Record<string, string>, cli = CLI) =>
  spawn(cli, ['start', '--artifact', artifact, '--port', new URL(origin).port], {
    cwd: directory,
    detached: true, // a process group of its own, so that stopping it leaves no child behind
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...ownSettings(),
      OS_HOME: directory,
      OS_BASE_URL: origin,
      OS_AUTOMATION_SCHEDULED_WORK_ENABLED: 'true',
      // Sign-ins are limited per IP address, and here everyone signs in from one machine.
      OS_AUTH_RATE_LIMIT_MAX: '1000',
      ...settings,
    },
  });

/**
 * Builds the app a config file describes and starts it the way a customer runs it (Dockerfile, docker-compose.yml): the built
 * artifact alone, in production mode, on an empty PostgreSQL database of its own.
 */
export const startApp = async (configFile: string): Promise<RunningApp> => {
  // Outside the repository: the server reads an objectstack.config.ts it finds where it is started.
  const home = await mkdtemp(join(tmpdir(), 'hoterp-test-'));
  const artifact = join(home, 'objectstack.json');
  const cleanup = startCleanup();
  cleanup.add('directory', home);

  try {
    await build(configFile, artifact);

    const database = await createDatabase(cleanup);

    const secrets = newSecrets();
    let log = '';
    const servers = new Map<string, ChildProcess>();
    const serve = async (directory: string, artifact: string) => {
      const origin = `http://localhost:${await freePort()}`;
      const server = spawnServer(directory, artifact, origin, { ...secrets, OS_DATABASE_URL: database.url });
      servers.set(origin, server);
      if (server.pid) cleanup.add('processGroup', server.pid);
      for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => (log += chunk));
      await healthy(origin, server, () => log);
      return origin;
    };
    const origin = await serve(home, artifact);

    const enter = async (path: '/auth/sign-up/email' | '/auth/sign-in/email', name: string) => {
      const email = `${name}@example.com`;
      const answer = await new User(origin, email, PASSWORD).call('POST', path, { email, password: PASSWORD, name });
      return new User(origin, email, PASSWORD, expectOk(answer, `${path} ${email}`).data.token);
    };
    const owner = await enter('/auth/sign-up/email', 'owner');

    let created = 0;
    const newUser = async (permissionSet?: string) => {
      const name = `user${++created}`;
      const account = { email: `${name}@example.com`, password: PASSWORD, name, mustChangePassword: false, permissionSet };
      expectOk(await owner.call('POST', '/auth/admin/create-user', account), `create ${name}`);
      return enter('/auth/sign-in/email', name);
    };

    return {
      origin,
      database,
      owner,
      users: (count, permissionSet) => Promise.all(Array.from({ length: count }, () => newUser(permissionSet))),
      startAnother: async (configFile) => {
        const directory = await mkdtemp(join(home, 'another-'));
        const itsArtifact = configFile ? join(directory, 'objectstack.json') : artifact;
        if (configFile) await build(configFile, itsArtifact);
        return serve(directory, itsArtifact);
      },
      kill: async (origin) => {
        const server = servers.get(origin)!;
        const ended = new Promise((done) => server.once('exit', done));
        process.kill(-server.pid!, 'SIGKILL'); // the group: the command line starts the server as a child of its own
        await ended;
      },
      serverLog: () => log,
      stop: cleanup.run,
    };
  } catch (error) {
    await cleanup.run().catch(() => undefined); // it has said why; what went wrong first is the news
    throw error;
  }
};

export const healthy = async (origin: string, server: ChildProcess, log: () => string) => {
  // Its last words may come after its end.
  const closed = new Promise((done) => server.once('close', done));
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode) break;
    if (await fetch(`${origin}/api/v1/health`).then((response) => response.ok, () => false)) return;
    await new Promise((done) => setTimeout(done, 200));
  }
  const ended = server.exitCode ?? server.signalCode;
  if (ended !== null) await Promise.race([closed, new Promise((done) => setTimeout(done, 2_000))]);
  throw new Error(`The app did not start: ${ended === null ? 'it does not answer' : `it ended with ${ended}`}\n${log()}`);
};
