import { readFileSync } from 'node:fs';
import type { Scripts } from './build-scripts';

type Definition = { name: string; handler?: unknown; body?: unknown; capabilities?: unknown; timeoutMs?: number };
type Config = { hooks?: unknown[]; actions?: unknown[]; jobs?: unknown[]; objects?: unknown[]; docs?: unknown[] };
type Kind = 'hooks' | 'actions' | 'jobs';

let scripts: Scripts | undefined;
const built = () => (scripts ??= JSON.parse(readFileSync(process.env.HOTERP_SCRIPTS!, 'utf8')) as Scripts);
const bodyOf = (kind: Kind, name: string) => {
  const body = built()[kind][name];
  if (!body) throw new Error(`${name} is not in the built app. A test that brings a hook, an action or a job of its own writes it as a text.`);
  return body;
};

/**
 * The same configuration, with the scripts of the built app in place of the functions that hooks, actions and jobs name as their `handler`. Only the build turns
 * such a function into a script, and only from the src/logic of the app that it builds. So a test that boots the app in its own process, and one that builds a
 * configuration of its own around the app, take them from here: what they run is what a customer runs.
 *
 * The pages of the manual come from there too: the build reads them from the `src/docs` beside the configuration it builds, and the menu opens one of them.
 *
 * Where nothing has been built (`playwright test --list`), the functions stay, and the platform refuses to boot or build them.
 */
export const withScripts = <C extends Config>(config: C): C => {
  if (!process.env.HOTERP_SCRIPTS) return config;
  const withBodies = (kind: Kind, definitions?: unknown[]) => definitions?.map((definition) => {
    const { handler, capabilities: _, timeoutMs, ...rest } = definition as Definition;
    if (typeof handler !== 'function') return definition;
    // The time of an action is that of its script. A hook and a job have one of their own too.
    return { ...rest, ...(kind === 'actions' || timeoutMs === undefined ? {} : { timeoutMs }), body: bodyOf(kind, rest.name) };
  });
  const given = <K extends string>(key: K, value: unknown) => (value ? { [key]: value } : {});
  return {
    ...config,
    docs: built().docs,
    ...given('hooks', withBodies('hooks', config.hooks)),
    ...given('actions', withBodies('actions', config.actions)),
    ...given('jobs', withBodies('jobs', config.jobs)),
    // `defineStack` has put each action on its object too.
    ...given('objects', config.objects?.map((object) => ((object as Config).actions ? { ...(object as Config), actions: withBodies('actions', (object as Config).actions) } : object))),
  };
};
