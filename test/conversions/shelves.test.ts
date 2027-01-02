import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ownerOf } from '../restored/bin';
import { openShelfroom } from '../shelves/shelfroom';
import { converting, day, type ConversionOf } from './conversion-room';

/**
 * Lines of a conversion name shelves as those of an issue and a receipt: rule 361 of docs/stages/07/design.md with rules 381 to 391. EX-07-206 and 207 have both, and what those goods are worth is as without
 * shelves (posting.test.ts). The others say only where the goods are that a line names.
 * Stories of both against the second calculation: test/shelves/stories.test.ts.
 */
const openBoth = async () => {
  const shelfroom = await openShelfroom();
  const room = { ...shelfroom, ...converting(shelfroom) };
  await room.furtherItems();
  return room;
};
type On = [goods: string, shelf?: string, more?: Record<string, unknown>];

describe('Conversions in a warehouse with shelves', () => {
  let room: Awaited<ReturnType<typeof openBoth>>;
  beforeAll(async () => { room = await openBoth(); });
  afterAll(() => room?.close());
  beforeEach(() => room.fresh());
  const on = (lines: On[]) => lines.map(([goods, shelf, more]): [string, Record<string, unknown>] => [goods, { ...(shelf ? { shelf: room.shelfOf(shelf) } : {}), ...more }]);
  const drafted = (out: On[], into: On[], values?: ConversionOf) => room.drafted(on(out), on(into), values);
  const said = (message: RegExp) => ({ ok: false, message: expect.stringMatching(message) });
  const placesOf = async (draft: { id: string }) => (await room.conversionLines(draft)).map(({ side, quantity, shelf, shelf_place }) => [side, Number(quantity), room.codeOfShelf(shelf), shelf_place !== '000000']);

  it('EX-07-206: a conversion from one shelf to another, reversed', async () => {
    await room.put('TOP', { A1: 4, B1: 6 });
    const draft = await drafted([['3 TOP', 'A1']], [['3 BOARD', 'A2']]);
    expect(await room.postConversion(draft)).toMatchObject({ ok: true });
    expect([await room.on('TOP'), await room.on('BOARD')]).toEqual([{ A1: 1, B1: 6 }, { A2: 3 }]);
    // The second case: one of them was moved before.
    await room.carried(['BOARD', 1, 'A2', 'B1']);
    expect(await room.reverse(draft)).toMatchObject(said(/A2[^]*2[^]*B1[^]*1/));
    await room.carried(['BOARD', 1, 'B1', 'A2']);
    await room.undone(draft);
    expect([await room.on('TOP'), await room.on('BOARD')]).toEqual([{ A1: 4, B1: 6 }, {}]);
    await room.allAddsUp();
  });

  it('EX-07-207: the shelf has too little, the warehouse enough', async () => {
    await room.put('TOP', { A1: 4, B1: 6 });
    expect(await room.postConversion(await drafted([['5 TOP', 'A1']], [['5 BOARD', 'A2']]))).toMatchObject(said(/A1[^]*4[^]*B1[^]*6/));
    expect([await room.on('TOP'), await room.on('BOARD')]).toEqual([{ A1: 4, B1: 6 }, {}]);
    expect(await room.postConversion(await drafted([['4 TOP', 'A1'], ['1 TOP', 'B1']], [['5 BOARD', 'A2']]))).toMatchObject({ ok: true });
    expect([await room.on('TOP'), await room.on('BOARD')]).toEqual([{ B1: 5 }, { A2: 5 }]);
    await room.allAddsUp();
  });

  it('takes from the shelf of each line and puts onto it, and a reversal goes back shelf for shelf', async () => {
    await room.put('DESK', { A1: 5, B1: 4, '–': 3 });
    const draft = await drafted([['2 DESK', 'A1'], ['1 DESK', 'B1'], ['1 DESK']], [['3 NEW', 'A2'], ['1 NEW']]);
    expect(await room.postConversion(draft)).toMatchObject({ ok: true });
    expect([await room.on('DESK'), await room.on('NEW')]).toEqual([{ A1: 3, B1: 3, '–': 2 }, { A2: 3, '–': 1 }]);
    const reversal = await room.undone(draft);
    expect([await room.on('DESK'), await room.on('NEW')]).toEqual([{ A1: 5, B1: 4, '–': 3 }, {}]);
    // The lines of a reversal keep their side.
    expect(await placesOf(reversal)).toEqual([['out', 2, 'A1', true], ['out', 1, 'B1', true], ['out', 1, '–', false], ['in', 3, 'A2', true], ['in', 1, '–', false]]);
    await room.allAddsUp();
  });

  it('is refused when the shelf has too little, and says where the item lies', async () => {
    await room.put('DESK', { A1: 1, B1: 4 });
    expect(await room.postConversion(await drafted([['2 DESK', 'A1']], [['2 NEW']]))).toMatchObject(said(/A1[^]*B1/));
    expect(await room.postConversion(await drafted([['2 DESK']], [['2 NEW']]))).toMatchObject(said(/B1/));
    expect(await room.on('DESK')).toEqual({ A1: 1, B1: 4 });
  });

  it('is not reversed once what came in was carried to another shelf', async () => {
    await room.put('DESK', { A1: 2 });
    const draft = await drafted([['2 DESK', 'A1']], [['2 NEW', 'A1']]);
    expect(await room.postConversion(draft)).toMatchObject({ ok: true });
    await room.carried(['NEW', 2, 'A1', 'B1']);
    expect(await room.reverse(draft)).toMatchObject(said(/B1/));
    await room.carried(['NEW', 2, 'B1', 'A1']);
    expect(await room.reverse(draft)).toMatchObject({ ok: true });
  });

  it('refuses a shelf of another warehouse, one with others in it, and an inactive one for what comes in only', async () => {
    await room.put('DESK', { A1: 5 });
    await room.shelf('S1', undefined, { warehouse: 'SHOP' });
    await room.editShelf('B1', { active: false });
    const { id } = await drafted([['1 DESK', 'A1']], [['1 NEW', 'A1']]);
    const [out, into] = await room.conversionLines({ id });
    const put = (line: Record<string, any>, values: Record<string, unknown>) => room.call('clerk', 'PATCH', `/data/erp_conversion_line/${line.id}`, values);
    for (const [shelf, message] of [['S1', /not in the warehouse/], ['A', /other shelves stand in A/], ['B1', /B1 is inactive/]] as const) expect(await put(into, { shelf: room.shelfOf(shelf) }), shelf).toMatchObject(said(message));
    // What goes out may be taken from it. The line then does not turn into one for what comes in.
    expect(await put(out, { shelf: room.shelfOf('B1') })).toMatchObject({ ok: true });
    expect(await put(out, { side: 'in' })).toMatchObject(said(/B1 is inactive/));
    // And Post looks again.
    expect(await put(out, { shelf: room.shelfOf('A1') })).toMatchObject({ ok: true });
    expect(await put(into, { shelf: room.shelfOf('A2') })).toMatchObject({ ok: true });
    await room.editShelf('A2', { active: false });
    expect(await room.postConversion({ id })).toMatchObject(said(/A2 is inactive/));
  });

  it('proposes the usual shelf on a new line for what comes in, and on no other', async () => {
    await room.usually('NEW', 'B1');
    await room.usually('DESK', 'A1');
    const draft = await drafted([['1 DESK']], [['1 NEW'], ['2 NEW', 'A2']]);
    expect(await placesOf(draft)).toEqual([['out', 1, '–', false], ['in', 1, 'B1', true], ['in', 2, 'A2', true]]);
    // Somebody empties it, and it stays empty.
    const [, line] = await room.conversionLines(draft);
    await room.call('clerk', 'PATCH', `/data/erp_conversion_line/${line.id}`, { shelf: null });
    await room.call('clerk', 'PATCH', `/data/erp_conversion_line/${line.id}`, { quantity: 3 });
    expect((await placesOf(draft))[1]).toEqual(['in', 3, '–', false]);
    // A copy has none, as it has no batches.
    const copy = room.well(await room.pressed('erp_copy_conversion', draft.id, 'clerk'));
    expect(await placesOf(copy)).toEqual([['out', 1, '–', false], ['in', 3, '–', false], ['in', 2, '–', false]]);
  });

  it('Fill In splits what goes out: first what is not on a shelf, then in walking order', async () => {
    await room.put('DESK', { B1: 4, A1: 2, '–': 1 });
    const draft = await drafted([['5 DESK'], ['1 DESK', 'B1']], [['6 NEW']]);
    expect(await room.fillIn(draft.id, 'conversion')).toMatchObject({ ok: true });
    expect((await room.shelfLines(draft.id, 'conversion')).map(([item, quantity, , shelf]) => [item, quantity, shelf])).toEqual([['DESK', 1, '–'], ['DESK', 1, 'B1'], ['NEW', 6, '–'], ['DESK', 2, 'A1'], ['DESK', 2, 'B1']]);
    expect(await room.postConversion(draft)).toMatchObject({ ok: true });
    expect(await room.on('DESK')).toEqual({ B1: 1 });
  });

  it('Fill In takes the batch that expires first, and the shelves of each', async () => {
    await room.batch('GLUE', 'G1', day(50));
    await room.batch('GLUE', 'G2', day(20));
    await room.put('GLUE', { A2: 3 }, { batch: 'G1' });
    await room.put('GLUE', { B1: 2, '–': 1 }, { batch: 'G2' });
    const draft = await drafted([['5 GLUE']], [['5 GLUEB', 'A1']]);
    expect(await room.fillIn(draft.id, 'conversion')).toMatchObject({ ok: true });
    const lines = (await room.shelfLines(draft.id, 'conversion')).filter(([item]) => item === 'GLUE');
    expect(lines.map(([, quantity, batch, shelf]) => [quantity, batch, shelf])).toEqual([[1, 'G2', '–'], [2, 'G2', 'B1'], [2, 'G1', 'A2']]);
    expect(await room.postConversion(draft)).toMatchObject({ ok: true });
    expect(await room.on('GLUEB')).toEqual({ A1: 5 });
  });

  it('Convert takes what may be used on the shelf of its row', async () => {
    await room.put('DESK', { A1: 5, B1: 4 });
    await room.holdOn('DESK', 'A1', 2);
    const { id } = room.well(await room.press('erp_stock_balance', 'erp_convert_stock', (await room.rowOn('DESK', 'A1')).id, 'clerk'));
    expect(await placesOf({ id })).toEqual([['out', 3, 'A1', true]]);
  });

  it('empties the shelves of a draft that gets another warehouse', async () => {
    const { id } = await drafted([['1 DESK', 'A1']], [['1 NEW', 'B1']]);
    expect(await room.call('clerk', 'PATCH', `/data/erp_conversion/${id}`, { warehouse: room.idOf('SHOP') })).toMatchObject({ ok: true });
    expect(await placesOf({ id })).toEqual([['out', 1, '–', false], ['in', 1, '–', false]]);
  });

  it('comes back from the recycle bin with the place its shelf has by now, and not for goods that come onto an inactive one', async () => {
    const owner = await ownerOf(room);
    const { id } = await drafted([['1 DESK', 'A1']], [['1 NEW', 'B1']]);
    const [out, into] = await room.conversionLines({ id });
    for (const line of [out, into]) await owner.remove('erp_conversion_line', line.id);
    await owner.change('erp_shelf', room.shelfOf('A1')!, { walk_number: 7, active: false });
    await owner.change('erp_shelf', room.shelfOf('B1')!, { active: false });
    expect(await owner.restore('erp_conversion_line', out.id)).toMatchObject({ ok: true });
    expect((await owner.one('erp_conversion_line', out.id)).shelf_place).toBe((await owner.one('erp_shelf', room.shelfOf('A1')!)).place);
    expect(await owner.restore('erp_conversion_line', into.id)).toMatchObject(said(/B1 is inactive/));
  });
});
