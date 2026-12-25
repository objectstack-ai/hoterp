import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { ledgerDifferences } from '../kit/ledger';
import { runSender } from '../outside/sending/sender';

const TABLES = {
  balance: { object: 'erp_stock_balance', quantity: 'on_hand' },
  ledger: { object: 'erp_stock_ledger', quantity: 'quantity' },
  keys: [['item', 'item'], ['warehouse', 'warehouse'], ['batch', 'batch']] as [string, string][],
};
const ROUNDS = 20;

// Rules 115 and 274 with several people at once: 20 Coat is never sent more than 10 Weld passed on.
describe('Sending to a supplier with several people at once', () => {
  let shop: Awaited<ReturnType<typeof runSender>>;
  let clerks: User[];
  let workers: User[];
  let managers: User[];
  beforeAll(async () => {
    shop = await runSender();
    clerks = await shop.app.users(8, 'erp_stock_clerk');
    workers = await shop.app.users(8, 'erp_shop_floor');
    managers = await shop.app.users(2, 'erp_production');
    await shop.ready();
    await shop.receiveGoods('MAIN', [{ item: 'TUBE', quantity: 100_000 }, { item: 'HANGER', quantity: 100_000 }]);
  });
  afterAll(async () => {
    if (shop) {
      // The database broke no deadlock, also none that was tried again.
      expect(shop.app.serverLog()).not.toMatch(/deadlock/i);
      expect(await ledgerDifferences(shop.app.database, TABLES)).toEqual([]);
      // *Sent* and *at the supplier* of every order are what its documents say.
      await shop.workAddsUp();
    }
    await shop?.close();
  });
  const codes = (answers: { code?: string }[]) => answers.map(({ code = 'ok' }) => code).sort();
  /** Both orders of the two happen, or at least one of them: a test that saw only one says so in its log. */
  const count = (seen: Record<string, number>, what: string) => (seen[what] = (seen[what] ?? 0) + 1);

  it('two people press Send, and one set of drafts is made', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await shop.usualOrder();
      const answers = await Promise.all(clerks.slice(0, 2).map((clerk) => shop.send(id, 20, clerk)));
      expect(codes(answers), `round ${round}`).toEqual(['NOTHING_TO_SEND', 'ok']);
      const drafts = await shop.issues.drafts(id);
      expect(drafts.map(({ pieces_quantity }) => Number(pieces_quantity)), `round ${round}`).toEqual([12]);
      expect(answers.find(({ code }) => code)!.message).toContain(drafts[0].issue_number);
    }
  });

  it('two people post an issue with all the pieces, and one of them is refused', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await shop.usualOrder();
      const drafts = [await shop.draft(id, { pieces: 12 }, clerks[0]), await shop.draft(id, { pieces: 12 }, clerks[1])];
      const answers = await Promise.all(drafts.map((draft, i) => shop.issues.post(draft, clerks[i])));
      expect(codes(answers), `round ${round}`).toEqual(['MORE_SENT_THAN_GIVEN', 'ok']);
      expect(await shop.numbers(id), `round ${round}`).toEqual([12, 12, 12, 20, 0]);
    }
  });

  it('eight people send four pieces each, and no more go than there are', async () => {
    for (let round = 0; round < 5; round++) {
      const { id } = await shop.usualOrder();
      const drafts = await Promise.all(clerks.map((clerk) => shop.draft(id, { pieces: 4 }, clerk)));
      const answers = await Promise.all(drafts.map((draft, i) => shop.issues.post(draft, clerks[i])));
      expect(codes(answers).filter((code) => code === 'ok'), `round ${round}`).toHaveLength(3);
      expect(await shop.numbers(id), `round ${round}`).toEqual([12, 12, 12, 20, 0]);
    }
  });

  it('an issue beside a report of the operation before: both are posted', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await shop.usualOrder();
      const draft = await shop.draft(id, { pieces: 12, lines: [{ item: 'HANGER', quantity: 24 }] }, clerks[0]);
      const [issue, report] = await Promise.all([shop.issues.post(draft, clerks[0]), shop.report(id, 10, 8, {}, workers[0])]);
      expect([issue.code, report.code], `round ${round}`).toEqual([undefined, undefined]);
      expect(await shop.numbers(id), `round ${round}`).toEqual([12, 12, 20, 20, 8]);
    }
  });

  it('an issue beside the reversal of the report that made its pieces: exactly one of them', async () => {
    const seen: Record<string, number> = {};
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await shop.usualOrder();
      const draft = await shop.draft(id, { pieces: 12 }, clerks[0]);
      const weld = await shop.reportOf(id, 10);
      const [issue, back] = await Promise.all([shop.issues.post(draft, clerks[0]), shop.press('erp_production_report', 'erp_reverse_production_report', weld, managers[0], {})]);
      expect(codes([issue, back]), `round ${round}`).toEqual(['MORE_SENT_THAN_GIVEN', 'ok']);
      count(seen, issue.code ? 'reversed' : 'sent');
      expect(await shop.numbers(id), `round ${round}`).toEqual(issue.code ? [0, 0, 0, 20, 0] : [12, 12, 12, 20, 0]);
    }
    console.log('issue beside the reversal', seen);
  });

  it('a return beside what comes back: never more returned than was there', async () => {
    const seen: Record<string, number> = {};
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await shop.usualOrder();
      expect(await shop.move(id, { pieces: 12 }, clerks[0])).not.toHaveProperty('code');
      const draft = await shop.draft(id, { kind: 'return', pieces: 10 }, clerks[0]);
      const receipt = await shop.arrived(id, 10);
      const [back, received] = await Promise.all([shop.issues.post(draft, clerks[0]), shop.postReceipt(receipt, clerks[1])]);
      expect(received.code, `round ${round}`).toBeUndefined();
      expect([undefined, 'MORE_THAN_AT_SUPPLIER'], `round ${round}`).toContain(back.code);
      count(seen, back.code ? 'received first' : 'returned first');
      // Returned first, 2 were there, and 8 of the 10 came without having been sent.
      expect(await shop.numbers(id), `round ${round}`).toEqual(back.code ? [12, 2, 2, 10, 0] : [10, 0, 2, 10, 2]);
    }
    console.log('a return beside a receipt', seen);
  });
});
