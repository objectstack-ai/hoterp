import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import type { AccountsOffice, runAccountsOffice } from './accounts-office';

type Office = Pick<AccountsOffice, 'create' | 'idOf' | 'rows' | 'press' | 'pressTicked' | 'draftSalesBill'> | Awaited<ReturnType<typeof runAccountsOffice>>;
export interface PaymentLineOf {
  /** The bill, credit or payment whose open item it is, or the open item itself. */
  for?: string;
  /** The order that is paid for in advance. */
  order?: string;
  amount: number;
  written_off?: number;
  write_off_reason?: string;
}
export interface PaymentOf {
  /** A customer or a supplier: NORTH unless the example says otherwise. */
  with?: string;
  amount: number;
  date?: string;
  lines?: PaymentLineOf[];
  [field: string]: unknown;
}

/** What a test of payments does, on top of the accounts office: money comes in and goes out, and what is open is looked at. For suppliers the app needs the probes of probes.ts. */
export const till = (office: Office, side: 'sales' | 'purchase' = 'sales') => {
  const { create, idOf, rows, press, pressTicked } = office;
  const [party, item, payment, bill] = side === 'sales' ? ['customer', 'receivable', 'erp_customer_payment', 'erp_sales_bill'] : ['supplier', 'payable', 'erp_supplier_payment', 'erp_purchase_bill'];
  const itemsOf = (document: string) => rows(`erp_${item}`, { source_record: document });
  /** The open item of a document: its own, and not one of its deposits. */
  const itemOf = async (document: string) => {
    const found = await itemsOf(document);
    return ((found.find(({ kind }) => kind !== 'deposit') ?? found[0])?.id as string) ?? document;
  };
  const ok = (answer: Awaited<ReturnType<typeof press>>) => { if (!answer.ok) assert.fail(`${answer.status} ${answer.code} ${answer.message}`); return answer; };
  const desk = {
    itemsOf,
    itemOf,
    async draftPayment({ with: code = side === 'sales' ? 'NORTH' : 'MILL', date, lines = [], ...others }: PaymentOf, by: Role | User = 'accounts') {
      const saved = await create(by, payment, { [party]: idOf(code), money_account: idOf('Bank'), ...(date ? { payment_date: date } : {}), ...others });
      const ids: string[] = [];
      for (const { for: document, ...line } of lines)
        ids.push((await create(by, `${payment}_line`, { [payment.slice(4)]: saved.id, ...(document ? { [item]: await itemOf(document) } : {}), ...line })).id);
      return { id: saved.id as string, number: saved.payment_number as string, lines: ids };
    },
    postPayment: (id: string, by: Role | User = 'accounts') => press(payment, `erp_post_${payment.slice(4)}`, id, by),
    reversePayment: (id: string, params: Record<string, unknown> = {}, by: Role | User = 'accountsManager') => press(payment, `erp_reverse_${payment.slice(4)}`, id, by, params),
    propose: (id: string, by: Role | User = 'accounts') => press(payment, `erp_propose_${item}s`, id, by),
    async paid(values: PaymentOf) {
      const draft = await desk.draftPayment(values);
      ok(await desk.postPayment(draft.id));
      return draft;
    },
    match: async (documents: string[], by: Role | User = 'accounts') => pressTicked(`erp_${item}`, `erp_match_${item}s`, await Promise.all(documents.map(itemOf)), by),
    writeOff: async (documents: string[], reason: string, by: Role | User = 'accounts', amount?: number) =>
      pressTicked(`erp_${item}`, `erp_write_off_${item}s`, await Promise.all(documents.map(itemOf)), by, { reason, ...(amount === undefined ? {} : { amount }) }),
    undo: (entry: string, by: Role | User = 'accounts') => press(`erp_${item}_entry`, `erp_undo_${item}_entry`, entry, by),
    undoTicked: (entries: string[], by: Role | User = 'accounts') => pressTicked(`erp_${item}_entry`, `erp_undo_${item}_entry`, entries, by),
    /** The entries of a document's open item, in the order they were written, without those that it was posted with. */
    settledOn: async (document: string) => {
      const found = await rows(`erp_${item}_entry`, { [item]: await itemOf(document) });
      return found.filter(({ kind }) => kind !== 'posted').sort((a, b) => Number(new Date(a.posted_at)) - Number(new Date(b.posted_at)));
    },
    /** What is open on a document, deposits included: `[-400, -600]`, and a number when it is one item. */
    async open(document: string): Promise<number | number[]> {
      const found = (await itemsOf(document)).sort((a, b) => (a.source_line_number ?? 0) - (b.source_line_number ?? 0)).map(({ open_amount }) => Number(open_amount));
      return found.length === 1 ? found[0] : found;
    },
    /** What a customer owes, or a supplier is owed: rule 83. */
    balance: async (code: string) => added((await rows(`erp_${item}`, { [party]: idOf(code) })).map(({ open_amount }) => open_amount)),
    /** What was open on a document's item at the end of a day. */
    async openOn(document: string, date: string) {
      const entries = await rows(`erp_${item}_entry`, { [item]: await itemOf(document) });
      return added(entries.filter(({ entry_date }) => dayOf(entry_date) <= date).map(({ amount }) => amount));
    },
    /**
     * What holds after every test, whatever was pressed: the open amount is the sum of the entries, on no day more than the item or with the other sign, and a match adds up to nothing. What was paid, credited
     * and written off is what the entries say, and with what is open it comes to the amount, unless the document was reversed.
     */
    async addsUp() {
      const entries = await rows(`erp_${item}_entry`);
      const items = await rows(`erp_${item}`);
      const kindOf = (id: string) => items.find((one) => one.id === id)?.kind as string;
      const isMoney = (kind: string) => kind === 'payment' || kind === 'deposit';
      for (const { id, kind, amount, open_amount, item_date, source_document_number: number, ...parts } of items) {
        const own = entries.filter((entry) => entry[item] === id);
        assert.equal(added(own.map((entry) => entry.amount)), Number(open_amount), `what is open on ${number}`);
        assert.deepEqual(own.filter(({ kind }) => kind === 'posted').map((entry) => [Number(entry.amount), dayOf(entry.entry_date)]), [[Number(amount), dayOf(item_date)]], `how ${number} was posted`);
        const settled = (as: (entry: Record<string, any>) => boolean) => added(own.filter(as).map((entry) => -entry.amount));
        const matched = own.filter((entry) => entry.kind === 'matched');
        for (const { settled_with } of matched) assert.ok(kindOf(settled_with), `${number} says what it was matched with`);
        const others = matched.filter((entry) => kind !== 'reversal' && kindOf(entry.settled_with) !== 'reversal');
        const withMoney = (entry: Record<string, any>) => others.includes(entry) && (isMoney(kind) || isMoney(kindOf(entry.settled_with)));
        const [paid, credited, written_off] = [settled(withMoney), settled((entry) => others.includes(entry) && !withMoney(entry)), settled((entry) => entry.kind === 'written_off')];
        assert.deepEqual([parts.paid_amount, parts.credited_amount, parts.written_off_amount].map((part) => added([part ?? 0])), [paid, credited, written_off], `what settled ${number}`);
        if (others.length === matched.length) assert.equal(added([open_amount, paid, credited, written_off]), Number(amount), `the parts of ${number}`);
        for (const date of new Set(own.map((entry) => dayOf(entry.entry_date)))) {
          const then = added(own.filter((entry) => dayOf(entry.entry_date) <= date).map((entry) => entry.amount));
          assert.ok(then * Number(amount) >= 0 && Math.abs(then) <= Math.abs(Number(amount)), `${number} on ${date}: ${then} of ${amount}`);
        }
      }
      const matches = new Map<string, Record<string, any>[]>();
      for (const entry of entries.filter(({ kind }) => kind === 'matched')) matches.set(entry.match_number, [...(matches.get(entry.match_number) ?? []), entry]);
      for (const [number, both] of matches) {
        assert.equal(added(both.map(({ amount }) => amount)), 0, `the match ${number}`);
        assert.ok([2, 4].includes(both.length), `the match ${number} has ${both.length} entries`);
      }
    },
  };
  return {
    ...desk,
    /** A posted bill of so much without tax, or a credit that names no bill. Answers its id. */
    async owes({ with: code = 'NORTH', amount, date, due, ...others }: { with?: string; amount: number; date?: string; due?: string; [field: string]: unknown }) {
      assert.equal(side, 'sales', 'probes post bills to customers only');
      const { id } = await office.draftSalesBill({
        with: code, ...(date ? { bill_date: date } : {}), ...(due ? { due_date: due } : {}), ...(amount < 0 ? { kind: 'credit' } : {}), ...others, lines: [{ price: Math.abs(amount) }],
      });
      ok(await press(bill, 'erp_post_sales_bill', id, 'accountsManager'));
      return id;
    },
    /** Reverses a bill as of today. Answers the id of the reversal. */
    async reverseBill(id: string) {
      const [{ kind }] = await rows(bill, { id });
      ok(await press(bill, 'erp_reverse_sales_bill', id, 'accountsManager'));
      return (await rows(bill, { reverses: id }))[0].id as string;
    },
  };
};
export type Till = ReturnType<typeof till>;

const dayOf = (date: unknown) => (date instanceof Date ? new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString() : String(date)).slice(0, 10);
/** To a thousandth, the smallest coin there is: dinars have three decimals. */
const added = (amounts: unknown[]) => Math.round(amounts.reduce((sum: number, amount) => sum + Number(amount) * 1000, 0)) / 1000 || 0;
