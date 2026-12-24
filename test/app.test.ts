import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import config from '../objectstack.config';
import pkg from '../package.json';
import { main } from '../src/apps';

// Boots this app on the real engine, in this process, with an in-memory
// database. Nothing is mocked. The README of `@objectstack/verify` documents
// the handle: `stack.hooks.run`, `stack.flows.run`, `stack.actions.run`,
// `stack.seed` and `stack.rows` are what business tests are written with.
// The platform fills a number up with zeros to its scale, so 3 pieces would be shown as 3.00000.
it('a quantity is shown without zeros at its end', () => {
  const quantities = config.objects!.flatMap((object) =>
    Object.entries(object.fields as Record<string, { type: string; scale?: number; unitConfig?: { unitMode?: string } }>)
      .filter(([, { type, unitConfig }]) => type === 'number' && unitConfig?.unitMode === 'record')
      .map(([name, { scale }]) => [`${object.name}.${name}`, scale]));
  expect(quantities.length).toBeGreaterThan(5);
  expect(quantities.filter(([, scale]) => scale !== undefined)).toEqual([]);
});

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
