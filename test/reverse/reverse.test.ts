import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import config from '../../objectstack.config';
import { openStockroom, UNITS } from '../movements/stockroom';
import { reversing } from './reversing';

// The worked examples of docs/stages/01/examples.md, and what rule 18 and Copy say beyond them. EX-01-38: test/postgres/reverse.test.ts.
describe('Reversing and copying', () => {
  let room: Awaited<ReturnType<typeof openStockroom>>;
  let reverse: ReturnType<typeof reversing>['reverse'];
  let copy: ReturnType<typeof reversing>['copy'];
  beforeAll(async () => {
    room = await openStockroom();
    ({ reverse, copy } = reversing(room));
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.addsUp());

  const movement = async (id: string) => (await room.rows('erp_stock_movement', { id }))[0];
  const linesOf = async (id: string) =>
    (await room.rows('erp_stock_movement_line', { stock_movement: id })).sort((a, b) => a.line_number - b.line_number);

  describe('Reverse', () => {
    it('EX-01-22 Reversing an issue', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 50 }]);
      const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 12 }]);
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 38 });

      const answer = await reverse(issue.id);
      expect(answer).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 50 });
      expect(await room.status(issue.id)).toBe('reversed');
      const reversal = await movement(answer.data.id);
      expect(reversal).toMatchObject({ status: 'reversal', reverses: issue.id, movement_type: 'issue', reason: 'sale', movement_date: day() });
      const ledger = await room.ledger();
      expect(ledger.map(({ quantity }) => quantity)).toEqual([50, -12, 12]);
      expect(ledger.map(({ reverses }) => reverses)).toEqual([null, null, ledger[1].id]);
      const postedOnes = await room.rows('erp_stock_movement', { status: 'posted' });
      const postedLines = await room.rows('erp_stock_movement_line');
      const adds = (type: string) => postedOnes.filter(({ movement_type }) => movement_type === type)
        .flatMap(({ id }) => postedLines.filter(({ stock_movement }) => stock_movement === id)).reduce((sum, line) => sum + line.base_quantity, 0);
      expect([adds('receipt'), adds('issue')]).toEqual([50, 0]);
      expect(ledger[2]).toMatchObject({ source_record: reversal.id, source_document_number: reversal.movement_number, source_line_number: 1, reason: 'sale' });

      expect(await reverse(issue.id)).toMatchObject({ code: 'ALREADY_REVERSED', message: `${issue.number} has already been reversed.` });
      expect(await reverse(reversal.id)).toMatchObject({
        code: 'IS_A_REVERSAL', message: `${reversal.movement_number} reverses another movement and cannot be reversed itself. Enter the movement again.`,
      });
      expect(await room.quantities()).toEqual([50, -12, 12]);
    });

    it('EX-01-23 Reversing a receipt whose goods are gone', async () => {
      const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 50 }]);
      await room.issue('MAIN', [{ item: 'DESK', quantity: 45 }]);
      expect(await reverse(receipt.id)).toMatchObject({ code: 'NOT_ENOUGH_STOCK', message: 'Not enough DESK in MAIN: 50 asked, 5 on hand.' });
      expect(await room.status(receipt.id)).toBe('posted');
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 5 });
      expect(await room.rows('erp_stock_movement')).toHaveLength(2);
    });

    it('EX-01-60 A receipt reversed after more arrived', async () => {
      const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 50 }]);
      await room.issue('MAIN', [{ item: 'DESK', quantity: 45 }]);
      await room.receive('MAIN', [{ item: 'DESK', quantity: 45 }]);
      expect(await reverse(receipt.id)).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({});
      expect(await room.quantities()).toEqual([50, -45, 45, -50]);
    });

    it('EX-01-45 Reversing after things have changed', async () => {
      const receipt = await room.receive('MAIN', [{ item: 'SCREW', quantity: 2, unit: UNITS.box }]);
      await room.unitHolds('SCREW', UNITS.box, 100);
      expect(await reverse(receipt.id)).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({});
      expect(await room.quantities()).toEqual([400, -400]);

      await room.receive('MAIN', [{ item: 'DESK', quantity: 20 }]);
      const transfer = await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 8 }] });
      await room.issue('SHOP', [{ item: 'DESK', quantity: 3 }]);
      expect(await reverse(transfer.id)).toMatchObject({ code: 'NOT_ENOUGH_STOCK', message: 'Not enough DESK in SHOP: 8 asked, 5 on hand.' });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 12, 'DESK SHOP': 5 });
    });

    it('takes over the lines with their numbers, in base units and without a cost, and whom the goods came from', async () => {
      await room.batch('GLUE', 'L1');
      const supplier = (await room.create('masterData', 'erp_supplier', { code: 'S1', name: 'Northern Fasteners' })).id;
      const draft = await room.draft({
        type: 'receipt', to: 'MAIN', supplier, party_document_number: 'DN-7781', note: 'Left at the gate',
        lines: [
          { item: 'SCREW', quantity: 2, unit: UNITS.box, unit_cost: 12 }, { item: 'DESK', quantity: 9 },
          { item: 'GLUE', batch: 'L1', quantity: 1, unit: UNITS.pail }, { item: 'DESK', quantity: 4 },
        ],
      }, 'manager');
      expect(await room.call('manager', 'DELETE', `/data/erp_stock_movement_line/${draft.lines[1]}`)).toMatchObject({ ok: true });
      expect(await room.post(draft.id)).toMatchObject({ ok: true });

      const { data } = await reverse(draft.id);
      expect(await movement(data.id)).toMatchObject({
        movement_number: data.movement_number, supplier, party_document_number: 'DN-7781', note: 'Left at the gate', last_line_number: 4,
        from_warehouse: null, to_warehouse: room.idOf('MAIN'),
      });
      const inBase = { base_units_per_unit: 1, unit_cost: null };
      const lines = await linesOf(data.id);
      expect(lines).toMatchObject([
        { ...inBase, line_number: 1, item: room.idOf('SCREW'), batch: null, quantity: 400, unit: UNITS.piece, base_quantity: 400 },
        { ...inBase, line_number: 3, item: room.idOf('GLUE'), batch: room.idOf('L1'), quantity: 2.5, unit: UNITS.kilogram, base_quantity: 2.5 },
        { ...inBase, line_number: 4, item: room.idOf('DESK'), batch: null, quantity: 4, unit: UNITS.piece, base_quantity: 4 },
      ]);
      // Every row says which line it comes from and which row it takes back.
      const ledger = await room.ledger();
      expect(ledger.slice(3)).toMatchObject(lines.map((line, i) => ({
        source_line: line.id, source_line_number: line.line_number, reverses: ledger[i].id, quantity: -ledger[i].quantity,
      })));
      expect(await room.onHand()).toEqual({});
    });

    it('a transfer goes back the other way', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 20 }]);
      const transfer = await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 8 }] });
      const { data } = await reverse(transfer.id);
      expect(await movement(data.id)).toMatchObject({ movement_type: 'transfer', reason: null, from_warehouse: room.idOf('SHOP'), to_warehouse: room.idOf('MAIN') });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 20 });
      const [, out, into, ...back] = await room.ledger();
      expect(back).toHaveLength(2);
      expect(back).toEqual(expect.arrayContaining([
        expect.objectContaining({ warehouse: 'MAIN', quantity: 8, reason: 'transfer', reverses: out.id }),
        expect.objectContaining({ warehouse: 'SHOP', quantity: -8, reason: 'transfer', reverses: into.id }),
      ]));
    });

    it('is dated between the movement and today, in an open period', async () => {
      const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }], { date: day(-5) });
      const on = (movement_date: string) => reverse(receipt.id, { movement_date });
      expect(await on(day(-6))).toMatchObject({
        code: 'REVERSED_TOO_EARLY', message: `${receipt.number} is dated ${day(-5)}. Its reversal cannot be dated earlier.`,
      });
      expect(await on(day(1))).toMatchObject({ code: 'DATE_IN_FUTURE', message: `The date ${day(1)} is later than today, ${day()}.` });
      await room.closeThrough(day(-4));
      expect(await on(day(-4))).toMatchObject({ code: 'PERIOD_CLOSED' });
      expect(await room.status(receipt.id)).toBe('posted');
      // The movement itself is in the closed period, and that does not matter.
      const { data } = await on(day(-3));
      expect(await movement(data.id)).toMatchObject({ movement_date: day(-3) });
      expect((await room.ledger())[1]).toMatchObject({ ledger_date: day(-3), quantity: -5 });
    });

    it('leaves no past day below zero', async () => {
      const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }], { date: day(-5) });
      await room.issue('MAIN', [{ item: 'DESK', quantity: 5 }], { date: day(-3) });
      await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
      expect(await reverse(receipt.id, { movement_date: day(-4) })).toMatchObject({
        code: 'NOT_ENOUGH_STOCK_THEN', message: `Not enough DESK in MAIN on ${day(-3)}: that day would end with -5.`,
      });
      expect(await reverse(receipt.id)).toMatchObject({ ok: true });
    });

    it('takes back an inactive item and an expired batch', async () => {
      await room.batch('GLUE', 'L1', day(-1));
      await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5 }], { date: day(-2) });
      const sale = await room.issue('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5 }], { date: day(-1) });
      const active = async (active: boolean) =>
        expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('GLUE')}`, { active })).toMatchObject({ ok: true });
      await active(false);
      const answer = await reverse(sale.id);
      await active(true);
      expect(answer).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 5 });
    });

    it('takes back a long transfer, two rows for each line', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 500 }]);
      const draft = await room.draft({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [] });
      const rows = Array.from({ length: 120 }, (_, i) => ({ stock_movement: draft.id, item: room.idOf('DESK'), quantity: (i % 7) + 1, unit: UNITS.piece }));
      const imported = await room.call('clerk', 'POST', '/data/erp_stock_movement_line/import', { format: 'json', writeMode: 'insert', rows });
      expect(imported.data).toMatchObject({ created: 120, errors: 0 });
      // The copy is as long.
      const longCopy = await copy(draft.id);
      expect((await linesOf(longCopy.data.id)).map(({ line_number, quantity }) => [line_number, quantity])).toEqual(rows.map(({ quantity }, i) => [i + 1, quantity]));

      expect(await room.post(draft.id)).toMatchObject({ ok: true });
      const { data } = await reverse(draft.id);
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 500 });
      const [original, reversal] = [draft.id, data.id].map(async (source_record) => room.rows('erp_stock_ledger', { source_record }));
      const taken = new Map((await original).map((row) => [row.id, row]));
      expect(await reversal).toHaveLength(240);
      for (const { reverses, quantity, warehouse, source_line_number } of await reversal) {
        expect({ quantity: -quantity, warehouse, source_line_number }).toEqual(
          (({ quantity, warehouse, source_line_number }) => ({ quantity, warehouse, source_line_number }))(taken.get(reverses)!),
        );
        taken.delete(reverses);
      }
      expect(taken.size).toBe(0);
    }, 60_000);

    it('is for stock managers, and not for a draft', async () => {
      const draft = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 5 }] });
      expect(await reverse(draft.id)).toMatchObject({ code: 'NOT_POSTED', message: `${draft.number} is still a draft. Change or delete it instead.` });
      expect(await room.post(draft.id)).toMatchObject({ ok: true });
      for (const role of ['clerk', 'employee', 'masterData', 'seesCosts'] as const) {
        expect(await reverse(draft.id, {}, role)).toMatchObject({ ok: false, status: 403 });
      }
      expect(await room.status(draft.id)).toBe('posted');
      expect(await room.quantities()).toEqual([5]);
    });
  });

  describe('Copy', () => {
    it('makes a draft of today with the same header and lines, numbered without gaps', async () => {
      await room.batch('GLUE', 'L1');
      const customer = (await room.create('masterData', 'erp_customer', { code: 'C1', name: 'Harbour Cafe' })).id;
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 500 }, { item: 'GLUE', batch: 'L1', quantity: 5 }], { date: day(-9) });
      const draft = await room.draft({
        type: 'issue', reason: 'sample', from: 'MAIN', date: day(-5), customer, party_document_number: 'PO-12', note: 'By courier',
        lines: [{ item: 'DESK', quantity: 1 }, { item: 'SCREW', quantity: 1.5, unit: UNITS.box }, { item: 'GLUE', batch: 'L1', quantity: 2 }],
      });
      expect(await room.call('clerk', 'DELETE', `/data/erp_stock_movement_line/${draft.lines[0]}`)).toMatchObject({ ok: true });
      expect(await room.post(draft.id)).toMatchObject({ ok: true });
      await room.unitHolds('SCREW', UNITS.box, 100);

      const { data } = await copy(draft.id);
      expect(await movement(data.id)).toMatchObject({
        movement_number: data.movement_number, status: 'draft', movement_type: 'issue', reason: 'sample', movement_date: day(), reverses: null,
        from_warehouse: room.idOf('MAIN'), to_warehouse: null, customer, party_document_number: 'PO-12', note: 'By courier', last_line_number: 2,
      });
      // What a box holds now, not what it held then.
      expect(await linesOf(data.id)).toMatchObject([
        { line_number: 1, item: room.idOf('SCREW'), batch: null, quantity: 1.5, unit: UNITS.box, base_units_per_unit: 100, base_quantity: 150 },
        { line_number: 2, item: room.idOf('GLUE'), batch: room.idOf('L1'), quantity: 2, unit: UNITS.kilogram, base_quantity: 2 },
      ]);
      expect(await room.status(draft.id)).toBe('posted');
      expect(await room.post(data.id)).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({ 'SCREW MAIN': 50, 'GLUE L1 MAIN': 1 });
    });

    it('belongs to whoever copied: they change it, add a line and delete it', async () => {
      const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }, { item: 'DESK', quantity: 6 }]);
      const { data } = await copy(receipt.id);
      const [, second] = await linesOf(data.id);
      expect(await room.editLine(second.id, { quantity: 7 })).toMatchObject({ ok: true });
      expect(await room.addLine(data.id, { item: 'DESK', quantity: 1 })).toMatchObject({ ok: true });
      expect((await linesOf(data.id)).map(({ line_number, quantity }) => [line_number, quantity])).toEqual([[1, 5], [2, 7], [3, 1]]);
      expect(await room.call('clerk', 'DELETE', `/data/erp_stock_movement/${data.id}`)).toMatchObject({ ok: true });
      expect((await linesOf(receipt.id)).map(({ quantity }) => quantity)).toEqual([5, 6]);
    });

    it('takes over a line that posting will refuse, in its place', async () => {
      const lines = [{ item: 'DESK', quantity: 1.5 }, { item: 'DESK', quantity: 5 }, { item: 'SCREW', quantity: 0.333, unit: UNITS.box }, { item: 'GLUE', quantity: 2 }];
      const draft = await room.draft({ type: 'receipt', to: 'MAIN', lines });
      const { data } = await copy(draft.id);
      expect((await linesOf(data.id)).map((line) => [line.line_number, line.quantity, line.base_quantity])).toEqual([[1, 1.5, null], [2, 5, 5], [3, 0.333, null], [4, 2, 2]]);
      expect(await movement(data.id)).toMatchObject({ last_line_number: 4 });
      expect(await room.post(data.id)).toMatchObject({ code: 'TOO_MANY_DECIMALS' });
    });

    it('of a draft without lines, and of a reversed and a reversing movement', async () => {
      const empty = await copy((await room.draft({ type: 'receipt', to: 'MAIN', lines: [] })).id);
      expect(await linesOf(empty.data.id)).toEqual([]);

      const receipt = await room.receive('MAIN', [{ item: 'SCREW', quantity: 2, unit: UNITS.box }]);
      const reversal = (await reverse(receipt.id)).data.id;
      for (const [id, quantity, unit] of [[receipt.id, 2, UNITS.box], [reversal, 400, UNITS.piece]] as const) {
        const { data } = await copy(id);
        expect(await movement(data.id)).toMatchObject({ status: 'draft', reverses: null, movement_type: 'receipt' });
        expect(await linesOf(data.id)).toMatchObject([{ quantity, unit, base_quantity: 400 }]);
        expect(await room.post(data.id)).toMatchObject({ ok: true });
      }
      expect(await room.onHand()).toEqual({ 'SCREW MAIN': 800 });
    });

    it('keeps what a line cost for those who see costs, and does not mention it to others', async () => {
      const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 5, unit_cost: 12.5 }, { item: 'DESK', quantity: 1 }]);
      const byManager = await copy(receipt.id, 'manager');
      expect((await linesOf(byManager.data.id)).map(({ unit_cost }) => unit_cost)).toEqual([12.5, null]);

      const byClerk = await copy(receipt.id, 'clerk');
      expect(byClerk.data).toEqual({ id: expect.any(String), movement_number: expect.any(String) });
      const [line] = await linesOf(byClerk.data.id);
      expect(line.unit_cost).toBeNull();
      const seen = await room.call('clerk', 'GET', `/data/erp_stock_movement_line/${line.id}`);
      const { record } = seen.data;
      expect(record.id).toBe(line.id);
      expect(Object.keys(record).filter((field) => /cost/i.test(field))).toEqual([]);
      // Field by field: in the whole answer, a time such as 14:42:12.579 reads as the cost too.
      expect(Object.values(record).map(Number)).not.toContain(12.5);
    });

    it('is for those who enter movements', async () => {
      const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
      for (const role of ['employee', 'masterData', 'seesCosts'] as const) expect(await copy(receipt.id, role)).toMatchObject({ ok: false, status: 403 });
      expect(await room.rows('erp_stock_movement')).toHaveLength(1);
    });
  });
});

/** The permission sets of the app, with Sees Costs turned into one that reads movements and holds these capabilities. */
const seesCostsBecomes = (systemPermissions: string[]) => config.permissions!.map((set) =>
  set.name === 'erp_sees_costs' ? { ...set, objects: { erp_stock_movement: { allowRead: true } }, systemPermissions } : set);

describe('Reversing opening stock, found goods and scrap', () => {
  it('needs the right to post them too', async () => {
    // Our own permission sets give both rights together. A company may make one that does not.
    const permissions = seesCostsBecomes(['erp_reverse_movement']);
    const room = await openStockroom({ ...config, permissions } as typeof config);
    try {
      const { reverse } = reversing(room);
      const found = await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }], { reason: 'found' });
      const purchase = await room.receive('MAIN', [{ item: 'DESK', quantity: 2 }]);
      expect(await reverse(found.id, {}, 'seesCosts')).toMatchObject({
        code: 'REASON_NOT_ALLOWED', message: 'Only a stock manager reverses a movement with the reason Opening Stock, Found, Scrap or Other.',
      });
      expect(await room.status(found.id)).toBe('posted');
      expect(await reverse(purchase.id, {}, 'seesCosts')).toMatchObject({ ok: true });
      expect(await reverse(found.id)).toMatchObject({ ok: true });
    } finally {
      await room.close();
    }
  });
});

describe('The bodies of Reverse and Copy', () => {
  it('check the right of the caller themselves', async () => {
    // Without what the platform checks before it runs them.
    const open = ({ requiredPermissions: _, ...action }: NonNullable<typeof config.actions>[number]) => action;
    const objects = config.objects!.map((object) => ({ ...object, actions: object.actions?.map(open) }));
    const app = { ...config, objects, actions: config.actions!.map(open), permissions: seesCostsBecomes([]) };
    const room = await openStockroom(app as typeof config);
    try {
      const { reverse, copy } = reversing(room);
      const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
      const refused = { status: 403, code: 'NOT_ALLOWED', message: 'You may not do this. Ask an administrator for the permission.' };
      expect(await reverse(receipt.id, {}, 'clerk')).toMatchObject(refused);
      expect(await reverse(receipt.id, {}, 'seesCosts')).toMatchObject(refused);
      expect(await copy(receipt.id, 'seesCosts')).toMatchObject(refused);
      expect(await room.status(receipt.id)).toBe('posted');
      expect(await room.rows('erp_stock_movement')).toHaveLength(1);
    } finally {
      await room.close();
    }
  });
});
