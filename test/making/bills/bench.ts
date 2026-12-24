import { expect } from 'vitest';
import type { Role } from '../../fixtures/stock-company';
import { openWorkshop, type BillOf } from '../workshop';

export const BILL = 'erp_bill_of_materials';
export const LINE = 'erp_bill_of_materials_line';
export const OPERATION = 'erp_bill_of_materials_operation';

/** What a button answers when it refuses. */
export const refused = (code: string, message: string) => ({ ok: false, code, message });
/** The same of a record that is not saved. The platform keeps the code of a hook to itself, so only the sentence tells which one it is. */
export const notSaved = (message: string) => ({ ok: false, status: 400, message });

/** The workshop with what a test of bills says often. */
export const openBench = async (...app: Parameters<typeof openWorkshop>) => {
  const room = await openWorkshop(...app);
  const { rows, call, press, idOf } = room;
  const row = async (object: string, id: string) => (await rows(object, { id }))[0];
  const bill = (id: string) => row(BILL, id);
  const activate = (id: string, by: Role = 'production') => press(BILL, 'erp_activate_bill', id, by);
  const newVersion = (id: string, by: Role = 'production') => press(BILL, 'erp_new_bill_version', id, by);
  const activated = async (id: string) => expect(await activate(id)).toMatchObject({ ok: true });
  return {
    ...room,
    row,
    bill,
    linesOf: async (id: string) => (await rows(LINE, { bill: id })).sort((a, b) => a.line_number - b.line_number),
    operationsOf: async (id: string) => (await rows(OPERATION, { bill: id })).sort((a, b) => a.operation_number - b.operation_number),
    statuses: (ids: string[]) => Promise.all(ids.map(async (id) => (await bill(id)).status)),
    activate,
    newVersion,
    activated,
    /** Saves a bill and activates it. */
    async active(given: BillOf) {
      const saved = await room.draftBill(given);
      await activated(saved.id);
      return saved;
    },
    /** Presses New Version, and answers the id of the draft. */
    async versionOf(id: string) {
      const answer = await newVersion(id);
      expect(answer).toMatchObject({ ok: true });
      return answer.data.id as string;
    },
    edit: (object: string, id: string, values: Record<string, unknown>) => call('production', 'PATCH', `/data/${object}/${id}`, values),
    addLine: (id: string, line: Record<string, unknown>) => call('production', 'POST', `/data/${LINE}`, { bill: id, ...line, item: idOf(String(line.item)) }),
    /** Changes an item, by its code, as whoever keeps the master data. */
    item: (code: string, values: Record<string, unknown>) => call('masterData', 'PATCH', `/data/erp_item/${idOf(code)}`, values),
    /** Rule 102: whatever was pressed, an item has at most one active version, and that is the one with a key. */
    async holds() {
      await room.workAddsUp();
      const bills = await rows(BILL);
      const active = bills.filter(({ status }) => status === 'active').map(({ item }) => item);
      expect(active).toHaveLength(new Set(active).size);
      for (const { item, status, active_key } of bills) expect(active_key ?? null).toBe(status === 'active' ? item : null);
    },
  };
};
