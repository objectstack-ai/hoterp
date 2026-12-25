import { bootStack } from '@objectstack/verify';

/**
 * `bootStack` for an app with example records, such as the demo company: they are all there when it answers. The platform ends the start of an app after 30
 * seconds, which the demo company takes on a busy CI runner, so this lets the start go on without them, as `pnpm dev` does, and then waits.
 */
export const bootLoaded: typeof bootStack = async (app, options = {}) => {
  let loaded = () => {};
  const everything = new Promise<void>((done) => (loaded = done));
  const waiting = { name: 'hoterp.test.loaded', version: '1.0.0', init: async (ctx: { hook(event: string, then: () => void): void }) => ctx.hook('app:seeded', loaded) };
  const stack = await bootStack(app, { ...options, extraPlugins: [...(options.extraPlugins ?? []), waiting] });
  if (app.data?.length) await everything;
  return stack;
};
