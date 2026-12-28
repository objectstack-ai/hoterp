import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { exporting } from '../money/export/acts';
import { runCrediting } from '../money/credits/acts';
import { till, type Till } from '../money/till';

const DOCUMENTS = [['erp_sales_bill', 'bill_number', 'sales_bills'], ['erp_customer_payment', 'payment_number', 'customer_payments']] as const;

/** "No document is ever in two exports or in none": rule 90 of docs/stages/03/design.md, while others work beside an export. */
describe('Exports while others post, export and take back, on PostgreSQL', () => {
  let office: Awaited<ReturnType<typeof runCrediting>> & ReturnType<typeof exporting>;
  let desk: Till;
  let people: User[];
  beforeAll(async () => {
    const room = await runCrediting();
    office = { ...room, ...exporting(room) };
    desk = till(room);
    people = await room.app.users(12, 'erp_accounts');
  }, 300_000);
  afterAll(() => office?.close());

  const ROUNDS = Array.from({ length: 20 }, (_, i) => i + 1);
  const said = ({ ok, status, code, message }: Answer) => (ok ? 'ok' : `${status} ${code} ${message}`);
  /** Presses until no other export is in the way. */
  const last = async () => {
    for (let tries = 0; ; tries++) {
      const answer = await office.make();
      if (answer.ok || tries > 50) return expect(answer, said(answer)).toMatchObject({ ok: true, data: { status: 'made' } });
      expect(answer.code).toBe('EXPORT_BUSY');
      await new Promise((done) => setTimeout(done, 100));
    }
  };

  /** Everything posted is in one export, or its opposite document was posted in the same month and neither is in one. The files say what is in it, once. */
  const allIsIn = async () => {
    const exports = new Map((await office.rows('erp_accounting_export')).map((row) => [row.id as string, row]));
    expect([...exports.values()].filter(({ status, busy }) => busy || !['made', 'taken_back'].includes(status))).toEqual([]);
    const files = new Map((await office.rows('erp_export_file')).map((file) => [file.id as string, file]));
    const written = (await office.rows('erp_export_row')).map((row) => ({ ...row, file: files.get(row.export_file)! }) as Record<string, any>);
    for (const [object, number, sheet] of DOCUMENTS) {
      const documents = await office.rows(object);
      const told = written.filter(({ file }) => file.sheet === sheet).map((row) => `${row.document} ${row.file.accounting_export}`);
      expect(told.sort()).toEqual(documents.filter((one) => one.accounting_export).map((one) => `${one[number]} ${one.accounting_export}`).sort());
      for (const one of documents) {
        if (one.accounting_export) expect(exports.get(one.accounting_export)!.status, one[number]).toBe('made');
        else if (one.status !== 'draft') {
          const other = documents.find(({ id, reverses }) => id === one.reverses || reverses === one.id);
          expect(other, `${one[number]} is in no export`).toBeTruthy();
          expect(other!.accounting_export, `${one[number]} is in no export, and ${other![number]} is`).toBeNull();
        }
      }
    }
    // A match, and an Undo, is in one export, and only when what it matches is in it or in one before.
    const entries = new Map((await office.rows('erp_receivable_entry')).map((entry) => [entry.id as string, entry]));
    const items = new Map((await office.rows('erp_receivable')).map((item) => [item.id as string, item]));
    const exportOf = new Map<string, string | null>();
    for (const [object] of DOCUMENTS) for (const one of await office.rows(object)) exportOf.set(one.id, one.accounting_export);
    const matched = new Map((await office.rows('erp_export_match')).map((row) => [row.receivable_entry as string, row.accounting_export as string]));
    expect(matched.size).toBe((await office.rows('erp_export_match')).length);
    const numberOf = (id: string) => String(exports.get(id)!.export_number);
    for (const [id, entry] of entries) {
      if (entry.kind !== 'matched') continue;
      const both = [...entries.values()].filter((one) => one.match_number === entry.match_number && Boolean(one.reverses) === Boolean(entry.reverses));
      const inExports = both.map((one) => exportOf.get(items.get(one.receivable)!.source_record));
      const undo = [...entries.values()].find((one) => one.reverses === id || one.id === entry.reverses);
      if (matched.has(id)) {
        expect(both.map((one) => matched.get(one.id)), entry.match_number).toEqual(both.map(() => matched.get(id)));
        for (const one of inExports) expect(one && numberOf(one) <= numberOf(matched.get(id)!), entry.match_number).toBe(true);
      } else if (inExports.every(Boolean)) expect(undo && !matched.has(undo.id), `${entry.match_number} is in no export`).toBe(true);
    }
  };

  it('two exports at once', async () => {
    for (const round of ROUNDS) {
      const bills = await Promise.all([1, 2, 3].map((amount) => desk.owes({ amount: 10 * amount })));
      await desk.paid({ amount: 25, lines: [{ for: bills[2], amount: 25 }] });
      const answers = await Promise.all([office.make(undefined, people[0]), office.make(undefined, people[1])]);
      const others = answers.filter(({ ok, code }) => !ok && code !== 'EXPORT_BUSY');
      expect(others.map(said), `round ${round}`).toEqual([]);
      expect(answers.some(({ ok }) => ok), `round ${round}`).toBe(true);
    }
    await last();
    await allIsIn();
  }, 300_000);

  it('an export beside those who post, match, undo and reverse', async () => {
    const REFUSED = ['NOT_MATCHED', 'NOT_UNDONE', 'ALREADY_REVERSED', 'PAYMENT_NOT_POSTED', 'BILL_NOT_POSTED', 'EXPORT_BUSY'];
    for (const round of ROUNDS) {
      const bills = await Promise.all([1, 2, 3, 4].map((amount) => desk.owes({ amount: 10 * amount })));
      const payments = await Promise.all([5, 15].map((amount) => desk.paid({ amount })));
      const drafts = await Promise.all([1, 2, 3].map((i) => desk.draftPayment({ amount: i, lines: [{ for: bills[i], amount: i }] })));
      const later = await Promise.all([1, 2, 3].map(() => office.draftSalesBill({ lines: [{ price: 7 }] })));
      const entries = (await office.rows('erp_receivable_entry')).filter(({ kind, reverses }) => kind === 'matched' && !reverses).slice(-4);
      const answers = await Promise.all([
        office.make(undefined, people[0]),
        ...drafts.map(({ id }, i) => desk.postPayment(id, people[1 + i])),
        ...later.map((bill, i) => office.postBill(bill, people[4 + i])),
        desk.match([bills[0], payments[0].id], people[7]), desk.match([bills[1], payments[1].id], people[8]),
        ...entries.slice(0, 2).map(({ id }, i) => desk.undo(id, people[9 + i])),
        office.reverseBill({ id: bills[3] }), office.reverseBill({ id: bills[1] }), desk.reversePayment(payments[0].id),
      ]);
      expect(answers.filter(({ ok, code }) => !ok && !REFUSED.includes(code!)).map(said), `round ${round}`).toEqual([]);
      expect(answers[0], `round ${round} ${said(answers[0])}`).toMatchObject({ ok: true });
    }
    await last();
    await allIsIn();
    await desk.addsUp();
  }, 300_000);

  it('an export beside Take Back', async () => {
    let takenBack = 0;
    for (const round of ROUNDS) {
      await desk.owes({ amount: round });
      await last();
      await desk.owes({ amount: round });
      const [newest] = (await office.rows('erp_accounting_export')).filter(({ status }) => status === 'made').sort((a, b) => (a.export_number < b.export_number ? 1 : -1));
      // Now the one comes first and now the other.
      const after = (wait: number) => new Promise((done) => setTimeout(done, wait));
      const [back, made] = await Promise.all([after(round % 4 === 1 ? 40 : 0).then(() => office.takeBack(newest.id)), after(round % 4 === 3 ? 40 : 0).then(() => office.make(undefined, people[0]))]);
      for (const [answer, codes] of [[back, ['EXPORT_BUSY', 'EXPORT_NOT_NEWEST']], [made, ['EXPORT_BUSY']]] as const) if (!answer.ok) expect(codes, `round ${round} ${said(answer)}`).toContain(answer.code);
      expect(back.ok || made.ok, `round ${round}`).toBe(true);
      if (back.ok) takenBack++;
    }
    expect(takenBack).toBeGreaterThan(0);
    expect(takenBack).toBeLessThan(ROUNDS.length);
    await last();
    await allIsIn();
  }, 300_000);
});
