import { existsSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** Upwards from here: in the configuration of a test that names this file, the build puts it where that configuration is. */
const rootFrom = (folder: string): string => (existsSync(join(folder, 'pnpm-lock.yaml')) ? folder : rootFrom(dirname(folder)));
const ROOT = rootFrom(import.meta.dirname);
/** The bundler that the platform's build uses for the functions of the app. */
const { buildSync } = createRequire(realpathSync(join(ROOT, 'node_modules/@objectstack/cli/package.json')))('esbuild') as { buildSync(options: object): { outputFiles: { text: string }[] } };

/**
 * Functions of src/logic as a text, for the body of an action that a test brings along: the build of the app only bundles what the app itself names. The body goes
 * behind it. It calls the functions by their names, and those of `withCtx` without their first parameter, which is the `ctx` of the body.
 *
 *     body: { language: 'js', source: `${logicText({ withCtx: { 'stock/posting': ['postRows'] } })}return postRows({ … });`, … }
 */
export const logicText = ({ withCtx = {}, plain = {} }: Partial<Record<'withCtx' | 'plain', Record<string, string[]>>>) => {
  const [bound, others] = [withCtx, plain].map((files) => Object.values(files).flat());
  const entry = [withCtx, plain].flatMap(Object.entries<string[]>).map(([file, names]) => `export { ${names.join(', ')} } from './${file}';`).join('\n');
  const { outputFiles: [{ text }] } = buildSync({
    stdin: { contents: entry, resolveDir: join(ROOT, 'src/logic'), loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'logic', platform: 'neutral', target: 'es2022', charset: 'utf8',
  });
  return [text, ...bound.map((name) => `const ${name} = (...given) => logic.${name}(ctx, ...given);`), `const { ${others.join(', ')} } = logic;`, ''].join('\n');
};
/** What a body needs that posts. */
export const POSTS = { language: 'js' as const, capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const], timeoutMs: 30_000 };
