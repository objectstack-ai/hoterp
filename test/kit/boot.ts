import { bootStack as boot } from '@objectstack/verify';
import { withScripts } from './scripts';

/**
 * `bootStack`, with all of the app's example data loaded, and with the scripts that the build makes of its functions (scripts.ts).
 *
 * The platform gives up on an app that takes more than 30 seconds to start, and on a busy CI runner the example company alone takes that long. So a start
 * waits less than that for the company and then goes on without the rest (`OS_INLINE_SEED_BUDGET_MS` in vitest.config.ts), as a server does. This waits for
 * the rest, or a test would look at half of it. The platform registers the background jobs only after that, so with jobs on it waits for them too: a test that starts one by name would not find it. ⛔ So a test never calls the platform's `bootStack` itself.
 */
export const bootStack: typeof boot = async (app, options = {}) => {
  let loaded = () => {};
  const everything = new Promise<void>((resolve) => (loaded = resolve));
  const { data, manifest, jobs = [] } = app as { data?: unknown[]; manifest: { id: string }; jobs?: { name: string }[] };
  const tellsWhenLoaded = {
    name: 'hoterp.test.example-data',
    version: '1.0.0',
    init: (ctx: { hook: (event: string, handler: (about: { appId: string }) => Promise<void>) => void }) =>
      ctx.hook('app:seeded', async ({ appId }) => {
        if (appId === manifest.id) loaded();
      }),
  };
  const stack = await boot(withScripts(app as Record<string, unknown>), { ...options, extraPlugins: [...(options.extraPlugins ?? []), tellsWhenLoaded] });
  if (data?.length) await everything;
  if (process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED === 'true' && jobs.length) {
    const registered = stack.kernel.getService<{ listJobs(): Promise<string[]> }>('job');
    for (const until = Date.now() + 30_000; ; await new Promise((resolve) => setTimeout(resolve, 50))) {
      const names = await registered.listJobs();
      const missing = jobs.filter(({ name }) => !names.includes(name));
      if (!missing.length) break;
      if (Date.now() > until) throw new Error(`The platform has not registered these jobs: ${missing.map(({ name }) => name).join(', ')}`);
    }
  }
  return stack;
};
