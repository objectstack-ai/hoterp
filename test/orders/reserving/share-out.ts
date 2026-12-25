import { webcrypto } from 'node:crypto';
import { QuickJSScriptRunner } from '@objectstack/runtime';
import type { openGoods } from '../goods/acts';
import { ShareOutFreeStock } from '../../../src/jobs/share-out-free-stock.job';

type Kernel = Awaited<ReturnType<typeof openGoods>>['stack']['kernel'];

/**
 * Runs the job of rule 43 once, in this process, as the platform does: the body gets the engine as the system, with transactions. The job service itself
 * would also start it by the clock, in the middle of a test. `job.test.ts` runs it there.
 */
export const shareOut = async (kernel: Kernel) => {
  const engine = kernel.getService<any>('objectql');
  const [organization] = await engine.find('sys_organization', { limit: 1, context: { isSystem: true } });
  await new QuickJSScriptRunner().run(ShareOutFreeStock.body as never, {
    input: undefined, api: engine.createContext({ isSystem: true, tenantId: organization?.id }), crypto: webcrypto,
  } as never, { origin: { kind: 'job', name: ShareOutFreeStock.name } as never, timeoutMs: ShareOutFreeStock.timeoutMs });
};
