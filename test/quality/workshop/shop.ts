import { openFloor } from '../../making/reports/floor';
import { inspecting } from '../acts';
import { holding } from '../held-room';
import { inspectionRoom, type InspectionRoom } from '../inspection-room';

/**
 * What a test of part 6Q-2 needs: the shop floor of stage 4 with the plans and the people of docs/stages/06-quality/examples.md, *In the workshop*. Somebody who presses a button
 * does it with `press`, and the buttons of inspections are under `inspections`, because an operation is started and a work order finished too.
 */
export const openShop = async (...app: Parameters<typeof openFloor>) => {
  const floor = await openFloor(...app);
  const { rows, idOf, operation, call, good } = floor;
  const room = { ...floor, ...(await inspectionRoom(floor, async (role) => (await rows('sys_user', { email: `${role.toLowerCase()}@example.com` }))[0].id)) };
  // `draft` is that of a work order here, and no act of an inspection drafts anything.
  const inspections = inspecting(room as unknown as InspectionRoom);
  return {
    ...room,
    inspections,
    /** The buttons of a hold, and what was decided on it. */
    held: holding(room as unknown as InspectionRoom),
    /** "Assemble is inspected" on a draft order: this operation has this plan. */
    inspects: (work_order: string, number: number, plan: string | null = 'LOOK', by: Parameters<typeof call>[0] = 'production') =>
      operation(work_order, number).then(({ id }) => call(by, 'PATCH', `/data/erp_work_order_operation/${id}`, { plan: plan && idOf(plan) })),
    /** "DESK is inspected": its plan for what is made. */
    inspectsMade: (item: string, plan: string | null = 'LOOK') =>
      good(call('qualityManager', 'PATCH', `/data/erp_item/${idOf(item)}`, { inspect_when_made: plan && idOf(plan) })),
    /** The inspections that the reports of an operation made, in the order they were made. */
    lookedAt: async (work_order: string, number: number) => inspections.inspections({ operation: (await operation(work_order, number)).id }),
    /** Good, waiting and held of an operation. */
    pieces: async (work_order: string, number: number) => {
      const step = await operation(work_order, number);
      return ['good_quantity', 'to_inspect_quantity', 'held_quantity'].map((field) => Number(step[field] ?? 0));
    },
  };
};
export type Shop = Awaited<ReturnType<typeof openShop>>;
