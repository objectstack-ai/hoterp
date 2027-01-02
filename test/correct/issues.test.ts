import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BILL_OF_DESK } from '../making/work-orders/jobs';
import { day, openIssues, type Issues } from '../making/issues/issues';
import { correcting } from './acts';

const ISSUE = 'erp_material_issue';
const dated = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

/** Rules 408 to 410 of docs/stages/07/design.md, for issues and returns of a work order. */
describe('Correct, on issues of materials', () => {
  let shop: Issues & ReturnType<typeof correcting>;
  beforeAll(async () => {
    const room = await openIssues();
    shop = { ...room, ...correcting(room) };
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    await shop.activeBill(BILL_OF_DESK);
    await shop.holds({ TOP: 12, LEG: 50, SCREW: 200, GLUE: 2 });
  });
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
  });
  const GLUE = 4;

  it('too much was written down: the material is back, and the draft takes what was used', async () => {
    const { id } = await shop.released('DESK', 10);
    const issue = await shop.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 1.5 }]);
    expect(await shop.proposed(ISSUE, { id: issue })).toEqual({ date: day(0), counted: null, left: null });
    const { reversal, draft, lines, said } = await shop.corrected(ISSUE, { id: issue });
    expect([dated(reversal.issue_date), dated(draft.issue_date), draft.work_order, draft.kind]).toEqual([day(0), day(0), id, 'issue']);
    expect(await shop.linesOf(draft.id)).toEqual([[GLUE, 'GLUE', 'L1', 1.5]]);
    expect(said.redirectUrl).toContain(draft.id);
    expect(await shop.numbersAt(id, GLUE, 'issued')).toEqual([0]);
    expect(await shop.call('clerk', 'PATCH', `/data/${ISSUE}_line/${lines[0].id}`, { quantity: 0.5 })).toMatchObject({ ok: true });
    expect((await shop.post(draft.id)).code).toBeUndefined();
    expect(await shop.numbersAt(id, GLUE, 'issued')).toEqual([0.5]);
    expect((await shop.onHand())['GLUE L1 MAIN']).toBe(1.5);
  });

  it('a return is corrected too, and its draft can be thrown away', async () => {
    const { id } = await shop.released('DESK', 10);
    await shop.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 1.5 }]);
    const back = await shop.returned(id, [{ item: 'GLUE', batch: 'L1', quantity: 1 }]);
    const { draft } = await shop.corrected(ISSUE, { id: back });
    expect(draft.kind).toBe('return');
    expect(await shop.numbersAt(id, GLUE, 'issued')).toEqual([1.5]);
    expect(await shop.call('manager', 'DELETE', `/data/${ISSUE}/${draft.id}`)).toMatchObject({ ok: true });
    expect(await shop.issue(back)).toMatchObject({ status: 'reversed', corrected_by: null });
  });

  it('is refused at Post while a unit holds something else than before', async () => {
    const { id } = await shop.released('DESK', 10);
    const issue = await shop.issued(id, [{ item: 'SCREW', quantity: 0.5, unit: 'XBX' }]);
    const { draft } = await shop.corrected(ISSUE, { id: issue });
    await shop.unitHolds('SCREW', 'XBX', 100);
    try {
      const refused = await shop.post(draft.id);
      expect(refused.code).toBeDefined();
      expect(refused.message).toMatch(/200.*100/);
    } finally {
      await shop.unitHolds('SCREW', 'XBX', 200);
    }
    expect((await shop.post(draft.id)).code).toBeUndefined();
  });

  it('the draft of an order that was cancelled since can be thrown away, and the issue keeps everything but the link', async () => {
    const { id } = await shop.released('DESK', 10);
    const issue = await shop.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 1.5 }]);
    const { draft } = await shop.corrected(ISSUE, { id: issue });
    const { corrected_by, updated_at: _, updated_by: __, ...before } = await shop.issue(issue);
    expect(corrected_by).toBe(draft.id);
    expect(await shop.tryCancel(id)).toMatchObject({ ok: true });
    expect(await shop.call('manager', 'DELETE', `/data/${ISSUE}/${draft.id}`)).toMatchObject({ ok: true });
    const { corrected_by: after, updated_at: _a, updated_by: _b, ...now } = await shop.issue(issue);
    expect([after ?? null, now]).toEqual([null, before]);
  });

  describe('the material stays with its work order', () => {
    const reserved = async (id: string) => (await shop.numbersAt(id, GLUE, 'reserved'))[0];
    const glue = (quantity: number) => [{ item: 'GLUE', batch: 'L1', quantity }];

    it('as it was before the issue', async () => {
      const { id } = await shop.released('DESK', 10);
      const before = await reserved(id);
      expect(before).toBeGreaterThan(0.3);
      const issue = await shop.issued(id, glue(0.3));
      expect(await reserved(id)).toBe(Math.round((before - 0.3) * 1e5) / 1e5);
      const { draft } = await shop.corrected(ISSUE, { id: issue });
      expect(await reserved(id)).toBe(before);
      expect((await shop.post(draft.id)).code).toBeUndefined();
      expect(await reserved(id)).toBe(Math.round((before - 0.3) * 1e5) / 1e5);
    });

    it('no more than the draft asks for, also where the order reserves by hand', async () => {
      const { id } = await shop.released('DESK', 10);
      expect(await shop.press('erp_work_order', 'erp_free_materials', id, 'production')).toMatchObject({ ok: true });
      const issue = await shop.issued(id, glue(0.3));
      expect(await reserved(id)).toBe(0);
      await shop.corrected(ISSUE, { id: issue });
      expect(await reserved(id)).toBe(0.3);
    });

    it('nothing for a batch that has expired since, though another one is free', async () => {
      const { id } = await shop.released('DESK', 10);
      if (!(await shop.rows('erp_batch', { batch_number: 'L2' })).length) shop.know('L2', (await shop.create('masterData', 'erp_batch', { item: shop.idOf('GLUE'), batch_number: 'L2' })).id);
      await shop.receive('MAIN', [{ item: 'GLUE', batch: 'L2', quantity: 5 }]);
      expect(await shop.press('erp_work_order', 'erp_free_materials', id, 'production')).toMatchObject({ ok: true });
      const issue = await shop.issued(id, glue(0.3));
      const [batch] = await shop.rows('erp_batch', { batch_number: 'L1' });
      const expires = (expires_on: unknown) => shop.stack.kernel.getService<any>('objectql').update('erp_batch', { id: batch.id, expires_on }, { context: { isSystem: true } });
      await expires(day(-1));
      try {
        await shop.corrected(ISSUE, { id: issue });
        expect(await reserved(id)).toBe(0);
      } finally {
        await expires(batch.expires_on);
      }
    });

    it('on the line that the first document was posted for, where two lines have the same item', async () => {
      const { id } = await shop.draft('DESK', 10);
      expect(await shop.addMaterial(id, { item: 'GLUE', base_quantity: 0.05 })).toMatchObject({ id: expect.anything() });
      await shop.release(id);
      expect(await shop.press('erp_work_order', 'erp_free_materials', id, 'production')).toMatchObject({ ok: true });
      const held = async () => (await shop.rows('erp_work_order_material', { work_order: id, item: shop.idOf('GLUE') })).sort((a, b) => a.line_number - b.line_number).map((line) => Number(line.reserved_quantity ?? 0));
      await shop.issued(id, glue(0.5));
      const second = await shop.issued(id, glue(0.5));
      await shop.returned(id, glue(0.5));
      expect(await held()).toEqual([0, 0]);
      const { draft } = await shop.corrected(ISSUE, { id: second });
      expect(await held()).toEqual([0, 0.5]);
      expect((await shop.linesOf(draft.id)).map(([line]) => line)).toEqual([5]);
      expect((await shop.post(draft.id)).code).toBeUndefined();
      expect(await held()).toEqual([0, 0]);
    });

    it('and nothing from another warehouse than that of the material, or for a return', async () => {
      const { id } = await shop.released('DESK', 10);
      await shop.receive('SHOP', [{ item: 'GLUE', batch: 'L1', quantity: 1 }]);
      expect(await shop.press('erp_work_order', 'erp_free_materials', id, 'production')).toMatchObject({ ok: true });
      const issue = await shop.issued(id, glue(0.3), { warehouse: 'SHOP' });
      await shop.corrected(ISSUE, { id: issue });
      expect(await reserved(id)).toBe(0);
      await shop.issued(id, glue(0.3));
      const back = await shop.returned(id, glue(0.1));
      const before = await reserved(id);
      await shop.corrected(ISSUE, { id: back });
      expect(await reserved(id)).toBe(before);
    });
  });

  describe('EX-07-288: what was reserved for the order is reserved again', () => {
    beforeEach(() => shop.empty());
    /** The materials of LEG of an order that reserves by hand, and has: what is reserved for each. */
    const legs = async (holds: number, ...quantities: number[]) => {
      await shop.activeBill({ ...BILL_OF_DESK, lines: quantities.map((quantity) => ({ item: 'LEG', quantity, how_taken: 'by_hand' })) });
      await shop.holds({ LEG: holds });
      const { id } = await shop.released('DESK', 1, { reserve_stock: 'by_hand' });
      expect(await shop.press('erp_work_order', 'erp_reserve_materials', id, 'production')).toMatchObject({ ok: true });
      const reserved = async () => (await shop.materials(id)).map(({ reserved_quantity }) => Number(reserved_quantity ?? 0));
      expect(await reserved()).toEqual(quantities);
      return { id, reserved, onHand: async () => (await shop.onHand())['LEG MAIN'] };
    };

    it('and stays so when the draft is deleted', async () => {
      const { id, reserved, onHand } = await legs(5, 4);
      const issue = await shop.issued(id, [{ item: 'LEG', quantity: 3 }]);
      expect([await onHand(), ...(await reserved())]).toEqual([2, 1]);
      const { draft } = await shop.corrected(ISSUE, { id: issue });
      expect([await onHand(), ...(await reserved())]).toEqual([5, 4]);
      expect(await shop.call('manager', 'DELETE', `/data/${ISSUE}/${draft.id}`)).toMatchObject({ ok: true });
      expect([await onHand(), ...(await reserved())]).toEqual([5, 4]);
    });

    it('for the second of two lines, when the issue took that one', async () => {
      const { id, reserved } = await legs(6, 4, 2);
      await shop.issued(id, [{ item: 'LEG', quantity: 4 }]);
      const second = await shop.issued(id, [{ item: 'LEG', quantity: 2 }]);
      expect(await reserved()).toEqual([0, 0]);
      const { lines } = await shop.corrected(ISSUE, { id: second });
      expect(lines.map(({ material }) => material)).toEqual([(await shop.materials(id))[1].id]);
      expect(await reserved()).toEqual([0, 2]);
    });
  });

  it('EX-07-275: a stock clerk may not correct an issue, and sees neither button nor proposal; a stock manager may', async () => {
    const { id } = await shop.released('DESK', 10);
    const issue = await shop.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 0.5 }]);
    expect(await shop.correct(ISSUE, { id: issue }, undefined, 'clerk')).toMatchObject({ ok: false, status: 403 });
    expect((await shop.call('clerk', 'GET', `/data/erp_correction?document_object=${ISSUE}&document=${issue}&top=1`)).ok).toBe(false);
    expect(await shop.issue(issue)).toMatchObject({ status: 'posted' });
    await shop.corrected(ISSUE, { id: issue });
  });
});
