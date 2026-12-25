import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
/** The bundler of the platform, as `objectstack build` calls it. */
const bundler = () => createRequire(realpathSync(resolve(ROOT, 'node_modules/@objectstack/cli/package.json')))('esbuild') as { buildSync(options: object): { outputFiles: { text: string }[] } };

/** The script that the build would make of an exported function of a file outside `src`, which it does not bundle. For a job. */
const scriptOf = (file: string, name: string) => {
  const { outputFiles } = bundler().buildSync({
    stdin: { contents: `import { ${name} as handler } from ${JSON.stringify(resolve(ROOT, file))}; __handler = handler;`, resolveDir: ROOT, loader: 'ts' },
    bundle: true, write: false, format: 'iife', platform: 'neutral', target: 'es2022', charset: 'utf8', treeShaking: true, tsconfigRaw: '{}',
  });
  return `let __handler;\n${outputFiles[0].text}return await __handler(ctx);`;
};

let costing: { language: 'js'; source: string; capabilities: ('api.read' | 'api.write' | 'api.transaction' | 'log')[] } | undefined;
/** These jobs, with the calculation of test/costs/probe-costing.ts in the costing job. Give `every` in milliseconds to have it run by itself more often than every ten minutes. */
export const withCalculation = <J extends { name: string }>(jobs: J[], every?: number): J[] => {
  costing ??= { language: 'js', source: scriptOf('test/costs/probe-costing.ts', 'probeCosts'), capabilities: ['api.read', 'api.write', 'api.transaction', 'log'] };
  return jobs.map((job) => (job.name === 'erp_work_out_costs' ? { ...job, handler: undefined, capabilities: undefined, body: costing, ...(every && { schedule: { type: 'interval', intervalMs: every } }) } : job));
};
