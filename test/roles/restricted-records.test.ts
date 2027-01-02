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
 * Buttons that a hidden field may take away, with why: *Print* of a complaint makes a letter to the supplier, so it is not for whoever may not see suppliers.
 */
const TAKEN_ON_PURPOSE = ['erp_hold.supplier'];
/** Fields that whoever enters their object cannot write, though they may read the record: the quality manager chooses the plans of an item, and *Copied From* is the system's. */
const NOT_ENTERED = ['erp_item.inspect_when_received', 'erp_item.inspect_when_returned', 'erp_item.inspect_when_made', 'erp_work_order_operation.bill_operation'];

/**
 * Ids of documents of any kind, which are kept as text: the costs say where they come from as the stock ledger does, and whoever reads that may know it. Not looked at here: requests of others, which most
 * people may not open though they read their own, and the other ids that are kept as text (`source_record` of the stock ledger, open items, inspections and held goods, `document_record` of the decisions on them).
 */
const AS_TEXT: Record<string, string> = { 'erp_value_ledger.source_record': 'erp_stock_ledger', 'erp_value_ledger.source_line': 'erp_stock_ledger', 'erp_goods_without_cost.source_record': 'erp_stock_ledger', 'erp_production_loss.source_record': 'erp_work_order',
  'erp_outside_cost.source_record': 'erp_purchase_receipt', 'erp_outside_cost.source_line': 'erp_purchase_receipt' };
/** With those that no screen shows: whoever reads the object over the API gets them too. */
const references = (config.objects as Row[]).flatMap(({ name: object, fields }) =>
  Object.entries(fields as Record<string, Row>).map(([field, one]) => [field, { ...one, reference: one.reference ?? AS_TEXT[`${object}.${field}`] }] as [string, Row]).filter(([, one]) => one.reference)
    .map(([field, { reference, requiredPermissions = [] }]) => ({ object: object as string, field, reference: reference as string, needs: requiredPermissions as string[] })));
/** What a set opens, row by row of the table in the manual. */
const OPENS = [
  ['erp_inspection_plan'], ['erp_bill_of_materials_operation', 'erp_bill_of_materials'], ['erp_sales_order', 'erp_sales_order_line', 'erp_purchase_order', 'erp_purchase_order_line'], ['erp_supplier'], ['erp_hold'], ['erp_production_report'],
  ['erp_work_order', 'erp_work_order_material', 'erp_work_order_operation'], ['erp_stock_movement_line'], ['erp_stock_ledger'], ['erp_stock_count_line', 'erp_stock_count'], ['erp_customer'], ['erp_work_center'],
  ['erp_purchase_receipt', 'erp_purchase_receipt_line'], ['erp_purchase_bill_line'],
  ['erp_blanket_sales_order', 'erp_blanket_sales_order_line', 'erp_blanket_purchase_order', 'erp_blanket_purchase_order_line'],
  ['erp_check'],
];
/** What somebody who holds these sets may do with each of these fields. Of the sets that name a field, the one that allows the most decides, and those that say nothing of it do not count. */
const seenWith = (held: Row[]) => {
  const reads = (object: string) => READ_BY_ALL.includes(object) || held.some((set) => set.objects?.[object]?.allowRead);
  const may = new Set(held.flatMap((set) => set.systemPermissions ?? []));
  return references.filter(({ object, needs }) => reads(object) && needs.every((one) => may.has(one))).map(({ object, field, reference }) => {
    const says = held.map((set) => set.fields?.[`${object}.${field}`]).filter(Boolean);
    return {
      path: `${object}.${field}`,
      opens: reads(reference), // the record that the field names
      // Not by a set that shows it and lets only other fields be written, as *Purchasing* does with items.
      enters: held.some((set) => (set.objects?.[object]?.allowCreate || set.objects?.[object]?.allowEdit) && !(set.fields?.[`${object}.${field}`]?.readable && !set.fields[`${object}.${field}`].editable)),
      readable: !says.length || says.some(({ readable }) => readable),
      editable: !says.length || says.some(({ editable }) => editable),
    };
  });
};
const restrictedFor = ({ held }: (typeof POSITIONS)[number]) => seenWith(held).filter(({ opens, readable }) => readable && !opens).map(({ path }) => path);
/** Fields that at least one set hides. */
const HIDDEN = new Set([...sets.values()].flatMap((set) => Object.entries(set.fields ?? {}).filter(([, says]) => !(says as Row).readable).map(([field]) => field)));
/** What the platform does not look at: the code of a button, which runs as the system, and its words. */
const NOT_LOOKED_AT = ['body', 'handler', 'capabilities', 'timeoutMs', 'memoryMb', 'label', 'title', 'description', 'helpText', 'placeholder', 'confirmText', 'submitText', 'successMessage', 'outcomeMessages', 'errorMessage', 'message', 'texts', 'ai'];
/** The buttons of the object that name the field, as the platform looks for it: as a word, anywhere but in their code. */
const buttonsOf = (path: string, but: string[] = []) => {
  const [object, field] = path.split('.');
  return (config.actions as Row[]).filter((action) => action.objectName === object
    && new RegExp(`(?<![\\w$])${field}(?![\\w$])`).test(JSON.stringify(action, (key, value) => ([...NOT_LOOKED_AT, ...but].includes(key) ? undefined : value))));
};
/** Whether hiding the field takes a button away from somebody who may press it: each capability can come from another set, and none of these sets shows the field. */
const takesAway = (path: string) => buttonsOf(path).some(({ requiredPermissions: needs = [] }) =>
  needs.every((one: string) => [...sets.values()].some((set) => set.systemPermissions?.includes(one) && !set.fields?.[path]?.readable)));

describe('Fields that name a record which not everybody may open', () => {
  it('show Restricted record to nobody with a position', () => {
    const found = Object.fromEntries(POSITIONS.map((position) => [position.name, restrictedFor(position)]));
    expect(Object.entries(found).flatMap(([position, fields]) => fields.map((field) => `${field} for ${position}`))).toEqual([]);
  });

  it('take no button away where they are hidden, but where that is meant', () => {
    expect([...HIDDEN].filter(takesAway)).toEqual(TAKEN_ON_PURPOSE);
    // The fifty-eight of `NAMES_A_RECORD` and the four of NOT_ENTERED. Whoever hides another one says so in the manual, on the page *Who May Do What*: a company's own sets have to name it.
    expect(HIDDEN.size).toBe(62);
  });

  // The platform drops a rule that names a field which the reader may not see, and then what it hides is always there (#894). A field that shows only while it has a value itself is hidden with it.
  it('are named by no visibleWhen of another field or group, nor by a formula that one names', () => {
    const objects = new Map((config.objects as Row[]).map((object) => [object.name as string, object]));
    const sourceOf = (rule: unknown): string => (typeof rule === 'string' ? rule : ((rule as Row | undefined)?.source ?? ''));
    /** Why somebody who reads the object may not see what `record.first.second` says, or undefined. `needs` are the capabilities that whoever sees the ruled field has. */
    const unseen = (object: string, first: string, second: string | undefined, needs: string[]): string | undefined => {
      const field = objects.get(object)?.fields[first] as Row | undefined;
      if (HIDDEN.has(`${object}.${first}`) || (field?.requiredPermissions ?? []).some((one: string) => !needs.includes(one))) return `${object}.${first}`;
      if (field?.type === 'formula') return namedIn(object, field.expression, needs)[0];
      return second && field?.reference ? unseen(field.reference, second, undefined, needs) : undefined;
    };
    const namedIn = (object: string, rule: unknown, needs: string[], but?: string) =>
      [...sourceOf(rule).matchAll(/\brecord\.\??(\w+)(?:\.\??(\w+)(?!\w*\())?/g)].flatMap(([, first, second]) => (first === but ? [] : (unseen(object, first!, second, needs) ?? [])));
    const wrong = [...objects].flatMap(([object, { fields, fieldGroups = [] }]) => [
      ...Object.entries(fields as Record<string, Row>).flatMap(([field, { visibleWhen, requiredPermissions = [] }]) => namedIn(object, visibleWhen, requiredPermissions, field).map((named) => `${object}.${field} by ${named}`)),
      ...(fieldGroups as Row[]).flatMap(({ key, visibleWhen }) => namedIn(object, visibleWhen, []).map((named) => `the group ${key} of ${object} by ${named}`)),
    ]);
    expect(wrong).toEqual([]);
  });

  // PLATFORM-GAP objectstack-ai/objectstack#47063: the platform takes a parameter of a refusal for a field, and the whole button away. So a company's own set that reads no customers would lose Post.
  it('are named by no button in its refusals alone', () => {
    const named = [...HIDDEN].flatMap((path) => {
      const elsewhere = buttonsOf(path, ['refusals']);
      return buttonsOf(path).filter((action) => !elsewhere.includes(action)).map(({ name }) => `${path} by ${name}`);
    });
    expect(named).toEqual([]);
  });

  // Two sets are enough: one lets somebody read the object, another the record, and a third that says something of the field can only add to it.
  it('are there for whoever may open both records, and can be entered by whoever enters the object, with any two sets', () => {
    const all = [...sets.values()];
    const pairs = all.flatMap((one, at) => all.slice(at).map((other) => [...new Set([one, other])]));
    const wrong = pairs.flatMap((held) => seenWith(held).filter(({ path, opens, enters, readable, editable }) => opens && (!readable || (enters && HIDDEN.has(path) && !editable && !NOT_ENTERED.includes(path))))
      .map(({ path, readable }) => `${path} is ${readable ? 'locked' : 'hidden'} for ${held.map(({ name }) => name).join(' with ')}`));
    const restricted = pairs.flatMap((held) => seenWith([...new Set([sets.get('erp_employee')!, ...held])]).filter(({ path, opens, readable }) => readable && !opens).map(({ path }) => path));
    expect(restricted).toEqual([]);
    expect(wrong).toEqual([]);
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
      const rows = readFileSync(`src/docs/${page}`, 'utf8').split('\n').filter((line) => line.startsWith('|') && line.split('|').length === 4).slice(-OPENS.length).map((line) => line.split('|')[2]!);
      const said = (path: string, row: string) => row.split(`**${labelOf(...(path.split('.') as [string, string]))}**`).length - 1;
      const missing = references.filter(({ object, field, reference }) => HIDDEN.has(`${object}.${field}`) && !said(`${object}.${field}`, rows[OPENS.findIndex((records) => records.includes(reference))] ?? ''));
      expect(missing, page).toEqual([]);
      // Two or three objects have a field with the same name, and each is said.
      for (const [path, times] of [['erp_purchase_order_cost.purchase_order_line', 2], ['erp_production_report_cost.report', 2], ['erp_work_order_cost.work_order', 3], ['erp_value_ledger.source_record', 4], ['erp_production_loss.stock_ledger', page.includes('zh-Hans') ? 2 : 3]] as [string, number][]) expect(said(path, rows.join()), `${path} on ${page}`).toBe(times);
      // *Ledger Row* is the name of three fields in English. In Chinese that of the value ledger has another.
      expect(said('erp_value_ledger.stock_ledger', rows.join()), page).toBe(page.includes('zh-Hans') ? 1 : 3);
    }
  });

  it('leave no line with the technical name of the object behind, where the id is kept as text', () => {
    for (const name of ['erp_value_ledger', 'erp_goods_without_cost', 'erp_production_loss', 'erp_outside_cost']) expect((config.objects as Row[]).find((object) => object.name === name)!.fields.source_object, name).toMatchObject({ hidden: true });
  });

  describe('over REST', () => {
    let room: HeldRoom;
    beforeAll(async () => {
      const clerk = sets.get('erp_stock_clerk')!;
      const own = (name: string, fields: Row = {}) => ({ ...clerk, name, label: name, fields });
      const names = own('own_names_order_line', { 'erp_delivery_line.order_line': { readable: true, editable: true } });
      // It opens what *Sees Costs* does, and may press what Accounts may.
      const bills = (name: string, fields: Row = {}, more = ['erp_see_costs']) => ({ ...sets.get('erp_sees_costs')!, name, label: name, systemPermissions: ['erp_enter_money', ...more], fields });
      const shown = Object.fromEntries(['stock_ledger', 'source_record', 'source_line'].map((field) => [`erp_value_ledger.${field}`, { readable: true, editable: false }]));
      room = await openHeldRoom({ ...config, permissions: [...config.permissions!, own('own_names_nothing'), names, bills('own_bills'), bills('own_bills_names_all', shown), bills('own_bills_without_costs', {}, [])] } as unknown as Parameters<typeof openHeldRoom>[0]);
    });
    afterAll(() => room?.close());
    /** Somebody who holds exactly these sets. */
    const joins = async (...held: string[]) => {
      const email = `${held.join('.')}@example.com`;
      (room.tokens as Row)[email] = await room.stack.signUp(email);
      const [{ id: user_id }] = await room.rows('sys_user', { email });
      for (const permission_set of held) await room.stack.seed('sys_user_permission_set', [{ user_id, permission_set }]);
      return email as Role;
    };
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
      const [{ id: stock_ledger, item, unit, ledger_date, source_object, source_record, source_line, source_line_number, source_document_number }] = await room.rows('erp_stock_ledger', { item: room.idOf('LEG') });
      const { id: item_cost } = await room.asSystem('erp_item_cost', { item, unit });
      const missing = await room.asSystem('erp_goods_without_cost', { item_cost, item, unit, ledger_date, quantity: 5, stock_ledger, source_object, source_record, source_line_number, source_document_number });
      const expected = await room.asSystem('erp_purchase_order_cost', { purchase_order_line, valid_from: ledger_date, ordered_quantity: 5, unit, exchange_rate: 1, confirmed_at: new Date().toISOString() });
      const worth = await room.asSystem('erp_value_ledger', {
        value_date: ledger_date, item, stock_ledger, ledger_date, quantity: 5, unit, amount: 10, kind: 'price', source_object, source_record, source_line, source_line_number, source_document_number, posted_at: new Date().toISOString(),
      });
      const { id: work_order, order_number } = await room.asSystem('erp_work_order', { product: item, quantity: 5 });
      const made = await room.asSystem('erp_work_order_cost', { work_order, order_number, item, unit });
      const lost = await room.asSystem('erp_production_loss', { loss_date: ledger_date, kind: 'at_no_cost', work_order, order_number, amount: 0, item, unit, stock_ledger, source_object, source_record, source_document_number });
      for (const [object, { id }, names] of [
        ['erp_work_order_cost', made, { work_order }], ['erp_production_loss', lost, { work_order, stock_ledger, source_record }],
        ['erp_goods_without_cost', missing, { stock_ledger, source_record }], ['erp_purchase_order_cost', expected, { purchase_order_line }], ['erp_value_ledger', worth, { stock_ledger, source_record, source_line }],
      ] as [string, Row, Row][]) {
        expect(await read('manager', object, id), object).toMatchObject(names);
        const seen = await read('seesCosts', object, id);
        expect(seen, object).toMatchObject({ unit });
        for (const field of Object.keys(names)) expect(seen, object).not.toHaveProperty(field);
      }
      // The number of the document stays, and nobody finds a row by the id.
      expect(await read('seesCosts', 'erp_work_order_cost', made.id)).toMatchObject({ order_number });
      expect(await read('seesCosts', 'erp_production_loss', lost.id)).toMatchObject({ order_number, source_document_number });
      expect(await read('seesCosts', 'erp_value_ledger', worth.id)).toMatchObject({ source_document_number });
      expect((await room.call('seesCosts', 'GET', `/data/erp_value_ledger?filter=${encodeURIComponent(JSON.stringify([['source_record', '=', source_record]]))}`)).status).toBe(403);
    });

    // What the page *Who May Do What* tells an administrator to write in a set of their own.
    it('a set of the company enters deliveries beside Inspector when it names Order Line as a field to edit, and not without', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
      const { lines: [order_line] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 3 }] });
      const enters = async (...held: string[]) => {
        const by = await joins(...held);
        const { data: head } = await room.call(by, 'POST', '/data/erp_delivery', { customer: room.idOf('NORTH'), warehouse: room.idOf('MAIN') });
        return (await room.call(by, 'POST', '/data/erp_delivery_line', { delivery: head.id, order_line, quantity: 1 })).status;
      };
      expect([await enters('own_names_nothing'), await enters('own_names_nothing', 'erp_inspector'), await enters('own_names_order_line', 'erp_inspector')]).toEqual([201, 403, 201]);
    });

    it('a set of the company with *Post bills and payments* opens the value of a day beside Sees Costs, whether or not it names what the buttons read', async () => {
      const opens = async (...held: string[]) => {
        const by = await joins(...held);
        return Promise.all(['erp_received_not_billed_on', 'erp_billed_not_here_on', 'erp_delivered_not_billed_on'].map(async (action) => (await room.call(by, 'POST', `/actions/erp_value_ledger/${action}`, { params: { day: new Date().toISOString().slice(0, 10) } })).status));
      };
      // The third opens too, and says that this company has no currency yet.
      expect([await opens('own_bills'), await opens('own_bills', 'erp_sees_costs'), await opens('own_bills_names_all', 'erp_sees_costs')]).toEqual([[200, 200, 409], [200, 200, 409], [200, 200, 409]]);
      // What these buttons show is what goods cost, so *Post bills and payments* alone is not enough.
      expect(await opens('own_bills_without_costs')).toEqual([404, 404, 404]);
    });
  });
});
