import assert from 'node:assert/strict';
import { day } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { accountsOffice, type BillLineOf } from '../money/accounts-office';
import { billingFromSuppliers } from '../money/bills/supplier-acts';
import type { Costingroom } from './costing-room';

export interface Billed {
  id: string;
  number: string;
  lines: string[];
}

/** Bills and credits from MILL, dated so many days from today, in the room of costs: entered by Accounts, with their paper, and posted. */
export const billing = async (room: Pick<Costingroom, 'create' | 'know' | 'idOf' | 'rows' | 'press' | 'pressTicked' | 'call' | 'draftOrder'>) => {
  const office = { ...room, ...accountsOffice(room) };
  const suppliers = billingFromSuppliers(office as unknown as Parameters<typeof billingFromSuppliers>[0]);
  room.know('Freight', (await room.create('accountsManager', 'erp_bill_category', { name: 'Freight' })).id);
  const well = (answer: Answer) => {
    assert.ok(answer.ok, `${answer.status} ${answer.code} ${answer.message}`);
    return answer.data;
  };
  const drafted = async (on: number, lines: BillLineOf[], header: Record<string, unknown> = {}): Promise<Billed> => {
    const { id, lines: ids } = await office.draftPurchaseBill({ bill_date: day(on), ...header, lines });
    await suppliers.withPaper({ id });
    return { id, number: (await suppliers.head({ id })).bill_number, lines: ids };
  };
  /** Purchasing accepts what is not as it was ordered. */
  const post = async (bill: Billed, by?: User) => {
    const answer = await suppliers.postBill(bill, by);
    if (answer.code !== 'DIFFERENCE_NOT_ACCEPTED') return answer;
    well(await suppliers.accept(bill));
    return suppliers.postBill(bill, by);
  };
  const posted = async (bill: Billed) => {
    well(await post(bill));
    return bill;
  };
  return {
    drafted,
    /** Answers what Post answered. */
    post,
    billed: async (on: number, lines: BillLineOf[], header?: Record<string, unknown>) => posted(await drafted(on, lines, header)),
    credited: async (on: number, lines: BillLineOf[], header?: Record<string, unknown>) => posted(await drafted(on, lines, { kind: 'credit', ...header })),
    credit: async (on: number, lines: BillLineOf[]) => post(await drafted(on, lines, { kind: 'credit' })),
    reverse: (bill: { id: string }, on: number) => suppliers.reverseBill(bill, day(on)),
    reversed: async (bill: { id: string }, on: number) => well(await suppliers.reverseBill(bill, day(on))) as { id: string; bill_number: string },
  };
};
