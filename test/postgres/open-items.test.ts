import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce } from '../kit/concurrency';
import { runAccountsOffice } from '../money/accounts-office';

// "Two people never give the same open amount away": step 3 of *How it is posted* in docs/stages/03/design.md, by the shared text that every card uses.
describe('One open item that many people match at the same moment, on PostgreSQL', () => {
  let office: Awaited<ReturnType<typeof runAccountsOffice>>;
  let people: User[];
  beforeAll(async () => {
    office = await runAccountsOffice('test/money/objectstack.config.ts');
    people = await office.app.users(40, 'erp_accounts');
  }, 300_000);
  afterAll(() => office?.close());

  it('40 people take 3.00 each off 50.00: 16 do, 24 are refused, and the entries add up', async () => {
    for (let round = 1; round <= 3; round++) {
      const bill = await office.draftSalesBill({ lines: [{ quantity: 1, price: 50 }] });
      expect((await office.press('erp_sales_bill', 'probe_post_bill', bill.id, 'accounts')).ok).toBe(true);
      const [{ id }] = await office.rows('erp_receivable', { source_record: bill.id });
      const answers = await allAtOnce(people, (by) => by.action('erp_receivable', 'probe_match', {}, id));
      expect(answers.filter(({ ok }) => ok), `round ${round}`).toHaveLength(16);
      for (const { ok, code } of answers) if (!ok) expect(code).toBe('NOT_MATCHED');
      const [{ open_amount }] = await office.rows('erp_receivable', { id });
      expect(Number(open_amount)).toBe(2);
      const entries = await office.rows('erp_receivable_entry', { receivable: id });
      expect(entries.reduce((sum, { amount }) => sum + Number(amount), 0)).toBe(2);
    }
  });
});
