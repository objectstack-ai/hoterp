import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { openHeldRoom, type HeldRoom } from './held-room';
import { PRESSED } from './who-may-press';

/** `administrator` holds the position HotERP Administrator. `installer` administers the installation and holds nothing of ours: no button, but the platform lets them write what anybody may. */
type Row = Record<string, any>;
type Person = Role | 'administrator' | 'installer';
const PEOPLE = [...Object.keys(PERMISSION_SETS), 'administrator', 'installer'] as Person[];
const INSPECTS: Person[] = ['inspector', 'qualityManager', 'administrator', 'installer'];
/** *Purchasing* too: a name can only be shown to who may read the plan. */
const READS_PLANS: Person[] = ['clerk', 'manager', 'purchasing', 'production', 'shopFloor', ...INSPECTS];
const DECIDES: Person[] = ['qualityManager', 'administrator', 'installer'];

/**
 * The fields of quality that a person writes, and who does: *Who may do what* of docs/stages/06-quality/design.md. Every other field of these objects is written by actions and hooks, never by
 * a person, whoever that is.
 */
const WRITTEN: Record<string, { by: Person[]; fields: string[] }> = {
  erp_inspection_plan: { by: DECIDES, fields: ['name', 'responsible', 'look_at_percent', 'look_at_least', 'instructions', 'active'] },
  erp_inspection_plan_check: { by: DECIDES, fields: ['position', 'what', 'kind', 'lowest', 'highest', 'unit', 'pieces', 'device_needed', 'how_to', 'picture'] },
  erp_inspection: { by: INSPECTS, fields: ['where_they_stand', 'note'] },
  erp_inspection_check: { by: INSPECTS, fields: ['value', 'result', 'device', 'note', 'picture'] },
  erp_hold: { by: DECIDES, fields: ['cause', 'what_we_change'] },
  erp_hold_decision: { by: [], fields: [] },
  erp_stock_balance: { by: [], fields: [] },
};
/** Of these objects other fields are of other stages. */
const ONLY: Record<string, string[]> = { erp_stock_balance: ['waiting', 'held', 'usable_here', 'batch_blocked'] };

/** They answer NOT_BUILT_YET until a later card writes them: buttons.test.ts. Whoever writes one gives it a record of its own here. */
const BUILT = Object.keys(PRESSED).filter((name) => !(config.actions!.find((action) => action.name === name)!.body as { source: string }).source.trimEnd().endsWith("throw { code: 'NOT_BUILT_YET' };"));

describe('Who may do what with quality, field by field and button by button', () => {
  let room: HeldRoom;
  /** One that each person has sent, because nobody names a file of somebody else. */
  const pictures = {} as Record<Person, string>;
  let count = 0;
  let others: Record<string, string>;
  beforeAll(async () => {
    room = await openHeldRoom();
    const tokens = room.tokens as Record<Person, string>;
    tokens.installer = await room.stack.signIn();
    tokens.administrator = await room.stack.signUp('administrator@example.com');
    const [{ id }] = await room.rows('sys_user', { email: 'administrator@example.com' });
    await room.stack.seed('sys_user_position', [{ user_id: id, position: 'erp_administrator' }]);
    for (const person of PEOPLE) {
      const { fileId, uploadUrl, method, headers } = (await ask(person, 'POST', '/storage/upload/presigned', { filename: 'a.png', mimeType: 'image/png', size: 4 })).data;
      const { pathname, search } = new URL(uploadUrl, 'http://localhost');
      expect((await room.stack.raw(pathname + search, { method, headers: { authorization: `Bearer ${tokens[person]}`, ...headers }, body: 'file' })).ok).toBe(true);
      expect(await ask(person, 'POST', '/storage/upload/complete', { fileId })).toMatchObject({ ok: true });
      pictures[person] = fileId;
    }
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const ask = (who: Person, method: string, path: string, body?: unknown) => room.call(who as Role, method, path, body);
  const press = (who: Person, name: string, id: string, params: Record<string, unknown> = {}) =>
    name === 'erp_accept_inspections' ? room.accept([id], who as Role) : room.press(PRESSED[name].on, name, id, who as Role, params);
  const received = async (quantity = 10) => {
    const { lines } = await room.receipt('PANEL', quantity);
    return (await room.inspections({ source_line: lines[0] }))[0].id;
  };
  const held = async () => (await room.finished(await received(), 4)).hold_id as string;

  /** The decision that scrapped the two bad ones of 10 LEG that were made. */
  const scrapped = async () => {
    const { id: work_order } = await room.create('production', 'erp_work_order', { product: room.idOf('LEG'), quantity: 10, product_warehouse: room.idOf('MAIN') });
    const { id: operation } = await room.create('production', 'erp_work_order_operation', { work_order, operation_number: 10, name: 'Turn', reported: true, plan: room.idOf('LOOK') });
    expect(await room.press('erp_work_order', 'erp_release_work_order', work_order, 'production')).toMatchObject({ ok: true });
    expect(await room.press('erp_work_order_operation', 'erp_report_operation', operation, 'shopFloor', { good_quantity: 10, minutes: 5 })).toMatchObject({ ok: true });
    const { data } = await room.finish((await room.inspections({ operation }))[0].id, { rejected: 2, reason: 'work' });
    expect(await room.decide(data.hold_id, 'scrap')).toMatchObject({ ok: true });
    return (await room.decisionsOn(data.hold_id))[0].id as string;
  };

  const releasedOrder = async () => {
    const { id } = await room.create('production', 'erp_work_order', { product: room.idOf('DESK'), quantity: 4, product_warehouse: room.idOf('MAIN') });
    expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
    return id as string;
  };

  /** A record of each object with something in it, as the app makes it, and another value for each field. */
  const records = async () => {
    const hold = await held();
    expect(await room.decide(hold, 'use', 1, { note: 'For the back of a desk' })).toMatchObject({ ok: true });
    const plan = await room.plan({ name: `Plan ${Math.random()}`, checks: [{ what: 'Width', kind: 'measured', lowest: 1, unit: 'mm' }] });
    const inspection = await received();
    expect(await room.start(inspection)).toMatchObject({ ok: true });
    const [surface, thickness] = await room.checksOf('erp_inspection', inspection);
    const device = await room.create('maintenanceManager', 'erp_equipment', { code: `CAL-${Math.random()}`, name: 'Caliper', responsible: room.people.Ana });
    others = {
      erp_item: room.idOf('LEG'), erp_warehouse: room.idOf('SHOP'), erp_supplier: room.idOf('QUICKBOARDS'), erp_customer: room.idOf('NORTH'), sys_user: room.people.Ben, erp_equipment: device.id,
      erp_inspection_plan: room.idOf('LOOK'), erp_inspection: (await room.inspections({ status: 'done' }))[0].id, erp_hold: hold,
    };
    return {
      erp_inspection_plan: plan.id, erp_inspection_plan_check: (await room.checksOf('erp_inspection_plan', plan.id))[0].id, erp_inspection: inspection, erp_inspection_check: surface.id, thickness: thickness.id,
      erp_hold: hold, erp_hold_decision: (await room.rows('erp_hold_decision', { hold }))[0].id, erp_stock_balance: (await room.at('PANEL')).id,
    } as Record<string, string>;
  };
  const otherThan = ({ type, reference, options, multiple }: any, now: unknown, person: Person) => {
    count++;
    switch (type) {
      case 'number': return Number(now ?? 0) + 2;
      case 'percent': return Number(now) === 50 ? 60 : 50;
      case 'boolean': return !now;
      case 'select': return options.find(({ value }: any) => value !== now).value;
      case 'datetime': return new Date(Date.UTC(2026, 0, 2) + count * 1000).toISOString();
      case 'date': return '2026-01-02'; // only what nobody may write
      case 'image': return multiple ? [pictures[person]] : pictures[person];
      case 'lookup': case 'master_detail': case 'user': return others[reference] ?? 'nothing'; // no batch, work order or operation is there: any id must be refused
      default: return `Changed ${count}`;
    }
  };

  it.each(Object.keys(WRITTEN))('%s: a person writes what is left to a person, and nobody anything else', async (object) => {
    const fields = Object.entries(config.objects!.find(({ name }) => name === object)!.fields!).filter(([name, { type }]) => type !== 'formula' && (!ONLY[object] || ONLY[object].includes(name)));
    const { by, fields: written } = WRITTEN[object];
    expect(written.filter((name) => !fields.some(([field]) => field === name))).toEqual([]);
    let made = await records();
    // What is measured has a value, and a device it was measured with. The program says its result.
    const idOf = (field: string) => (object === 'erp_inspection_check' && ['value', 'device'].includes(field) ? made.thickness : made[object]);
    for (const person of PEOPLE) {
      // Whoever writes gets a record that nobody has changed yet.
      if (by.includes(person)) made = await records();
      const changed: string[] = [];
      for (const [name, field] of fields) {
        const id = idOf(name);
        const [before] = await room.rows(object, { id });
        await ask(person, 'PATCH', `/data/${object}/${id}`, { [name]: otherThan(field, before[name], person) });
        const [after] = await room.rows(object, { id });
        if (JSON.stringify(after[name] ?? null) !== JSON.stringify(before[name] ?? null)) changed.push(name);
      }
      expect([person, changed.sort()]).toEqual([person, by.includes(person) ? [...written].sort() : []]);
    }
  }, 180_000);

  it('EX-06-144 Who may do it', async () => {
    const answers: Record<string, boolean[]> = {};
    await room.batch('GLUE', 'L1');
    await room.holds('LEG', 100);
    const { id: balance } = await room.at('LEG');
    for (const person of ['employee', 'clerk', 'inspector', 'qualityManager'] as const) {
      const [inspection, hold] = [await received(), await held()];
      const started = await room.start(inspection, person);
      if (!started.ok) expect(await room.start(inspection)).toMatchObject({ ok: true });
      await room.fillAll(inspection);
      const finished = await room.finish(inspection, {}, person);
      expect(finished.ok).toBe(started.ok);
      const waiting = await room.call(person, 'PATCH', `/data/erp_stock_balance/${balance}`, { waiting: 5 });
      expect((await room.at('LEG')).waiting).toBe(0);
      answers[person] = [
        started.ok, (await room.hold('LEG', 1, { by: person })).ok, (await room.decide(hold, 'scrap', 1, {}, person)).ok,
        (await room.press('erp_batch', 'erp_block_batch', room.idOf('L1'), person, { why: 'It does not dry' })).ok, waiting.ok,
      ];
    }
    expect(answers).toEqual({
      employee: [false, false, false, false, false], clerk: [false, true, false, false, false], inspector: [true, true, false, false, false], qualityManager: [true, true, true, true, false],
    });
  });

  // Who is refused: buttons.test.ts. Here every button does its work for each who may press it, on goods of their own.
  it.each(BUILT)('%s works for everybody who may press it', async (name) => {
    const { may, on, params } = PRESSED[name];
    await room.batch('GLUE', 'L1');
    if (name === 'erp_unblock_batch') expect(await room.press(on, 'erp_block_batch', room.idOf('L1'), 'qualityManager', { why: 'It does not dry' })).toMatchObject({ ok: true });
    await room.holds('LEG', 100);
    for (const person of [...may, 'administrator'] as Person[]) {
      let id = on === 'erp_inspection' ? await received() : on === 'erp_hold' ? await held() : on === 'erp_batch' ? room.idOf('L1') : on === 'erp_hold_decision' ? await scrapped() : (await room.at('LEG')).id;
      if (name === 'erp_finish_inspection') {
        expect(await room.start(id)).toMatchObject({ ok: true });
        await room.fillAll(id);
      }
      // Accept leaves an inspection with checks to fill in alone, and OIL is only looked at.
      if (name === 'erp_accept_inspections') id = (await room.inspections({ source_line: (await room.receipt('OIL', 1)).lines[0] }))[0].id;
      const answer = await press(person, name, id, { ...params, ...(params?.plan ? { plan: room.idOf(String(params.plan)) } : {}), ...(params?.work_order ? { work_order: await releasedOrder() } : {}) });
      expect(answer, `${person}: ${answer.code} ${answer.message}`).toMatchObject({ ok: true });
      if (name === 'erp_block_batch') await room.press(on, 'erp_unblock_batch', id, 'qualityManager');
      if (name === 'erp_unblock_batch') await room.press(on, 'erp_block_batch', id, 'qualityManager', { why: 'It does not dry' });
    }
  }, 120_000);

  it('whoever inspects reads no price and no cost', async () => {
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 10, price: 12.34 }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity: 10 }] });
    const movement = await room.receive('MAIN', [{ item: 'PANEL', quantity: 10 }], { supplier: room.idOf('BOARDMILL') });
    await room.asSystem('erp_stock_movement_line', { id: movement.lines[0], unit_cost: 12.34 });
    const [{ id: offer }] = await room.rows('erp_supplier_item', { item: room.idOf('PANEL'), supplier: room.idOf('BOARDMILL') });
    await room.asSystem('erp_supplier_item', { id: offer, price: 12.34, currency: 'USD' });
    const opened = [`erp_purchase_receipt_line/${receipt.lines[0]}`, `erp_stock_movement_line/${movement.lines[0]}`, `erp_supplier_item/${offer}`, `erp_item/${room.idOf('PANEL')}`];
    for (const person of ['inspector', 'qualityManager'] as const) {
      for (const path of opened) {
        const answer = await room.call(person, 'GET', `/data/${path}`);
        expect([path, answer.ok]).toEqual([path, true]);
        expect(Object.keys(answer.data.record).filter((field) => /price|cost|amount|total|discount/.test(field)), path).toEqual([]);
        expect(JSON.stringify(answer.data.record)).not.toContain('12.34');
      }
      for (const object of ['erp_purchase_order', 'erp_purchase_order_line', 'erp_sales_order', 'erp_sales_price', 'erp_stock_ledger']) expect([object, (await room.call(person, 'GET', `/data/${object}`)).status]).toEqual([object, 403]);
    }
  });

  it('the row *Plan of an item, plan of an operation*: who may not read plans gets no id of one either', async () => {
    const plan = room.idOf('LOOK');
    const item = await room.asSystem('erp_item', { id: room.idOf('LEG'), inspect_when_received: plan, inspect_when_returned: plan, inspect_when_made: plan });
    const { id: work_order } = await room.create('production', 'erp_work_order', { product: room.idOf('LEG'), quantity: 10, product_warehouse: room.idOf('MAIN') });
    const operation = await room.create('production', 'erp_work_order_operation', { work_order, operation_number: 10, name: 'Turn', reported: true, plan });
    const inspection = await received();
    const [{ plan: inspectedBy }] = await room.rows('erp_inspection', { id: inspection });
    const seen: Record<string, string[]> = {};
    for (const person of PEOPLE) {
      seen[person] = [];
      for (const [what, path] of [['item', `erp_item/${item.id}`], ['operation', `erp_work_order_operation/${operation.id}`], ['inspection', `erp_inspection/${inspection}`], ['plan', `erp_inspection_plan/${plan}`]] as const) {
        const { ok, data } = await ask(person, 'GET', `/data/${path}`);
        const record = data?.record ?? data ?? {};
        if (ok && (what === 'plan' || (what === 'item' ? ['inspect_when_received', 'inspect_when_returned', 'inspect_when_made'] : ['plan']).every((field) => record[field] === (what === 'inspection' ? inspectedBy : plan)))) seen[person].push(what);
        else if (ok) for (const id of [plan, inspectedBy]) expect(JSON.stringify(record), `${person} ${what}`).not.toContain(id);
      }
    }
    const [all, none] = [['item', 'operation', 'inspection', 'plan'], []];
    expect(seen).toEqual(Object.fromEntries(PEOPLE.map((person) => [person, READS_PLANS.includes(person) ? all : person === 'masterData' ? ['item', 'plan'] : none])));
  });
});

/** Somebody may hold several sets, and one that says nothing of a field gives nothing of it. So each says it: whoever reads bills reads which operation one was copied from. */
it('which operation of a bill an operation was copied from is for who reads bills', () => {
  const reads = (set: Row, object: string) => set.objects?.[object]?.allowRead === true;
  const sets = (config.permissions as Row[]).filter((set) => reads(set, 'erp_work_order_operation'));
  expect(sets.length).toBeGreaterThan(6);
  expect(Object.fromEntries(sets.map((set) => [set.name, set.fields?.['erp_work_order_operation.bill_operation']?.readable]))).toEqual(
    Object.fromEntries(sets.map((set) => [set.name, reads(set, 'erp_bill_of_materials_operation')])),
  );
});

it('the plan of an item, an operation and an inspection is for who reads inspection plans', () => {
  const reads = (set: Row, object: string) => set.objects?.[object]?.allowRead === true;
  const named = (config.objects as Row[]).flatMap((object) => Object.entries(object.fields as Row).filter(([, { reference }]) => reference === 'erp_inspection_plan').map(([field]) => [object.name, field] as const))
    .filter(([object]) => object !== 'erp_inspection_plan_check');
  expect(named).toContainEqual(['erp_item', 'inspect_when_received']);
  for (const [object, field] of named)
    for (const set of (config.permissions as Row[]).filter((set) => reads(set, object)))
      expect({ [`${set.name} ${object}.${field}`]: set.fields?.[`${object}.${field}`]?.readable }).toEqual({ [`${set.name} ${object}.${field}`]: reads(set, 'erp_inspection_plan') });
});
