import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../fixtures/config';
import { withAdministrators, type Person } from '../../roles/orders-people';
import { issueRoom } from '../issues/issues';
import { openFloor } from '../reports/floor';
import { BILL_OF_DESK, FULL } from '../work-orders/jobs';

// *Who may do what* of docs/stages/04/design.md, through the REST interface as a browser or another program would. Who may read, create, change, delete and export what, one by
// one: test/roles/matrix.test.ts. Who may press what: test/making/buttons.test.ts.
type Row = Record<string, any>;
const openEverybody = async () => {
  const floor = await withAdministrators(await openFloor());
  return { ...floor, issues: issueRoom(floor) };
};

describe('Who may do what in production', () => {
  let shop: Awaited<ReturnType<typeof openEverybody>>;
  beforeAll(async () => {
    shop = await openEverybody();
  });
  afterAll(() => shop?.close());
  const yes = (answer: Row) => (answer.ok ?? !answer.code ? 'yes' : 'no');
  const opens = async (by: Person, object: string, id: string) => yes(await shop.ask(by, 'GET', `${object}/${id}`));

  it('EX-04-66 the role table', async () => {
    const { issues, press } = shop;
    const bill = await shop.activeBill(BILL_OF_DESK);
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    const other = await shop.draft('DESK', 10);
    const assemble = (await shop.operation(id, 10)).id;
    const glue = [{ item: 'GLUE', batch: 'L1', quantity: 0.5 }];
    const legs = [{ item: 'LEG', quantity: 1 }];

    expect(await opens('employee', 'erp_work_order', id)).toBe('no');

    const report = await shop.report(id, 10, 2);
    expect([
      await opens('shopFloor', 'erp_work_order', id), await opens('shopFloor', 'erp_bill_of_materials', bill), yes(report), yes(await shop.reverse(report.data.id, undefined, 'shopFloor')),
      yes(await shop.tryRelease(other.id, 'shopFloor')), yes(await issues.post(await issues.draftIssue(id, { lines: legs }), 'shopFloor')),
    ]).toEqual(['yes', 'no', 'yes', 'no', 'no', 'no']);

    const center = await shop.seed('erp_work_center', { code: 'SAW', name: 'Saw', hourly_rate: 86.5 }); // No number that the seconds of a time can have, as in 09:23:36.512.
    const seen = await shop.words('shopFloor', 'GET', `/data/erp_work_center/${center.id}`);
    expect([seen.status, seen.text.includes('Saw'), seen.text.includes('86.5'), seen.text.includes('hourly_rate')]).toEqual([200, true, false, false]);

    const copied = async (by: Person) => (await shop.words(by, 'GET', `/data/erp_work_order_operation/${assemble}`)).text.includes('"bill_operation"');
    expect([await copied('shopFloor'), await copied('production')]).toEqual([false, true]);

    const started = await press('erp_work_order_operation', 'erp_start_operation', assemble, 'shopFloor');
    expect([yes(started), yes(await shop.stop(started.data.id)), yes(await shop.ask('shopFloor', 'DELETE', `erp_production_report/${report.data.id}`))]).toEqual(['yes', 'yes', 'no']);

    const [issue, back] = [await issues.draftIssue(id, { lines: glue }, 'fetchesMaterials'), await issues.draftIssue(id, { kind: 'return', lines: glue }, 'fetchesMaterials')];
    const movement = await shop.create('clerk', 'erp_stock_movement', { movement_type: 'issue', reason: 'scrap', from_warehouse: shop.idOf('MAIN') });
    await shop.addLine(movement.id, { item: 'LEG', quantity: 1 });
    expect([
      yes(await issues.post(issue, 'fetchesMaterials')), yes(await issues.post(back, 'fetchesMaterials')), yes(await shop.post(movement.id, 'fetchesMaterials')), yes(await issues.reverse(issue, 'fetchesMaterials')),
    ]).toEqual(['yes', 'yes', 'no', 'no']);

    const own = await shop.draft('DESK', 1);
    expect([
      yes(await shop.tryRelease(own.id)), yes(await shop.reverse(report.data.id)), yes(await issues.post(await issues.draftIssue(id, { lines: legs }), 'production')),
      yes({ code: (await issues.draftIssue(id, { lines: legs }, 'production')) ? undefined : 'no draft' }),
    ]).toEqual(['yes', 'yes', 'no', 'yes']);

    const [byClerk, draftBill] = [await issues.draftIssue(id, { lines: glue }), (await shop.draftBill(BILL_OF_DESK)).id];
    expect([yes(await issues.post(byClerk, 'clerk')), yes(await issues.reverse(byClerk, 'clerk')), yes(await press('erp_bill_of_materials', 'erp_activate_bill', draftBill, 'clerk'))]).toEqual(['yes', 'no', 'no']);
    expect([yes(await issues.reverse(byClerk, 'manager')), yes(await shop.report(id, 10, 1, 0, {}, 'manager'))]).toEqual(['yes', 'no']);
    expect([await opens('purchasing', 'erp_work_order', id), await opens('purchasing', 'erp_bill_of_materials', bill)]).toEqual(['yes', 'no']);
    expect([await opens('sales', 'erp_work_order', id), yes(await shop.ask('sales', 'PATCH', `erp_work_order/${other.id}`, { quantity: 11 }))]).toEqual(['yes', 'no']);

    for (const [object, record, field] of [['erp_work_order', other.id, 'made_quantity'], ['erp_work_order_operation', assemble, 'good_quantity']]) {
      await shop.ask('administrator', 'PATCH', `${object}/${record}`, { [field]: 5 });
      expect(Number((await shop.row(object, record))[field]), field).toBe(0);
    }
    expect(await shop.onHand()).toMatchObject({ 'LEG MAIN': 1000, 'GLUE L1 MAIN': 100 });
    await shop.addsUp();
    await shop.workAddsUp();
  });

  // The table says it of *made* and *good*. It is so for every number, state and time that the actions keep, or on-hand and the orders would no longer add up.
  describe('What only actions write, nobody writes', () => {
    const WRITTEN: Record<string, Row> = {
      erp_bill_of_materials: { status: 'active', last_line_number: 9, version: 9, active_key: 'x' },
      erp_work_order: {
        status: 'finished', revision: 9, first_released_at: '2026-01-01T00:00:00.000Z', bill_makes: 9, to_make_quantity: 9, made_quantity: 9, open_quantity: 9, finished_on: '2026-01-01', last_line_number: 9,
        changed_since_release: true, reopened_by: 'clerk', reopened_at: '2026-01-01T00:00:00.000Z', last_posted_on: '2026-01-01', reserve_days_ahead: 9, outside_revision: 9,
      },
      erp_work_order_material: {
        line_number: 9, planned_quantity: 9, required_quantity: 9, issued_quantity: 9, returned_quantity: 9, taken_quantity: 9, used_quantity: 9, owed_quantity: 9, still_needed_quantity: 9,
        more_than_planned_quantity: 9, reserved_quantity: 9, released: true, finished_on: '2026-01-01',
      },
      erp_work_order_operation: {
        planned_minutes: 9, good_quantity: 9, scrapped_quantity: 9, minutes_reported: 9, ready_quantity: 9, left_to_do_quantity: 9, to_inspect_quantity: 9, held_quantity: 9, released: true, due_on: '2026-01-01', finished_on: '2026-01-01',
        // Of an outside one, which *Assemble* is not (docs/stages/05/design.md, *Words used here*).
        supplier_name: 'x', on_order_quantity: 9, sent_quantity: 9, at_supplier_quantity: 9, at_supplier_since: '2026-01-01', materials_out: 'x', to_order_quantity: 9, to_send_quantity: 9, something_to_send: true,
        not_needed_quantity: 9, expected_on: '2026-01-01',
      },
      erp_material_issue: { status: 'posted', posted_at: '2026-01-01T00:00:00.000Z', last_line_number: 9, supplier_name: 'x', supplier_address: 'x', purchase_orders: 'x' },
      erp_production_report: { status: 'posted', posted_at: '2026-01-01T00:00:00.000Z', started_at: '2026-01-01T00:00:00.000Z', started_key: 'x', person: 'clerk', product_warehouse: 'MAIN', receipt_line: 'x' },
    };

    it('knows every field of these', () => {
      // What the platform fills in, what is copied from the item or the order, and what links documents that an action made.
      const others = ['order_number', 'issue_number', 'report_number', 'organization_id', 'item_code', 'base_unit', 'product', 'reverses', 'corrects', 'corrected_by', 'bill_operation', 'batch', 'today', 'name'];
      for (const [object, written] of Object.entries(WRITTEN)) {
        const { fields } = config.objects!.find(({ name }) => name === object)!;
        const readonly = Object.entries(fields).filter(([name, field]) => field.readonly && field.type !== 'formula' && !others.includes(name)).map(([name]) => name);
        expect(readonly.sort(), object).toEqual(Object.keys(written).sort());
      }
    });

    it.each(Object.keys(WRITTEN))('%s', async (object) => {
      await shop.activeBill(BILL_OF_DESK);
      const [draft, live] = [await shop.draft('DESK', 10), await shop.released('DESK', 10)];
      const records: Record<string, () => Promise<string[]>> = {
        erp_bill_of_materials: async () => [(await shop.draftBill(BILL_OF_DESK)).id, await shop.activeBill(BILL_OF_DESK)],
        erp_work_order: async () => [draft.id, live.id],
        erp_work_order_material: () => Promise.all([draft, live].map(async ({ id }) => (await shop.material(id, 'LEG')).id)),
        erp_work_order_operation: () => Promise.all([draft, live].map(async ({ id }) => (await shop.operation(id, 10)).id)),
        erp_material_issue: async () => [await shop.issues.draftIssue(live.id, { lines: [{ item: 'LEG', quantity: 1 }] })],
        erp_production_report: async () => [await shop.draftReport(live.id, 10, 1)],
      };
      const ids = await records[object]();
      const clerk = (await shop.rows('sys_user', { email: 'clerk@example.com' }))[0].id;
      const values = Object.fromEntries(Object.entries(WRITTEN[object]).map(([field, value]) => [field, value === 'clerk' ? clerk : value === 'MAIN' ? shop.idOf('MAIN') : value]));
      const written = async (id: string) => {
        const row = await shop.row(object, id);
        return Object.fromEntries(Object.keys(values).map((field) => [field, row[field]]));
      };
      const before = await Promise.all(ids.map(written));
      for (const person of ['administrator', 'installer', 'production', 'shopFloor', 'clerk', 'manager'] as Person[]) {
        // One by one, because one that is refused would hide the others.
        for (const [field, value] of Object.entries(values)) for (const id of ids) await shop.ask(person, 'PATCH', `${object}/${id}`, { [field]: value });
        expect(await Promise.all(ids.map(written)), person).toEqual(before);
      }
    });
  });
});
