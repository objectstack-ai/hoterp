import { beforeAll, describe, expect, it } from 'vitest';
import { outcomes } from '../kit/concurrency';
import { jitter, later, said, severalInTheShop } from '../outside/at-once';

/** Ordering outside work with several people at once: rules 273 and 278, and *Order of writes* of docs/stages/05/design.md. More of it is in outside-ordering-confirming.test.ts. */
describe('ordering outside work on PostgreSQL', () => {
  const { here, rounds } = severalInTheShop();
  let room: (typeof here)['room'];
  let makers: (typeof here)['makers'];
  let buyers: (typeof here)['buyers'];
  beforeAll(() => void ({ room, makers, buyers } = here));

  it('of five people who order the same operations at the same moment one gets the drafts', () =>
    rounds(async () => {
      const works = [(await room.usualOrder()).id, (await room.usualOrder(8, 0)).id];
      const answers = await Promise.all(buyers.map((by, i) => jitter(40).then(() => room.tryOrder(i % 2 ? [...works].reverse() : works, 20, by))));
      expect(outcomes(answers), said(answers)).toEqual({ ok: 1, NO_OUTSIDE_WORK_TO_ORDER: 4 });
      for (const [i, work] of works.entries())
        expect((await room.rows('erp_purchase_order_line', { work_order_operation: (await room.operation(work, 20)).id })).map(({ quantity }) => Number(quantity))).toEqual([[20], [8]][i]);
      return 'one draft for both work orders';
    }).then(() => undefined), 600_000);

  it('Order Outside Work beside reports of an order that is made for the other one, which hold both work orders (rule 126)', () =>
    rounds(async (round) => {
      // The other one takes FRAME, and coats them again.
      const wants = async () => {
        const other = await room.draftWorkOrder({ product: 'FRAME', quantity: 20, bill: null });
        const steps = { work_order: other.id, operation_number: 20, name: 'Coat', service: room.idOf('COATING'), supplier: room.idOf('Bright Coating') };
        await room.create('production', 'erp_work_order_operation', steps);
        const { id: material } = await room.create('production', 'erp_work_order_material', { work_order: other.id, item: room.idOf('FRAME'), base_quantity: 1, how_taken: 'by_hand' });
        return { ...other, material: material as string };
      };
      // Its id is the lower one in half of the rounds, or about that: ids are not given in order.
      const early = round % 2 ? await wants() : undefined;
      const mine = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
      const other = early ?? (await wants());
      await room.good(room.call('production', 'PATCH', `/data/erp_work_order/${mine.id}`, { work_order_material: other.material }));
      for (const { id } of [mine, other]) await room.good(room.release(id));
      const coats = [(await room.operation(mine.id, 20)).id, (await room.operation(other.id, 20)).id];
      const answers = await Promise.all([
        jitter(40).then(() => room.pressTicked('erp_work_order_operation', 'erp_order_outside_work', coats, buyers[0])),
        jitter(40).then(() => room.pressTicked('erp_work_order_operation', 'erp_order_outside_work', [...coats].reverse(), buyers[1])),
        ...makers.slice(0, 3).map((maker) => jitter(40).then(() => room.report(mine.id, 10, 2, {}, maker))),
      ]);
      // One of the two who order gets all of it, and the other finds nothing left.
      expect(outcomes(answers), said(answers)).toEqual({ ok: 4, NO_OUTSIDE_WORK_TO_ORDER: 1 });
      for (const coat of coats) expect((await room.rows('erp_purchase_order_line', { work_order_operation: coat })).map(({ quantity }) => Number(quantity))).toEqual([20]);
      expect(Number((await room.operation(mine.id, 10)).good_quantity)).toBe(6);
      return 'one draft for both, and three reports';
    }).then(() => undefined), 600_000);

  it('another supplier for the operation, while somebody adds a line for it and confirms', () =>
    rounds(async () => {
      const { id } = await room.usualOrder();
      await room.good(room.reopen(id));
      const order = await room.purchase('Bright Coating', []);
      const confirm = async () => {
        const added = await room.addLine(order.id, { for: [id], quantity: 20 });
        return added.ok ? room.confirmOrder(order.id, buyers[0]) : added;
      };
      const [confirmed, changed] = await Promise.all([confirm(), later(Math.random() * 150).then(() => room.change(id, 20, { supplier: room.idOf('Oak Works') }))]);
      // Never both: a confirmed line is for the supplier of its operation.
      expect([confirmed.ok, changed.ok].filter(Boolean), said([confirmed, changed])).toHaveLength(1);
      if (!confirmed.ok) expect(confirmed.code).toBe('LINE_NOT_FOR_OPERATION');
      return confirmed.ok ? 'confirmed, and the change refused' : 'changed, and Confirm refused';
    }).then(() => undefined), 600_000);
});
