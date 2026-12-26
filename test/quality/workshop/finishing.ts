import type { MakingStep } from '../../oracle/making-story';
import { createModel, type Model } from '../../oracle/model';
import type { QualityStep } from '../../oracle/quality-story';
import { play, settle, type World } from '../../oracle/story';
import { random } from '../blocking';

type SavesOrder = Extract<MakingStep, { do: 'save work order' }>;
export type Finishing = Extract<QualityStep, { do: 'finish inspection' | 'split inspection' | 'decide' | 'take back' }>;
/** What a story does between its steps, by the number of the step it comes before, and the steps that cannot be done because of it. */
export interface Inspected { before: Map<number, (SavesOrder | Finishing)[]>; left: Set<number> }

const openPieces = (model: Model) => model.quality.inspections().map((id) => model.quality.inspection(id)).filter(({ kind, status }) => kind === 'made' && status === 'open');

/** Pieces are in no warehouse. */
const heldPieces = (model: Model) => model.quality.holds().map((id) => ({ ...model.quality.hold(id), id })).filter(({ warehouse }) => warehouse === null);
const DECISIONS = ['Good after All', 'Use as Is', 'Inspect Again', 'Scrap', 'Scrap'] as const;

/** The order as it was just saved, with LOOK as the plan of its first operation, where a later one can get what passes there. */
const withPlan = ({ order, by }: SavesOrder, { making }: Model): SavesOrder[] => {
  const { status, bill, materials, operations } = making.order(order.id);
  const [first, ...others] = operations.filter(({ reported }) => reported);
  if (status !== 'draft' || !others.length || first.plan) return [];
  return [{
    do: 'save work order', by,
    order: {
      ...order, bill,
      materials: materials.map(({ line, item, quantity, waste, how, operation, warehouse }) => ({ line, item, quantity, waste, how, operation: operation ?? undefined, warehouse })),
      operations: operations.map((step) => {
        const { number, name, workCenter, setup, minutes, reported } = step;
        return { number, name, workCenter: workCenter ?? undefined, setup, minutes, reported, plan: step === first ? 'LOOK' : step.plan };
      }),
    },
  }];
};

/**
 * The stories give no operation a plan. Here every order gets one for its first operation, and pieces that wait are finished at random between the steps, some rejected and some split
 * before, so that the operations after them have something to do. The steps were thought up without that: where one names what is not there now, it is left out. The second calculation is
 * asked beforehand which those are. `leaveOut` names a step that waits for another card. With `decisions` the pieces that are held are decided about, and what was scrapped is taken back.
 */
export const finishingBetween = (
  { seed, steps, places, today, leaveOut, decisions }: { seed: number; decisions: boolean; steps: { do: string }[]; places: World; today: string; leaveOut: (step: any, model: Model) => boolean },
): Inspected => {
  const chance = random(seed);
  const moments: number[] = [];
  let now = Date.parse(today) + 12 * 3_600_000;
  const model = createModel({ now: () => now, workOrderReservations: true });
  settle(model, places);
  const between: Inspected = { before: new Map(), left: new Set() };
  const finishing = (): Finishing[] => {
    const waiting = openPieces(model);
    if (!waiting.length || chance() > 0.5) return [];
    const { id: inspection, quantity } = waiting[Math.floor(chance() * waiting.length)];
    const some = Math.floor(chance() * (Number(quantity) + 1));
    if (some > 0 && chance() < 0.2) return [{ do: 'split inspection', inspection, quantity: String(some), by: 'inspector' }];
    if (some > 0 && chance() < 0.4) return [{ do: 'finish inspection', inspection, rejected: String(some), reason: 'work', by: 'inspector' }];
    return [{ do: 'finish inspection', inspection, by: 'quality manager' }];
  };
  const deciding = (): Finishing[] => {
    if (!decisions) return [];
    const holds = heldPieces(model);
    const scrapped = holds.flatMap(({ id: hold, decisions: all }) => all.flatMap(({ decision, takenBack }, at) => (decision === 'Scrap' && !takenBack ? [{ hold, decision: at + 1 }] : [])));
    if (scrapped.length && chance() < 0.15) return [{ do: 'take back', ...scrapped[Math.floor(chance() * scrapped.length)], by: 'quality manager' }];
    const open = holds.filter(({ status }) => status === 'open');
    if (!open.length || chance() > 0.3) return [];
    const { id: hold, left } = open[Math.floor(chance() * open.length)];
    const decision = DECISIONS[Math.floor(chance() * DECISIONS.length)];
    // Now and then one more than is left.
    const quantity = chance() < 0.4 ? {} : { quantity: String(1 + Math.floor(chance() * (Number(left) + 0.2))) };
    return [{ do: 'decide', hold, decision, how: { ...quantity, ...(decision === 'Use as Is' ? { note: 'It will do' } : {}) }, by: 'quality manager' }];
  };
  let saved: SavesOrder | undefined;
  steps.forEach((step, i) => {
    const first = [...(saved ? withPlan(saved, model) : []), ...finishing(), ...deciding()];
    for (const one of first) {
      play(model, one as never, moments, places);
      now += 1000;
    }
    if (first.length) between.before.set(i, first);
    saved = undefined;
    now = step.do === 'next day' ? Date.parse((step as unknown as { day: string }).day) : now;
    moments.push(now);
    try {
      // Accept does one after the other, so it would have done some before it came to one that is not there.
      const { inspections = [] } = step as { inspections?: string[] };
      if (leaveOut(step, model) || !inspections.every((id) => model.quality.inspections().includes(id))) between.left.add(i);
      else if (play(model, step as never, moments, places).ok && step.do === 'save work order') saved = step as SavesOrder;
    } catch {
      between.left.add(i);
    }
    now += 1000;
  });
  return between;
};
