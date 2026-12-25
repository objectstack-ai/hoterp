import { existsSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join } from 'node:path';

/** The folder of the app. Where a trial's configuration is built, this file is part of its bundle, and `import.meta` is that of the configuration. */
export const ROOT = ((folder) => {
  while (!existsSync(join(folder, 'src/logic'))) folder = dirname(folder);
  return folder;
})(import.meta.dirname);
/** The bundler that the platform's build uses for the functions of the app. */
interface Built { outputFiles: { text: string }[] }
const { build, buildSync } = createRequire(realpathSync(join(ROOT, 'node_modules/@objectstack/cli/package.json')))('esbuild') as { build(options: object): Promise<Built>; buildSync(options: object): Built };
const AS_TEXT = { bundle: true, write: false, format: 'iife', globalName: 'logic', platform: 'neutral', target: 'es2022', charset: 'utf8' };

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
    stdin: { contents: entry, resolveDir: join(ROOT, 'src/logic'), loader: 'ts' }, ...AS_TEXT,
  });
  return [text, ...bound.map((name) => `const ${name} = (...given) => logic.${name}(ctx, ...given);`), `const { ${others.join(', ')} } = logic;`, ''].join('\n');
};
/**
 * Functions of the app with other files in the place of some of theirs, each as a text of its own, which leaves it on `logic`: for a trial of what is not written yet. `functions` has the
 * file and the name of each, and `instead` says which file is read for a path. A file that comes in the place of another reads that one itself.
 */
export const logicTextWith = async <Name extends string>(functions: Record<Name, [file: string, name: string]>, instead: (path: string) => string) => {
  const others = {
    name: 'instead',
    setup: (bundling: { onResolve(options: { filter: RegExp }, found: (args: { path: string; importer: string }) => { path: string } | undefined): void }) =>
      bundling.onResolve({ filter: /^\.\.?\// }, ({ path, importer }) => {
        const wanted = join(dirname(importer), path).replace(/\.js$/, '').replace(/(\.ts)?$/, '.ts');
        const read = instead(wanted);
        return read === wanted || read === importer ? undefined : { path: read };
      }),
  };
  const texts = await Promise.all(Object.entries<[string, string]>(functions).map(async ([name, [file, exported]]) => {
    const contents = `export { ${exported} } from ${JSON.stringify(isAbsolute(file) ? file : join(ROOT, file))};`;
    const { outputFiles: [{ text }] } = await build({ stdin: { contents, resolveDir: ROOT, loader: 'ts' }, ...AS_TEXT, plugins: [others] });
    return [name, text];
  }));
  return Object.fromEntries(texts) as Record<Name, string>;
};
/** What a body needs that posts. */
export const POSTS = { language: 'js' as const, capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const], timeoutMs: 30_000 };
