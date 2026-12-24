import { webcrypto } from 'node:crypto';
import { QuickJSScriptRunner } from '@objectstack/runtime';
import type { openGoods } from '../goods/acts';
import { ShareOutFreeStock } from '../../../src/jobs/share-out-free-stock.job';

type Kernel = Awaited<ReturnType<typeof openGoods>>['stack']['kernel'];

/**
 * Runs the job of rule 43 once, in this process. It is what the platform does from objectstack-ai/objectstack#44521 on: the body gets the engine as the
 * system, with transactions. 19.0.0 gives it none, so the job is switched off and `trigger()` would run it without a lock. ⛔ Once the app is on a version with that
 * repair, this triggers the job itself.
 */
export const shareOut = async (kernel: Kernel) => {
  const engine = kernel.getService<any>('objectql');
  const [organization] = await engine.find('sys_organization', { limit: 1, context: { isSystem: true } });
  await new QuickJSScriptRunner().run(ShareOutFreeStock.body as never, {
    input: undefined, api: engine.createContext({ isSystem: true, tenantId: organization?.id }), crypto: webcrypto,
  } as never, { origin: { kind: 'job', name: ShareOutFreeStock.name } as never, timeoutMs: ShareOutFreeStock.timeoutMs });
};
