import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCompany } from '../fixtures/stock-company';
import { loadVolume } from '../fixtures/volume';
import { startApp, type RunningApp, type User } from '../kit/app';
import { ledgerDifferences } from '../kit/ledger';

describe('The stock the speed of the stage is measured with', () => {
  let app: RunningApp;
  let clerk: User;

  beforeAll(async () => {
    app = await startApp('objectstack.config.ts');
    clerk = (await runCompany(app)).users.clerk;
    await loadVolume(app);
  });
  afterAll(() => app?.stop());

  it('is a ledger of a million rows that adds up to the balances', async () => {
    const [{ rows }] = await app.database.query<{ rows: string }>('select count(*) as rows from erp_stock_ledger');
    expect(rows).toBe('1000000');
    expect(
      await ledgerDifferences(app.database, {
        balance: { object: 'erp_stock_balance', quantity: 'on_hand' },
        ledger: { object: 'erp_stock_ledger', quantity: 'quantity' },
        keys: [
          ['item', 'item'],
          ['warehouse', 'warehouse'],
          ['batch', 'batch'],
        ],
      }),
    ).toEqual([]);
  });

  it('opens the on-hand list within 2 seconds', async () => {
    const start = performance.now();
    const answer = await clerk.call('GET', '/data/erp_stock_balance?top=50&sort=item');
    expect(answer.data.records).toHaveLength(50);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});
