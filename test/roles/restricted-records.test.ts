import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as chinese from '../../src/translations/zh-Hans/objects/index';
import config from '../fixtures/config';
import type { Role } from '../fixtures/stock-company';
import { openHeldRoom, type HeldRoom } from '../quality/held-room';

type Row = Record<string, any>;
const sets = new Map((config.permissions as Row[]).map((set) => [set.name as string, set]));
/** What somebody holds with one position: everybody has the Employee set too. */
const POSITIONS = (config.positions as Row[]).map(({ name, permissionSets }) => ({ name: name as string, held: [...new Set(['erp_employee', ...permissionSets])].map((set) => sets.get(set)!) }));
/** The platform's own object of people. Every member reads it. */
const READ_BY_ALL = ['sys_user'];

/**
 * Fields in which somebody with a position sees *Restricted record*. A button reads each of them, and the platform takes a button away from whoever may not read a field that it reads (objectstack#46075): they are
 * hidden once that is repaired. ⛔ Any other field that names an object which somebody may not read is hidden: `NAMES_A_RECORD` of src/security/permission-sets.ts. Not looked at here: requests of others, which most
 * people may not open though they read their own, and ids that are kept as text (`source_record`).
 */
const STAYS = [
  'erp_cost_entry.purchase_bill_line',
  'erp_hold.supplier',
  'erp_hold_decision.ledger_row',
  'erp_inspection.customer',
  'erp_inspection.ledger_row',
  'erp_inspection.plan',
  'erp_inspection.supplier',
  'erp_item.preferred_supplier',
  'erp_production_report.receipt_line',
  'erp_purchase_order_line.work_order_operation',
  'erp_purchase_request_line.sales_order_line',
  'erp_purchase_request_line.work_order_material',
  'erp_stock_balance.last_stocktake',
  'erp_stock_movement.customer',
  'erp_stock_movement_line.customer',
  'erp_value_ledger.stock_ledger',
  'erp_work_order.bill',
  'erp_work_order.sales_order_line',
  'erp_work_order_operation.plan',
  'erp_work_order_operation.supplier',
  'erp_work_order_operation.work_center',
];
/** Fields that whoever enters their object cannot write, though they may read the record: the quality manager chooses the plans of an item, and *Copied From* is the system's. */
const NOT_ENTERED = ['erp_item.inspect_when_received', 'erp_item.inspect_when_returned', 'erp_item.inspect_when_made', 'erp_work_order_operation.bill_operation'];

/** With those that no screen shows: whoever reads the object over the API gets them too. */
const references = (config.objects as Row[]).flatMap(({ name: object, fields }) =>
  Object.entries(fields as Record<string, Row>).filter(([, field]) => field.reference).map(([field, { reference, requiredPermissions = [] }]) => ({ object: object as string, field, reference: reference as string, needs: requiredPermissions as string[] })));
/** What somebody who holds these sets may do with each of these fields. Of the sets that name a field, the one that allows the most decides, and those that say nothing of it do not count. */
const seenWith = (held: Row[]) => {
  const reads = (object: string) => READ_BY_ALL.includes(object) || held.some((set) => set.objects?.[object]?.allowRead);
  const may = new Set(held.flatMap((set) => set.systemPermissions ?? []));
  return references.filter(({ object, needs }) => reads(object) && needs.every((one) => may.has(one))).map(({ object, field, reference }) => {
    const says = held.map((set) => set.fields?.[`${object}.${field}`]).filter(Boolean);
    return {
      path: `${object}.${field}`,
      opens: reads(reference), // the record that the field names
      enters: held.some((set) => set.objects?.[object]?.allowCreate || set.objects?.[object]?.allowEdit),
      readable: !says.length || says.some(({ readable }) => readable),
      editable: !says.length || says.some(({ editable }) => editable),
    };
  });
};
const restrictedFor = ({ held }: (typeof POSITIONS)[number]) => seenWith(held).filter(({ opens, readable }) => readable && !opens).map(({ path }) => path);
/** Fields that at least one set hides. */
const HIDDEN = new Set([...sets.values()].flatMap((set) => Object.entries(set.fields ?? {}).filter(([, says]) => !(says as Row).readable).map(([field]) => field)));
/** Whether a button of the object has the name of the field in it, as the platform looks for it: as a word, the handler included. */
const buttonReads = (path: string) => {
  const [object, field] = path.split('.');
  return (config.actions as Row[]).some((action) => action.objectName === object && new RegExp(`(?<![\\w$])${field}(?![\\w$])`).test(JSON.stringify(action)));
};

describe('Fields that name a record which not everybody may open', () => {
  it('show Restricted record only where it is known', () => {
    const found = Object.fromEntries(POSITIONS.map((position) => [position.name, restrictedFor(position)]));
    expect(Object.entries(found).flatMap(([position, fields]) => fields.filter((field) => !STAYS.includes(field)).map((field) => `${field} for ${position}`))).toEqual([]);
    expect(STAYS.filter((field) => !Object.values(found).flat().includes(field)), 'no longer shown to anybody').toEqual([]);
  });

  it('are read by a button where they stay, and by none where they are hidden', () => {
    expect(STAYS.filter((field) => !buttonReads(field))).toEqual([]);
    expect([...HIDDEN].filter(buttonReads)).toEqual([]);
    // The eighteen of `NAMES_A_RECORD` and the four of NOT_ENTERED. Whoever hides another one says so in the manual, on the page *Who May Do What*: a company's own sets have to name it.
    expect(HIDDEN.size).toBe(22);
  });

  // Two sets are enough: one lets somebody read the object, another the record, and a third that says something of the field can only add to it.
  it('are there for whoever may open both records, and can be entered by whoever enters the object, with any two sets', () => {
    const all = [...sets.values()];
    const pairs = all.flatMap((one, at) => all.slice(at).map((other) => [...new Set([one, other])]));
    const wrong = pairs.flatMap((held) => seenWith(held).filter(({ path, opens, enters, readable, editable }) => opens && (!readable || (enters && HIDDEN.has(path) && !editable && !NOT_ENTERED.includes(path))))
      .map(({ path, readable }) => `${path} is ${readable ? 'locked' : 'hidden'} for ${held.map(({ name }) => name).join(' with ')}`));
    // Accounts enters only what adds a cost, and posting refuses a line of a count there. Who sets the cost of what a count found reads counts with the same set.
    const restricted = pairs.flatMap((held) => seenWith([...new Set([sets.get('erp_employee')!, ...held])]).filter(({ path, opens, readable }) => readable && !opens && !STAYS.includes(path)).map(({ path }) => path));
    expect(restricted).toEqual([]);
    expect(wrong).toEqual(['erp_cost_entry_line.count_line is locked for erp_stock_clerk with erp_accounts']);
  });

  it('are named by every set that reads the record, or the one that names it, as soon as one set hides them', () => {
    const missing = references.flatMap(({ object, field, reference }) => {
      const path = `${object}.${field}`;
      if (!HIDDEN.has(path)) return [];
      return [...sets.values()].filter((set) => set.objects?.[object]?.allowRead && !set.fields?.[path]).map((set) => `${set.name} says nothing of ${path}, which names a ${reference}`);
    });
    expect(missing).toEqual([]);
  });

  it('are in the table of *Who May Do What*, in both languages, for who writes a set of their own', () => {
    const objects = new Map((config.objects as Row[]).map((object) => [object.name as string, object]));
    const pages: [string, (object: string, field: string) => string][] = [
      ['erp_setup_roles.md', (object, field) => objects.get(object)!.fields[field].label],
      ['erp_setup_roles.zh-Hans.md', (object, field) => (chinese as Row)[object].fields[field].label],
    ];
    for (const [page, labelOf] of pages) {
      const named = readFileSync(`src/docs/${page}`, 'utf8').split('\n').filter((line) => line.startsWith('|') && line.split('|').length === 4).join('\n');
      const missing = [...HIDDEN].filter((path) => !named.includes(`**${labelOf(...(path.split('.') as [string, string]))}**`));
      expect(missing, page).toEqual([]);
      // The lines of receipts have fields with the same names.
      for (const path of ['erp_purchase_order_cost.purchase_order_line', 'erp_production_report_cost.report'])
        expect(named.split(`**${labelOf(...(path.split('.') as [string, string]))}**`).length - 1, `${path} on ${page}`).toBe(2);
    }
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

    it('what a cost belongs to is there for who reads that too, and not for who only sees costs', async () => {
      const { lines: [purchase_order_line] } = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'LEG', quantity: 5 }] });
      await room.received({ with: 'BOARDMILL', lines: [{ for: purchase_order_line, quantity: 5 }] });
      const [{ id: stock_ledger, item, unit, ledger_date, source_object, source_record, source_line_number, source_document_number }] = await room.rows('erp_stock_ledger', { item: room.idOf('LEG') });
      const { id: item_cost } = await room.asSystem('erp_item_cost', { item, unit });
      const missing = await room.asSystem('erp_goods_without_cost', { item_cost, item, unit, ledger_date, quantity: 5, stock_ledger, source_object, source_record, source_line_number, source_document_number });
      const expected = await room.asSystem('erp_purchase_order_cost', { purchase_order_line, valid_from: ledger_date, ordered_quantity: 5, unit, exchange_rate: 1, confirmed_at: new Date().toISOString() });
      for (const [object, { id }, field, names] of [['erp_goods_without_cost', missing, 'stock_ledger', stock_ledger], ['erp_purchase_order_cost', expected, 'purchase_order_line', purchase_order_line]] as [string, Row, string, string][]) {
        expect(await read('manager', object, id), object).toMatchObject({ [field]: names });
        const seen = await read('seesCosts', object, id);
        expect(seen, object).toMatchObject({ unit });
        expect(seen, object).not.toHaveProperty(field);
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
