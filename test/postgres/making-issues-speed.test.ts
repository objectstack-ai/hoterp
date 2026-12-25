import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { onThisMachine } from '../kit/in-time';
import { UNITS, type Role } from '../fixtures/stock-company';
import { issueRoom } from '../making/issues/issues';
import { runWorkshop } from '../making/workshop';

const LINES = 200;

const open = async () => {
  const room = await runWorkshop();
  return { ...room, ...issueRoom(room), postMovement: room.post };
};
/** docs/stages/04/design.md, *Speed*: an issue of 200 lines is posted within 6 seconds. */
describe(`An issue of ${LINES} lines, each of another item`, () => {
  let shop: Awaited<ReturnType<typeof open>>;
  let items: string[];
  const many = async (by: Role, object: string, rows: Record<string, unknown>[]) => {
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const operations = rows.slice(i, i + 100).map((data) => ({ object, action: 'create', data }));
      const answer = await shop.call(by, 'POST', '/batch', { operations, atomic: true });
      expect(answer, answer.message).toMatchObject({ ok: true });
      ids.push(...answer.data.results.map((one: { id?: string; data?: { id: string } }) => one.id ?? one.data!.id));
    }
    return ids;
  };
  beforeAll(async () => {
    shop = await open();
    items = await many('masterData', 'erp_item', Array.from({ length: LINES }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: UNITS.piece, decimals: 0 })));
    items.forEach((id, i) => shop.know(`FAST-${i}`, id));
    const receipt = await shop.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    await many('clerk', 'erp_stock_movement_line', items.map((item) => ({ stock_movement: receipt.id, item, quantity: 50 })));
    expect(await shop.postMovement(receipt.id)).toMatchObject({ ok: true });
  }, 300_000);
  afterAll(() => shop?.close());

  it('is posted in time, and so are Issue, Return, Post and Reverse of as many', async () => {
    const { id } = await shop.draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
    await many('production', 'erp_work_order_material', items.map((item) => ({ work_order: id, item, base_quantity: 1, how_taken: 'by_hand' })));
    expect(await shop.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
    const took: Record<string, number> = {};
    const timed = async (what: string, press: () => Promise<Record<string, any>>) => {
      const start = performance.now();
      const answer = await press();
      took[what] = Math.round(performance.now() - start);
      expect(answer, answer.message).not.toHaveProperty('code');
      return answer;
    };
    const issue = await timed('Issue', () => shop.issueMaterials(id));
    await timed('Post an issue', () => shop.post(issue.id));
    // Each line of these is written again, with the material that posting has found for it.
    const byItem = await shop.draftIssue(id, { lines: [] });
    await many('clerk', 'erp_material_issue_line', items.map((item) => ({ material_issue: byItem, item, quantity: 1 })));
    await timed('Post an issue that names items only', () => shop.post(byItem));
    const back = await timed('Return', () => shop.returnMaterials(id));
    await timed('Post a return', () => shop.post(back.id));
    await timed('Reverse', () => shop.reverse(back.id));
    console.log(`${LINES} lines, in milliseconds: ${JSON.stringify(took)}`);
    for (const [what, milliseconds] of Object.entries(took)) expect(milliseconds, what).toBeLessThan(onThisMachine(6000));
    await shop.addsUp();
    await shop.workAddsUp();
  }, 300_000);
});
