import { webcrypto } from 'node:crypto';
import { QuickJSScriptRunner } from '@objectstack/runtime';
import type { openGoods } from '../goods/acts';
import { ShareOutFreeStock } from '../../../src/jobs/share-out-free-stock.job';

type Kernel = Awaited<ReturnType<typeof openGoods>>['stack']['kernel'];

/**
 * Runs the job of rule 43 once, in this process, as the platform does: the body gets the engine as the system, with transactions. The job service itself
 * would also start it by the clock, in the middle of a test. `job.test.ts` runs it there. `small` makes its portions small: a page of three lines, and four at once.
 */
export const shareOut = async (kernel: Kernel, small = false) => {
  const body = ShareOutFreeStock.body as { source: string };
  const source = small ? body.source.replace('AT_ONCE = 5000;', 'AT_ONCE = 4;').replace('PAGE = 1000;', 'PAGE = 3;') : body.source;
  if (small && source.length !== body.source.length - 6) throw new Error('the job no longer says how much it takes at once');
  const engine = kernel.getService<any>('objectql');
  const [organization] = await engine.find('sys_organization', { limit: 1, context: { isSystem: true } });
  await new QuickJSScriptRunner().run({ ...body, source } as never, {
    input: undefined, api: engine.createContext({ isSystem: true, tenantId: organization?.id }), crypto: webcrypto,
  } as never, { origin: { kind: 'job', name: ShareOutFreeStock.name } as never, timeoutMs: ShareOutFreeStock.timeoutMs });
};
