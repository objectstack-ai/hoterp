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

  it('EX-07-275: a stock clerk may not correct an issue, and sees neither button nor proposal; a stock manager may', async () => {
    const { id } = await shop.released('DESK', 10);
    const issue = await shop.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 0.5 }]);
    expect(await shop.correct(ISSUE, { id: issue }, undefined, 'clerk')).toMatchObject({ ok: false, status: 403 });
    expect((await shop.call('clerk', 'GET', `/data/erp_correction?document_object=${ISSUE}&document=${issue}&top=1`)).ok).toBe(false);
    expect(await shop.issue(issue)).toMatchObject({ status: 'posted' });
    await shop.corrected(ISSUE, { id: issue });
  });
});
