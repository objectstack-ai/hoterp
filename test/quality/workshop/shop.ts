import { openFloor } from '../../making/reports/floor';
import { inspectionRoom } from '../inspection-room';

type Row = Record<string, any>;

/**
 * What a test of part 6Q-2 needs: the shop floor of stage 4 with the plans and the people of docs/stages/06-quality/examples.md, *In the workshop*. Somebody who presses a button
 * does it with `press`. What the card of the report and that of Finish will do is written beneath the app, by `waits` and `held`, with the numbers that `numbersOf` works out.
 */
export const openShop = async (...app: Parameters<typeof openFloor>) => {
  const floor = await openFloor(...app);
  const { stack, rows, idOf, leaves, operation, order, call } = floor;
  // `press` of the shop floor names the caller first too, so it stays.
  const { press: _, ...inspecting } = await inspectionRoom(floor, async (role) => (await rows('sys_user', { email: `${role.toLowerCase()}@example.com` }))[0].id);
  const engine = stack.kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  const insert = async (object: string, values: Row) => (await engine.insert(object, values, system)) as Row;
  /** Pieces of an operation, as an inspection or a hold says them. */
  const pieces = async (work_order: string, number: number) => {
    const { product, base_unit } = await order(work_order);
    return { item: product, unit: base_unit, work_order, operation: (await operation(work_order, number)).id };
  };
  const adds = (work_order: string, number: number, change: Record<string, number>) =>
    leaves(work_order, async ({ operations }) => {
      const mine = operations.find((step) => step.operation_number === number)!;
      for (const [field, count] of Object.entries(change)) mine[field] = Number(mine[field] ?? 0) + count;
    });
  return {
    ...floor,
    ...inspecting,
    /** "Assemble is inspected" on a draft order: this operation has this plan. */
    inspects: (work_order: string, number: number, plan: string | null = 'LOOK', by: Parameters<typeof call>[0] = 'production') =>
      operation(work_order, number).then(({ id }) => call(by, 'PATCH', `/data/erp_work_order_operation/${id}`, { plan: plan && idOf(plan) })),
    /** So many good pieces of this operation wait for one inspection. */
    async waits(work_order: string, number: number, quantity: number) {
      const inspection = await insert('erp_inspection', { kind: 'made', status: 'open', plan: idOf('LOOK'), quantity, ...(await pieces(work_order, number)) });
      await adds(work_order, number, { to_inspect_quantity: quantity });
      return inspection;
    },
    /** So many good pieces of this operation are held. */
    async held(work_order: string, number: number, quantity: number) {
      const hold = await insert('erp_hold', {
        kind: 'pieces', status: 'open', reason: 'work', quantity, left_quantity: quantity, responsible: inspecting.people.Ana, ...(await pieces(work_order, number)),
      });
      await adds(work_order, number, { held_quantity: quantity });
      return hold;
    },
  };
};
export type Shop = Awaited<ReturnType<typeof openShop>>;
