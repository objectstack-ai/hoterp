import { webcrypto } from 'node:crypto';
import { QuickJSScriptRunner } from '@objectstack/runtime';
import type { openGoods } from '../goods/acts';
import config from '../../fixtures/config';
import { ShareOutFreeStock } from '../../../src/jobs/share-out-free-stock.job';

type Kernel = Awaited<ReturnType<typeof openGoods>>['stack']['kernel'];

/**
 * Runs the job of rule 43 once, in this process, as the platform does: the body gets the engine as the system, with transactions. The job service itself
 * would also start it by the clock, in the middle of a test. `job.test.ts` runs it there.
 *
 * The platform starts a thread for each run of a job, which takes longer than the run, and the story of the demo company has more than a hundred of them. So
 * the body is run as that of an action, which gets the same things and stays on this thread.
 *
 * `small` makes the portions of the job small: a page of three lines, and four at once.
 */
export const shareOut = async (kernel: Kernel, small = false) => {
  const body = config.jobs!.find((job) => job.name === ShareOutFreeStock.name)!.body as { source: string };
  // 5e3 and 1e3 are how the build writes 5000 and 1000, and it leaves the spaces out.
  const source = small ? body.source.replace('AT_ONCE=5e3;', 'AT_ONCE=4;').replace('PAGE=1e3;', 'PAGE=3;') : body.source;
  if (small && source.length !== body.source.length - 4) throw new Error('the job no longer says how much it takes at once');
  const engine = kernel.getService<any>('objectql');
  const [organization] = await engine.find('sys_organization', { limit: 1, context: { isSystem: true } });
  await new QuickJSScriptRunner().run({ ...body, source } as never, {
    input: undefined, api: engine.createContext({ isSystem: true, tenantId: organization?.id }), crypto: webcrypto,
  } as never, { origin: { kind: 'action', name: ShareOutFreeStock.name } as never, timeoutMs: ShareOutFreeStock.timeoutMs });
};
