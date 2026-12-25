import { bootStack as boot } from '@objectstack/verify';
import { withScripts } from './scripts';

/**
 * `bootStack`, with all of the app's example data loaded, and with the scripts that the build makes of its functions (scripts.ts).
 *
 * The platform gives up on an app that takes more than 30 seconds to start, and on a busy CI runner the example company alone takes that long. So a start
 * waits less than that for the company and then goes on without the rest (`OS_INLINE_SEED_BUDGET_MS` in vitest.config.ts), as a server does. This waits for
 * the rest, or a test would look at half of it. ⛔ So a test never calls the platform's `bootStack` itself.
 */
export const bootStack: typeof boot = async (app, options = {}) => {
  let loaded = () => {};
  const everything = new Promise<void>((resolve) => (loaded = resolve));
  const { data, manifest } = app as { data?: unknown[]; manifest: { id: string } };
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
  return stack;
};
