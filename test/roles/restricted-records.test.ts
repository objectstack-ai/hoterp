import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import type { Role } from '../fixtures/stock-company';
import { openHeldRoom, type HeldRoom } from '../quality/held-room';

type Row = Record<string, any>;
const sets = new Map((config.permissions as Row[]).map((set) => [set.name as string, set]));
/** What somebody holds with one position: everybody has the Employee set too. */
const POSITIONS = (config.positions as Row[]).map(({ name, permissionSets }) => ({ name: name as string, held: [...new Set(['erp_employee', ...permissionSets])].map((set) => sets.get(set)!) }));
/** The platform's own object of people. Every member reads it. */
const READ_BY_ALL = ['sys_user'];

/** `button`: a button reads the field, and the platform takes a button away from whoever may not read a field that it reads (objectstack#46075). It is hidden once that is repaired. */
const button = 'button';
/** `added`: the object is read through *Sees Costs*, and by sets that read the record as well. Whoever holds *Sees Costs* beside a position that does not read the record sees *Restricted record* here: Sales in the stock ledger row of a value row, Accounts in the report of an hour's cost, an inspector in the order line of an order's cost. No button reads these three, so the rule of `NAMES_A_RECORD` can hide them: that is still to do. */
const added = 'added';
/** Fields in which somebody with a position sees *Restricted record*, and why. ⛔ A new one is hidden (`NAMES_A_RECORD` of src/security/permission-sets.ts) unless one of these reasons holds. */
const STAYS: Record<string, typeof button | typeof added> = {
  'erp_cost_entry.purchase_bill_line': button,
  'erp_hold.supplier': button,
  'erp_hold_decision.ledger_row': button,
  'erp_inspection.customer': button,
  'erp_inspection.ledger_row': button,
  'erp_inspection.plan': button,
  'erp_inspection.supplier': button,
  'erp_item.preferred_supplier': button,
  'erp_production_report.receipt_line': button,
  'erp_purchase_order_line.work_order_operation': button,
  'erp_purchase_request_line.sales_order_line': button,
  'erp_purchase_request_line.work_order_material': button,
  'erp_stock_balance.last_stocktake': button,
  'erp_stock_movement.customer': button,
  'erp_stock_movement_line.customer': button,
  'erp_work_order.bill': button,
  'erp_work_order.sales_order_line': button,
  'erp_work_order_operation.plan': button,
  'erp_work_order_operation.supplier': button,
  'erp_work_order_operation.work_center': button,
  'erp_production_report_cost.report': added,
  'erp_purchase_order_cost.purchase_order_line': added,
  'erp_value_ledger.stock_ledger': added,
};

const references = (config.objects as Row[]).flatMap(({ name: object, fields }) =>
  Object.entries(fields as Record<string, Row>).filter(([, field]) => field.reference && !field.hidden).map(([field, { reference, requiredPermissions = [] }]) => ({ object: object as string, field, reference: reference as string, needs: requiredPermissions as string[] })));
const restrictedFor = ({ held }: (typeof POSITIONS)[number]) => {
  const reads = (object: string) => READ_BY_ALL.includes(object) || held.some((set) => set.objects?.[object]?.allowRead);
  const may = new Set(held.flatMap((set) => set.systemPermissions ?? []));
  return references.filter(({ object, field, reference, needs }) => {
    const says = held.map((set) => set.fields?.[`${object}.${field}`]).filter(Boolean);
    return reads(object) && !reads(reference) && needs.every((one) => may.has(one)) && (!says.length || says.some(({ readable }) => readable));
  }).map(({ object, field }) => `${object}.${field}`);
};
/** Whether a button of the object has the name of the field in it, as the platform looks for it: as a word, the handler included. */
const buttonReads = (path: string) => {
  const [object, field] = path.split('.');
  return (config.actions as Row[]).some((action) => action.objectName === object && new RegExp(`(?<![\\w$])${field}(?![\\w$])`).test(JSON.stringify(action)));
};

describe('Fields that name a record which not everybody may open', () => {
  it('show Restricted record only where it is known, and why', () => {
    const found = Object.fromEntries(POSITIONS.map((position) => [position.name, restrictedFor(position)]));
    expect(Object.entries(found).flatMap(([position, fields]) => fields.filter((field) => !(field in STAYS)).map((field) => `${field} for ${position}`))).toEqual([]);
    expect(Object.keys(STAYS).filter((field) => !Object.values(found).flat().includes(field)), 'no longer shown to anybody').toEqual([]);
  });

  it('are read by a button where that is the reason, and by none where they are hidden', () => {
    expect(Object.entries(STAYS).filter(([field, why]) => (why === button) !== buttonReads(field)).map(([field]) => field)).toEqual([]);
    const hidden = new Set([...sets.values()].flatMap((set) => Object.entries(set.fields ?? {}).filter(([, says]) => !(says as Row).readable).map(([field]) => field)));
    expect(hidden.size).toBeGreaterThan(10);
    expect([...hidden].filter(buttonReads)).toEqual([]);
  });

  it('are named by every set that reads the record, or the one that names it, as soon as one set hides them', () => {
    const missing = references.flatMap(({ object, field, reference }) => {
      const path = `${object}.${field}`;
      if (![...sets.values()].some((set) => set.fields?.[path]?.readable === false)) return [];
      return [...sets.values()].filter((set) => set.objects?.[object]?.allowRead && !set.fields?.[path]).map((set) => `${set.name} says nothing of ${path}, which names a ${reference}`);
    });
    expect(missing).toEqual([]);
  });

  describe('over REST', () => {
    let room: HeldRoom;
    beforeAll(async () => {
      const clerk = sets.get('erp_stock_clerk')!;
      const own = (name: string, fields: Row = {}) => ({ ...clerk, name, label: name, fields });
      const names = own('own_names_order_line', { 'erp_delivery_line.order_line': { readable: true, editable: true } });
      room = await openHeldRoom({ ...config, permissions: [...config.permissions!, own('own_names_nothing'), names] } as unknown as Parameters<typeof openHeldRoom>[0]);
    });
    afterAll(() => room?.close());
    const read = async (by: Role, object: string, id: string) => (await room.call(by, 'GET', `/data/${object}/${id}`)).data.record as Row;

    it('the order of a receipt and of a delivery is there for who reads orders, and not for an inspector', async () => {
      const bought = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'LEG', quantity: 5 }] });
      const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: bought.lines[0], quantity: 5 }] });
      const sold = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'LEG', quantity: 2 }] });
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: sold.lines[0], quantity: 2 }] });
      const [came, went] = [receipt.lines[0], delivery.lines[0]] as string[];
      for (const by of ['clerk', 'purchasing', 'accounts'] as Role[]) expect(await read(by, 'erp_purchase_receipt_line', came), by).toMatchObject({ order_line: bought.lines[0], purchase_order: bought.id });
      for (const by of ['clerk', 'sales', 'accounts'] as Role[]) expect(await read(by, 'erp_delivery_line', went), by).toMatchObject({ order_line: sold.lines[0], sales_order: sold.id });
      for (const by of ['inspector', 'qualityManager'] as Role[]) {
        const [line, sent] = [await read(by, 'erp_purchase_receipt_line', came), await read(by, 'erp_delivery_line', went)];
        expect([line.quantity, sent.quantity].map(Number), by).toEqual([5, 2]);
        for (const [row, fields] of [[line, ['order_line', 'purchase_order']], [sent, ['order_line', 'sales_order']]] as [Row, string[]][]) for (const field of fields) expect(row, `${by} ${field}`).not.toHaveProperty(field);
      }
    });

    // What the page *Who May Do What* tells an administrator to write in a set of their own.
    it('a set of the company enters deliveries beside Inspector when it names Order Line as a field to edit, and not without', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
      const { lines: [order_line] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 3 }] });
      const enters = async (...held: string[]) => {
        const email = `${held.join('.')}@example.com`;
        (room.tokens as Row)[email] = await room.stack.signUp(email);
        const [{ id: user_id }] = await room.rows('sys_user', { email });
        for (const permission_set of held) await room.stack.seed('sys_user_permission_set', [{ user_id, permission_set }]);
        const { data: head } = await room.call(email as Role, 'POST', '/data/erp_delivery', { customer: room.idOf('NORTH'), warehouse: room.idOf('MAIN') });
        return (await room.call(email as Role, 'POST', '/data/erp_delivery_line', { delivery: head.id, order_line, quantity: 1 })).status;
      };
      expect([await enters('own_names_nothing'), await enters('own_names_nothing', 'erp_inspector'), await enters('own_names_order_line', 'erp_inspector')]).toEqual([201, 403, 201]);
    });
  });
});
