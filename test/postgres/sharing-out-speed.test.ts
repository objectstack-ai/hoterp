import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { onThisMachine } from '../kit/in-time';
import { openWaiting } from '../orders/reserving/volume';

/** docs/stages/02/design.md, *Speed*. How long it takes when all 5,000 lines can be served: test/trials/orders/share-out.test.ts. */
describe('Sharing out while 5,000 of 100,000 order lines wait', () => {
  let orders: Awaited<ReturnType<typeof openWaiting>>;
  beforeAll(async () => { orders = await openWaiting(); }, 400_000);
  afterAll(() => orders?.stop());

  it('takes less than a minute when nothing or little is free', async () => {
    expect((await orders.run()).took).toBeLessThan(onThisMachine(60_000));
    expect(await orders.served()).toBe(0);

    await orders.comesIn(200);
    let took = 0;
    while ((await orders.served()) < 200) {
      const run = await orders.run();
      took += run.took;
      expect(run.longest).toBeLessThan(onThisMachine(5_000));
      expect(took).toBeLessThan(onThisMachine(60_000));
    }
    expect(await orders.served()).toBe(200);
  });
});
