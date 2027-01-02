import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { bootStack } from './kit/boot';
import config from '../objectstack.config';
import pkg from '../package.json';
import { main } from '../src/apps';

// Boots this app on the real engine, in this process, with an in-memory
// database. Nothing is mocked. The README of `@objectstack/verify` documents
// the handle: `stack.hooks.run`, `stack.flows.run`, `stack.actions.run`,
// `stack.seed` and `stack.rows` are what business tests are written with.
describe('the app boots and is served to a signed-in user', () => {
  let stack: VerifyStack;
  let admin: string;

  beforeAll(async () => {
    stack = await bootStack(config);
    admin = await stack.signIn();
  });

  afterAll(async () => {
    await stack?.stop();
  });

  it('serves the app the Console lists', async () => {
    const res = await stack.apiAs(admin, 'GET', `/meta/app/${main.name}`);
    expect(res.status).toBe(200);
    const body = await res.json();
    const envelope = body?.data ?? body;
    expect((envelope?.item ?? envelope)?.label).toBe('HotERP');
  });

  // `changeset version` moves package.json and the marketplace reads the
  // manifest; nothing else keeps the two equal.
  it('ships one version number', () => {
    expect(config.manifest?.version).toBe(pkg.version);
  });
});

// The platform fills a number up with zeros to its scale, so 3 pieces would be shown as 3.00000.
it('a quantity is shown without zeros at its end', () => {
  const quantities = config.objects!.flatMap((object) =>
    Object.entries(object.fields as Record<string, { type: string; scale?: number; unitConfig?: { unitMode?: string } }>)
      .filter(([, { type, unitConfig }]) => type === 'number' && unitConfig?.unitMode === 'record')
      .map(([name, { scale }]) => [`${object.name}.${name}`, scale]));
  expect(quantities.length).toBeGreaterThan(5);
  expect(quantities.filter(([, scale]) => scale !== undefined)).toEqual([]);
});

// Without one the platform stops the script of a hook after 250 ms, and that of an action or a job after 5 seconds. A busy machine needs 250 ms for a small one, and the person gets a server error (#1013).
it('every hook, action and job with a script says how long it may take', () => {
  type Scripted = { name?: string; handler?: unknown; body?: { timeoutMs?: number }; timeoutMs?: number };
  const actions = [...(config.actions ?? []), ...config.objects!.flatMap((object) => object.actions ?? [])];
  for (const [kind, all] of Object.entries({ hooks: config.hooks, actions, jobs: config.jobs })) {
    const scripted = (all as Scripted[]).filter(({ handler, body }) => handler || body);
    expect(scripted.length, kind).toBeGreaterThan(5);
    // Of a hook with a body of its own the platform reads only the limit in that body.
    const limit = ({ timeoutMs, body }: Scripted) => (body && kind === 'hooks' ? body.timeoutMs : (body?.timeoutMs ?? timeoutMs));
    expect(scripted.filter((one) => !limit(one)).map(({ name }) => name), kind).toEqual([]);
  }
});

// Without one the page of a record is titled with a piece of its id.
it('every record has a name', () => {
  expect(config.objects!.filter(({ nameField }) => !nameField).map(({ name }) => name)).toEqual([]);
});

// The platform sorts a link by the id of its record, which nobody can follow. Such a list stores what it is sorted by, as `item_code`.
describe('the order of the lists', () => {
  const fieldsOf = new Map(config.objects!.map((object) => [object.name, object.fields as Record<string, { type: string }>]));
  const sorts: { object: string; field: string }[] = [];
  const walk = (node: unknown, object?: string): void => {
    if (typeof node !== 'object' || node === null) return;
    const { sort, data, objectName, childObject, ...rest } = node as Record<string, any>;
    const here = childObject ?? objectName ?? data?.object ?? object;
    for (const { field } of Array.isArray(sort) ? sort : []) sorts.push({ object: here, field });
    for (const child of Object.values({ ...rest, data })) walk(child, here);
  };
  walk([config.views, config.pages]);

  it('follows what a row stores itself, and never a link', () => {
    expect(sorts.length).toBeGreaterThan(20);
    for (const { object, field } of sorts) {
      const { type } = fieldsOf.get(object)?.[field] ?? { type: ['created_at', 'updated_at'].includes(field) ? 'datetime' : `unknown on ${object}` };
      expect(['text', 'autonumber', 'number', 'currency', 'boolean', 'date', 'datetime'], `${object}.${field}`).toContain(type);
    }
  });
});
