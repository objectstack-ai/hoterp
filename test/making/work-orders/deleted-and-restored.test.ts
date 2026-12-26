import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BILL_OF_DESK, openJobs, type Jobs } from './jobs';

/** A draft that is deleted goes to the recycle bin with its lines, and the owner of the installation gets it back as it was (#459). */
describe('A draft work order is deleted and restored', () => {
  let shop: Jobs;
  let owner: string;
  beforeAll(async () => {
    shop = await openJobs();
    owner = await shop.stack.signIn();
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    await shop.activeBill(BILL_OF_DESK);
  });

  const restore = async (order: string) => {
    const [entry] = await shop.rows('sys_recycle_bin', { object_name: 'erp_work_order', record_id: order });
    const answer = await shop.stack.apiAs(owner, 'POST', `/data/erp_work_order/recycle-bin/${entry.id}/restore`, {});
    expect(answer.status, await answer.clone().text()).toBe(200);
  };
  /** Order and lines with every field but who changed them last and when. */
  const all = async (order: string) => {
    const asEntered = ({ updated_at: _at, updated_by: _by, ...fields }: Record<string, unknown>) => fields;
    return { order: asEntered(await shop.order(order)), materials: (await shop.materials(order)).map(asEntered), operations: (await shop.operations(order)).map(asEntered) };
  };

  it('has the same materials and operations as before, with their numbers', async () => {
    const { id } = await shop.draft('DESK', 10);
    const before = await all(id);
    expect(before.materials.map((line) => line.line_number)).toEqual([1, 2, 3, 4]);
    expect(await shop.remove('erp_work_order', id)).toMatchObject({ ok: true });
    expect([await shop.materials(id), await shop.operations(id)]).toEqual([[], []]);
    await restore(id);
    expect(await all(id)).toEqual(before);
  });

  it('follows rule 107 again: what was released keeps its item', async () => {
    const { id } = await shop.draft('DESK', 10);
    await shop.remove('erp_work_order', id);
    await restore(id);
    await shop.release(id);
    await shop.reopen(id);
    const leg = (await shop.material(id, 'LEG')).id;
    expect(await shop.edit('erp_work_order_material', leg, { item: shop.idOf('TOP') })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining('has been released, so its item and its warehouse stay') });
  });

  it('what was made for one of its materials stays, without the link', async () => {
    const { id } = await shop.draft('DESK', 10);
    const top = await shop.draft('TOP', 10, { bill: null, work_order_material: (await shop.material(id, 'TOP')).id });
    expect(await shop.remove('erp_work_order', id)).toMatchObject({ ok: true });
    expect(await shop.order(top.id)).toMatchObject({ work_order_material: null });
  });
});
