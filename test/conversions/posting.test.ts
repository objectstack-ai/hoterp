import { describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { examples, ok, refused } from './checks';
import type { Goods } from './conversion-room';

const G1: Goods = ['5 GLUE', { batch: 'G1' }];
const shares = { share_by: 'shares' } as const;

describe('Converting items: what is posted and what is refused', () => {
  const its = examples();
  /** Glue in batches, each `[number, expires so many days from today, how much]`. */
  const glue = async (...batches: [string, number, number][]) => {
    for (const [number, expires, quantity] of batches) {
      await its.room.batch('GLUE', number, day(expires));
      await its.room.bought('GLUE', quantity, 4, { batch: number });
    }
  };
  const batchOf = async (batch_number: string) => {
    const [batch] = await its.room.rows('erp_batch', { batch_number });
    return batch && String(batch.expires_on ?? '').slice(0, 10);
  };
  const lossOf = async (conversion: { id: string }) => {
    const { out_quantity, in_quantity, loss_quantity, loss_percentage, compared_in, comparison, left_out } = await its.room.conversion(conversion);
    return [out_quantity, in_quantity, loss_quantity, loss_percentage].map((figure) => (figure == null ? null : Number(figure))).concat([compared_in, comparison, left_out] as never[]);
  };

  it('EX-07-101: a drum into bottles', async () => {
    const { room } = its;
    await glue(['G1', 100, 25]);
    await room.bought('EMPTY', 60, 0.2);
    const drum = await room.converted([['25 GLUE', { batch: 'G1' }], '48 EMPTY'], ['48 GLUEB'], { compare_in: UNITS.kilogram });
    await room.knowBatches();
    expect(await room.onHand()).toEqual({ 'EMPTY MAIN': 12, [`GLUEB ${drum.number} MAIN`]: 48 });
    expect(await batchOf(drum.number)).toBe(day(100));
    expect(await lossOf(drum)).toEqual([25, 24, 1, 4, UNITS.kilogram, 'not_compared', 'EMPTY']);
    expect((await room.conversion(drum)).listed_loss).toBeNull();
    await room.valued();
    expect(await room.worthOf(drum)).toEqual([109.6, [109.6]]);
    expect(await room.stock('GLUE', 'GLUEB', 'EMPTY')).toEqual({ GLUE: [0, 0], GLUEB: [48, 109.6], EMPTY: [12, 2.4] });
  });

  it('EX-07-105: nobody said how the cost is shared', async () => {
    const { room } = its;
    await room.bought('BOARD', 10, 30);
    await glue(['G1', 100, 25]);
    expect(await room.tried(['10 BOARD'], ['10 LARGE', '20 SMALL'])).toMatchObject(refused('SHARE_BY_MISSING'));
    expect(await room.tried([['25 GLUE', { batch: 'G1' }]], ['2 GLUEB', '23 TIN'], { share_by: 'quantity' }, 'manager')).toMatchObject(refused('SHARE_BY_MISSING', 'GLUEB, TIN'));
    expect(await room.tried(['10 BOARD'], [['10 LARGE', { share: 3 }], '20 SMALL'], shares)).toMatchObject(refused('SHARE_MISSING', 'SMALL'));
    expect(await room.tried(['10 BOARD'], [['10 LARGE', { share: 0 }], ['20 SMALL', { share: 0 }]], shares)).toMatchObject(refused('SHARE_MISSING'));
    expect(await room.rows('erp_stock_ledger', { reason: 'converted' })).toEqual([]);
  });

  it('EX-07-116: the earliest expiry', async () => {
    const { room } = its;
    await glue(['G1', 100, 15], ['G2', 50, 15]);
    const into = (new_batch: string, expires_on?: string) => room.tried([G1, ['5 GLUE', { batch: 'G2' }]], [['20 GLUEB', { new_batch, ...(expires_on && { expires_on }) }]]);
    expect(await into('B9')).toMatchObject(ok);
    expect(await into('B10', day(30))).toMatchObject(ok);
    expect(await into('B11', day(60))).toMatchObject(refused('EXPIRES_AFTER_WHAT_GOES_IN', day(60), day(50)));
    expect([await batchOf('B9'), await batchOf('B10')]).toEqual([day(50), day(30)]);
  });

  it('EX-07-117: into a batch that is there', async () => {
    const { room } = its;
    await glue(['G2', 50, 10]);
    for (const [number, expires] of [['B7', 80], ['B8', 40]] as const) {
      await room.batch('GLUEB', number, day(expires));
      await room.bought('GLUEB', 2, 5, { batch: number });
    }
    const into = (batch: string) => room.tried([['5 GLUE', { batch: 'G2' }]], [['10 GLUEB', { batch }]]);
    expect(await into('B7')).toMatchObject(refused('EXPIRES_AFTER_WHAT_GOES_IN', 'B7', day(80), day(50)));
    expect(await into('B8')).toMatchObject(ok);
    expect([await batchOf('B7'), await batchOf('B8')]).toEqual([day(80), day(40)]);
    expect(await room.onHand()).toMatchObject({ 'GLUEB B7 MAIN': 2, 'GLUEB B8 MAIN': 12, 'GLUE G2 MAIN': 5 });
  });

  it('a conversion that is refused leaves no expiry on the batch that it made', async () => {
    const { room } = its;
    await glue(['G0', 100, 10], ['G1', 20, 3]);
    await room.write('erp_batch', { id: room.idOf('G0'), expires_on: null });
    const draft = await room.drafted([['5 GLUE', { batch: 'G1' }]], ['10 GLUEB']);
    expect(await room.postConversion(draft)).toMatchObject(refused('NOT_ENOUGH_STOCK'));
    expect(await batchOf(draft.number)).toBe('');
    const [leaves] = await room.conversionLines(draft);
    expect(await room.call('clerk', 'PATCH', `/data/erp_conversion_line/${leaves.id}`, { batch: room.idOf('G0') })).toMatchObject(ok);
    const posted = await room.postConversion(draft);
    expect(posted).toMatchObject(ok);
    expect(posted.data).not.toHaveProperty('outcome');
    expect(await batchOf(draft.number)).toBe('');
  });

  it.each([['another day', 50, 50], ['no day', null, 20]])('the number of a conversion that was reversed, used again for what expires on %s', async (_, expires, then) => {
    const { room } = its;
    await glue(['G1', 20, 5], ['G2', 50, 5]);
    if (expires === null) await room.write('erp_batch', { id: room.idOf('G2'), expires_on: null });
    const into = [['10 GLUEB', { new_batch: 'B1' }]] as Goods[];
    await room.undone(await room.converted([['5 GLUE', { batch: 'G1' }]], into));
    expect(await batchOf('B1')).toBe(day(20));
    expect(await room.tried([['5 GLUE', { batch: 'G2' }]], into)).toMatchObject({ ...ok, data: { outcome: 'expiry', batch: 'B1', was: day(20), now_expires_on: day(then) } });
    expect(await batchOf('B1')).toBe(day(then));
  });

  it.each([['the first by its record', true], ['the first by its number', false], ['both by their number', null]])('two lines into one batch without goods, %s: the earliest day counts', async (_, named) => {
    const { room } = its;
    await glue(['G1', 100, 10]);
    await room.batch('GLUEB', 'E0', day(70));
    const by = (record: boolean | null) => (record ? { batch: 'E0' } : { new_batch: 'E0' });
    const into = ([[5, named], [6, named === null ? null : !named]] as const).map(([quantity, record], i): Goods => [`${quantity} GLUEB`, { ...by(record), expires_on: day([20, 50][i]) }]);
    expect(await room.tried([['10 GLUE', { batch: 'G1' }]], into)).toMatchObject(ok);
    expect(await batchOf('E0')).toBe(day(20));
    expect(await room.onHand()).toEqual({ 'GLUEB E0 MAIN': 11 });
  });

  it('what a line that goes out, and one that needs no share, do not keep', async () => {
    const { room } = its;
    await room.bought('BOARD', 10, 30);
    const cut = await room.converted(['10 BOARD'], [['10 LARGE', { share: 3 }], ['20 SMALL', { share: 1 }]], { share_by: 'quantity' });
    expect((await room.conversionLines(cut)).map(({ share }) => share ?? null)).toEqual([null, null, null]);
    expect((await room.conversionLines(await room.drafted([['1 BOARD', { new_batch: 'X', expires_on: day(9), share: 2 }]], ['1 LARGE']))).map(({ new_batch, expires_on, share }) => [new_batch ?? null, expires_on ?? null, share ?? null])[0]).toEqual([null, null, null]);
  });

  it('an item or a warehouse that is not in use, and a day to come', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100);
    const tried = () => room.tried(['1 DESK'], ['1 OLD']);
    expect(await room.tried(['1 DESK'], ['1 OLD'], { date: day(2) })).toMatchObject(refused('DATE_IN_FUTURE'));
    for (const [object, id, code] of [['erp_item', room.idOf('OLD'), 'ITEM_INACTIVE'], ['erp_warehouse', room.idOf('SHOP'), 'WAREHOUSE_INACTIVE']] as const) {
      const draft = await room.drafted(['1 DESK'], ['1 OLD'], object === 'erp_warehouse' ? { warehouse: id } : {});
      await room.write(object, { id, active: false });
      const answer = await room.postConversion(draft);
      await room.write(object, { id, active: true });
      expect(answer).toMatchObject(refused(code));
    }
    expect(await tried()).toMatchObject(ok);
  });

  it('EX-07-118: an expired, a blocked and a held batch', async () => {
    const { room } = its;
    await room.batch('GLUE', 'G3', day(-1));
    await room.bought('GLUE', 5, 4, { batch: 'G3', date: day(-3) });
    await glue(['G4', 100, 5], ['G5', 100, 5]);
    expect(await room.press('erp_batch', 'erp_block_batch', room.idOf('G4'), 'qualityManager', { why: 'Smells' })).toMatchObject(ok);
    const balance = (await room.rows('erp_stock_balance', { batch: room.idOf('G5') }))[0];
    expect(await room.press('erp_stock_balance', 'erp_hold_goods', balance.id, 'clerk', { quantity: 3, reason: 'material' })).toMatchObject(ok);
    const codes = [];
    for (const batch of ['G3', 'G4', 'G5']) codes.push((await room.tried([['5 GLUE', { batch }]], ['10 GLUEB'])).code);
    expect(codes).toEqual(['BATCH_EXPIRED', 'BATCH_BLOCKED', 'NOT_ENOUGH_STOCK']);
  });

  it('EX-07-119: reserved for somebody', async () => {
    const { room } = its;
    await room.desks(10);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 8 }] });
    const refusal = await room.tried(['5 DESK'], ['5 NEW']);
    expect(refusal.ok).toBe(false);
    expect(refusal.message).toContain(order.number);
    expect(await room.tried(['2 DESK'], ['2 NEW'])).toMatchObject(ok);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 8, 'NEW MAIN': 2 });
  });

  it('EX-07-120: where did it go, and what is in it', async () => {
    const { room } = its;
    await room.batch('GLUE', 'G1', day(100));
    const receipt = await room.bought('GLUE', 25, 4, { batch: 'G1' });
    await room.bought('EMPTY', 60, 0.2);
    const drum = await room.converted([['25 GLUE', { batch: 'G1' }], '48 EMPTY'], ['48 GLUEB']);
    await room.knowBatches();
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUEB', quantity: 10 }] });
    const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: order.lines[0], quantity: 10, batch: drum.number }] });
    const went = await room.press('erp_batch', 'erp_where_did_it_go', room.idOf('G1'), 'clerk');
    const inside = await room.press('erp_batch', 'erp_what_is_in_it', room.idOf(drum.number), 'clerk');
    const lines = [{ item: 'GLUE', went_out: '25', came_in: null }, { item: 'EMPTY', went_out: '48', came_in: null }, { item: 'GLUEB', went_out: null, came_in: '48' }]
      .map((line) => expect.objectContaining({ conversion: drum.number, level: '1', ...line }));
    for (const answer of [went, inside]) {
      expect(answer).toMatchObject(ok);
      expect(answer.data.conversions).toHaveLength(3);
      expect(answer.data.conversions).toEqual(expect.arrayContaining(lines));
    }
    expect(JSON.stringify(went.data)).toContain(delivery.number);
    expect(JSON.stringify(went.data)).toContain('"party":"North"');
    expect(JSON.stringify(inside.data)).toContain(receipt.number);
  });

  it('where a batch went that was converted twice, the second time beside what came of the first', async () => {
    const { room } = its;
    await room.batch('GLUE', 'G1', day(100));
    await room.bought('GLUE', 10, 4, { batch: 'G1' });
    const first = await room.converted([['5 GLUE', { batch: 'G1' }]], [['10 GLUEB', { new_batch: 'B1' }]]);
    await room.knowBatches();
    const second = await room.converted([['5 GLUE', { batch: 'G1' }], ['5 GLUEB', { batch: 'B1' }]], ['1 SECOND'], {}, 'manager');
    const went = await room.press('erp_batch', 'erp_where_did_it_go', room.idOf('G1'), 'clerk');
    expect(went).toMatchObject(ok);
    expect(went.data.orders ?? []).toEqual([]);
    const said = went.data.conversions.map((line: Record<string, string>) => [line.conversion, line.level, line.item, line.went_out, line.came_in]);
    expect(said).toHaveLength(5);
    expect(said).toEqual(expect.arrayContaining([
      [first.number, '1', 'GLUE', '5', null], [first.number, '1', 'GLUEB', null, '10'],
      [second.number, '1', 'GLUE', '5', null], [second.number, '1', 'GLUEB', '5', null], [second.number, '1', 'SECOND', null, '1'],
    ]));
  });

  it('keeps for the costing job what became what, also where a work order made the same before, and not what came in for nothing', async () => {
    const { room } = its;
    const engine = room.stack.kernel.getService<any>('objectql');
    const pairs = async () => (await room.rows('erp_item_made_from', { item: room.idOf('DESK') })).map(({ product, converted }) => [room.codeOf(product), Boolean(converted)]).sort();
    await engine.delete('erp_item_made_from', { where: { item: room.idOf('DESK') }, multi: true, context: { isSystem: true } });
    const [{ organization_id }] = await room.rows('erp_item', { id: room.idOf('DESK') });
    await engine.insert('erp_item_made_from', { item: room.idOf('DESK'), product: room.idOf('NEW'), ...(organization_id && { organization_id }) }, { context: { isSystem: true } });
    expect(await pairs()).toEqual([['NEW', false]]);
    await room.bought('DESK', 10, 100);
    await room.converted(['10 DESK'], [['10 NEW', { share: 3 }], ['1 SECOND', { share: 1 }], ['4 EMPTY', { share: 0 }]], { share_by: 'shares' });
    expect(await pairs()).toEqual([['NEW', true], ['SECOND', true]]);
  });

  it('EX-07-125: the same item on both sides, out lines only, and too many lines', async () => {
    const { room } = its;
    await glue(['G1', 100, 10]);
    expect(await room.tried([G1], [['5 GLUE', { new_batch: 'B2' }]])).toMatchObject(refused('ITEM_ON_BOTH_SIDES', 'GLUE'));
    expect(await room.tried([G1], [])).toMatchObject(refused('CONVERSION_ONE_SIDED'));
    expect(await room.tried([], ['5 GLUEB'])).toMatchObject(refused('CONVERSION_ONE_SIDED'));
    const { id } = await room.drafted([], []);
    const engine = room.stack.kernel.getService<any>('objectql');
    const lines = Array.from({ length: 501 }, (_, i) => ({ conversion: id, line_number: i + 1, unit: UNITS.piece, ...room.lineOf(i ? '1 DESK' : '1 NEW', i ? 'out' : 'in') }));
    for (let i = 0; i < lines.length; i += 100) await engine.insert('erp_conversion_line', lines.slice(i, i + 100), { context: { isSystem: true } });
    expect(await room.postConversion({ id })).toMatchObject(refused('TOO_MANY_LINES'));
  });

  it('EX-07-126: dated back to when it was good', async () => {
    const { room } = its;
    await room.batch('GLUE', 'G3', day(-1));
    await room.bought('GLUE', 5, 4, { batch: 'G3', date: day(-3) });
    const back = (by: 'clerk' | 'manager') => room.tried([['5 GLUE', { batch: 'G3' }]], ['10 GLUEB'], { date: day(-2) }, by);
    expect((await back('clerk')).ok).toBe(false);
    expect(await back('manager')).toMatchObject(ok);
  });

  it('EX-07-127: who may', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100);
    const conversion = await room.converted(['5 DESK'], ['5 NEW'], {}, 'clerk');
    await room.valued();
    expect((await room.reverse(conversion, undefined, 'clerk')).ok).toBe(false);
    expect((await room.worthWindow(conversion, 'clerk')).ok).toBe(false);
    expect((await room.call('employee', 'GET', `/data/erp_conversion/${conversion.id}`)).ok).toBe(false);
    expect(await room.worthWindow(conversion, 'manager')).toMatchObject({ ok: true, data: { went_out: expect.stringContaining('500.00'), came_in: expect.stringContaining('500.00') } });
    expect(await room.reverse(conversion, undefined, 'manager')).toMatchObject(ok);
  });

  it('only Post writes which items went out and came in', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100);
    const texts = async (conversion: { id: string }) => {
      const { items_out, items_in } = await room.conversion(conversion);
      return [items_out, items_in];
    };
    const typed = { items_out: 'GLUE', items_in: 'GLUE' };
    for (const by of ['clerk', 'manager'] as const) {
      const made = await room.call(by, 'POST', '/data/erp_conversion', { warehouse: room.idOf('MAIN'), ...typed });
      if (made.ok) expect(await texts(made.data.record ?? made.data)).toEqual([null, null]);
      const draft = await room.drafted(['5 DESK'], ['5 NEW']);
      await room.call(by, 'PATCH', `/data/erp_conversion/${draft.id}`, typed);
      expect(await texts(draft)).toEqual([null, null]);
      expect(await room.postConversion(draft)).toMatchObject(ok);
      expect(await texts(draft)).toEqual(['DESK', 'NEW']);
      await room.call(by, 'PATCH', `/data/erp_conversion/${draft.id}`, typed);
      expect(await texts(draft)).toEqual(['DESK', 'NEW']);
    }
  });

  it('EX-07-128: a copy', async () => {
    const { room } = its;
    await glue(['G1', 100, 25]);
    await room.bought('EMPTY', 60, 0.2);
    const drum = await room.converted([['25 GLUE', { batch: 'G1' }], '48 EMPTY'], [['48 GLUEB', { expires_on: day(90) }]], { compare_in: UNITS.kilogram, date: day(0) });
    const copy = await room.pressed('erp_copy_conversion', drum.id, 'clerk');
    expect(copy).toMatchObject(ok);
    const draft = await room.conversion(copy.data);
    expect(draft).toMatchObject({ status: 'draft', compare_in: UNITS.kilogram });
    expect([String(draft.conversion_date).slice(0, 10), draft.out_quantity, draft.items_out]).toEqual([day(0), null, null]);
    expect((await room.conversionLines(copy.data)).map(({ side, item, quantity, batch, new_batch, expires_on }) => [side, room.codeOf(item), Number(quantity), batch, new_batch, expires_on]))
      .toEqual([['out', 'GLUE', 25, null, null, null], ['out', 'EMPTY', 48, null, null, null], ['in', 'GLUEB', 48, null, null, null]]);
    // The next line of the copy goes on after these.
    await room.create('clerk', 'erp_conversion_line', { conversion: copy.data.id, side: 'in', item: room.idOf('NEW'), quantity: 1 });
    expect((await room.conversionLines(copy.data)).map(({ line_number }) => line_number)).toEqual([1, 2, 3, 4]);
  });

  it('EX-07-134: reversed too late', async () => {
    const { room } = its;
    await room.bought('DESK', 20, 100);
    const first = await room.converted(['10 DESK'], ['10 NEW']);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'NEW', quantity: 4 }] });
    const reserved = await room.reverse(first);
    expect(reserved.ok).toBe(false);
    expect(reserved.message).toContain(order.number);
    const second = await room.converted(['10 DESK'], ['10 SECOND']);
    const [balance] = await room.rows('erp_stock_balance', { item: room.idOf('SECOND') });
    expect(await room.press('erp_stock_balance', 'erp_hold_goods', balance.id, 'clerk', { quantity: 2, reason: 'material' })).toMatchObject(ok);
    const [hold] = await room.rows('erp_hold');
    const held = await room.reverse(second);
    expect(held.ok).toBe(false);
    expect(held.message).toContain(hold.hold_number);
  });

  it('EX-07-136: an expiry that is lost', async () => {
    const { room } = its;
    await glue(['G2', 5, 5]);
    const into = (by: 'clerk' | 'manager') => room.tried([['5 GLUE', { batch: 'G2' }]], ['5 TIN'], {}, by);
    expect(await into('clerk')).toMatchObject(refused('EXPIRY_IS_LOST', 'TIN', day(5)));
    expect(await into('manager')).toMatchObject({ ok: true, data: { outcome: 'expiry_lost', lost: 'TIN', expires_on: day(5) } });
  });

  it('EX-07-228: bottles, and an empty drum', async () => {
    const { room } = its;
    await glue(['G1', 90, 50]);
    const filled = (share: number, number: string) => room.tried([['25 GLUE', { batch: 'G1' }]], [['48 GLUEB', { share: 1, new_batch: number }], ['1 EMPTY', { share }]], { share_by: 'shares' }, 'clerk');
    const first = await filled(0, 'B1');
    expect(first).toMatchObject(ok);
    expect(first.data).not.toHaveProperty('lost');
    expect(await batchOf('B1')).toBe(day(90));
    expect(await filled(1, 'B2')).toMatchObject(refused('EXPIRY_IS_LOST', 'EMPTY', day(90)));
    // Where the bottles are worth nothing themselves, the expiry goes on with nobody.
    expect(await room.tried([['25 GLUE', { batch: 'G1' }]], [['48 GLUEB', { share: 0, new_batch: 'B3' }], ['1 EMPTY', { share: 1 }]], { share_by: 'shares' }, 'clerk')).toMatchObject(refused('EXPIRY_IS_LOST', 'EMPTY', day(90)));
  });

  it('EX-07-234: a batch that has a day already', async () => {
    const { room } = its;
    await room.desks(2);
    await room.batch('GLUE', 'L9', day(40));
    await room.batch('GLUE', 'L10', day(40));
    const kept = await room.tried(['1 DESK'], [['1 GLUE', { batch: 'L9' }]]);
    expect(kept).toMatchObject({ ...ok, data: { outcome: 'expiry', batch: 'L9', now_expires_on: day(40) } });
    expect(await batchOf('L9')).toBe(day(40));
    expect(await room.tried(['1 DESK'], [['1 GLUE', { batch: 'L10', expires_on: day(20) }]])).toMatchObject({ ...ok, data: { outcome: 'expiry', batch: 'L10', was: day(40), now_expires_on: day(20) } });
    expect(await batchOf('L10')).toBe(day(20));
  });

  it('EX-07-137: more than went out, and nothing to compare', async () => {
    const { room } = its;
    await glue(['G1', 100, 20]);
    await room.desks(100);
    const ten: Goods = ['10 GLUE', { batch: 'G1' }];
    expect(await lossOf(await room.converted([ten], ['24 GLUEB'], { compare_in: UNITS.kilogram }))).toEqual([10, 12, -2, -20, UNITS.kilogram, null, null]);
    expect(await lossOf(await room.converted(['100 DESK'], ['1 SCREW']))).toEqual([100, 1, 99, 99, UNITS.piece, null, null]);
    expect(await lossOf(await room.converted([ten], ['5 EMPTY'], {}, 'manager'))).toEqual([null, null, null, null, null, 'not_compared', null]);
  });

  it('EX-07-139: entered after a count', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, { date: day(-1) });
    const count = await room.startCount('MAIN');
    await room.add(count.id, 'DESK', 10);
    await room.add(count.id, 'NEW', 0);
    expect(await room.postCount(count.id)).toMatchObject(ok);
    expect(await room.tried(['10 DESK'], ['10 NEW'], { date: day(-1) }, 'manager')).toMatchObject(ok);
    expect(await room.toCountAgain()).toEqual({ 'DESK MAIN': count.number, 'NEW MAIN': count.number });
  });

  it('EX-07-140: in a closed period', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, { date: day(-1) });
    await room.closeThrough(day(-1));
    expect(await room.tried(['10 DESK'], ['10 NEW'], { date: day(-1) }, 'manager')).toMatchObject(refused('PERIOD_CLOSED'));
  });

  it('a row of On hand becomes a draft with what may be used of it', async () => {
    const { room } = its;
    await glue(['G1', 100, 25]);
    const [balance] = await room.rows('erp_stock_balance', { batch: room.idOf('G1') });
    expect(await room.press('erp_stock_balance', 'erp_hold_goods', balance.id, 'clerk', { quantity: 3, reason: 'material' })).toMatchObject(ok);
    const draft = await room.press('erp_stock_balance', 'erp_convert_stock', balance.id, 'clerk');
    expect(draft).toMatchObject(ok);
    expect((await room.conversionLines(draft.data)).map(({ side, item, batch, quantity }) => [side, room.codeOf(item), room.codeOf(batch), Number(quantity)])).toEqual([['out', 'GLUE', 'G1', 22]]);
  });
});
