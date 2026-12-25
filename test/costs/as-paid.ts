import { day } from '../fixtures/stock-company';
import type { Costingroom } from './costing-room';

const SIDES = {
  sales: { payment: 'erp_customer_payment', item: 'receivable', party: 'customer' },
  purchase: { payment: 'erp_supplier_payment', item: 'payable', party: 'supplier' },
} as const;
interface Paid {
  with: string;
  on: number;
  amount: number;
  currency?: string;
  account?: string;
  /** What the bank shows in the currency of the account. */
  account_amount?: number;
  /** What it is for. What is left is a deposit when `order` is there. */
  settles?: { item: string; amount: number; writes_off?: number; reason?: string }[];
  order?: string;
}

/**
 * What customers and suppliers owe, and payments, as Post leaves them.
 * ⛔ Only until payments are here (card 5 of stage 3): then the tests press their buttons.
 */
export const paying = (room: Costingroom) => {
  const engine = room.stack.kernel.getService<any>('objectql');
  const write = async (object: string, values: Record<string, unknown>): Promise<string> => (await engine.insert(object, values, { context: { isSystem: true } })).id;
  let number = 0;
  const acts = {
    /** An open item with its first entry. */
    async owes(side: keyof typeof SIDES, { with: party, on, amount, currency = 'USD', kind = 'bill', source_object = `erp_${side}_bill`, source_record = 'none' }: Pick<Paid, 'with' | 'on' | 'amount' | 'currency'> & { kind?: string; source_object?: string; source_record?: string }) {
      const { item, party: field } = SIDES[side];
      const source = { source_object, source_record, source_document_number: `X-${++number}` };
      const id = await write(`erp_${item}`, { [field]: room.idOf(party), kind, item_date: day(on), due_date: day(on), currency, amount, open_amount: amount, ...source });
      await acts.entered(side, id, { kind: 'posted', on, amount, currency, ...source });
      return id;
    },
    async entered(side: keyof typeof SIDES, item: string, { on, ...values }: { on: number; kind: string; amount: number; currency: string; [field: string]: unknown }) {
      const { posted_by } = { posted_by: (await room.rows('sys_user'))[0].id };
      await write(`erp_${SIDES[side].item}_entry`, { [SIDES[side].item]: item, entry_date: day(on), posted_by, posted_at: new Date().toISOString(), ...values });
    },
    async paid(side: keyof typeof SIDES, { with: party, on, amount, currency = 'USD', account = 'Bank', account_amount, settles = [], order }: Paid) {
      const { payment, party: field } = SIDES[side];
      const [{ currency: account_currency }] = await room.rows('erp_money_account', { id: room.idOf(account) });
      const id = await write(payment, {
        [field]: room.idOf(party), kind: side === 'sales' ? 'received' : 'paid', status: 'posted', payment_date: day(on), money_account: room.idOf(account), currency, amount, account_currency, ...(account_amount && { account_amount }),
      });
      const source = { source_object: payment, source_record: id, source_document_number: `P-${++number}` };
      const settled = settles.reduce((sum, line) => sum + line.amount, 0);
      if (settled) {
        const item = await acts.owes(side, { with: party, on, amount: -settled, currency, kind: 'payment', source_object: payment, source_record: id });
        await acts.entered(side, item, { kind: 'matched', on, amount: settled, currency, ...source });
      }
      for (const { item, amount: taken, writes_off, reason } of settles) {
        await acts.entered(side, item, { kind: 'matched', on, amount: -taken, currency, ...source });
        if (writes_off) await acts.entered(side, item, { kind: 'written_off', on, amount: -writes_off, currency, reason, ...source });
      }
      if (order || amount > settled) await acts.owes(side, { with: party, on, amount: settled - amount, currency, kind: order ? 'deposit' : 'payment', source_object: payment, source_record: id });
      return id;
    },
  };
  return acts;
};
