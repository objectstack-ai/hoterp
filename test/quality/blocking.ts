import { expect } from 'vitest';
import type { Stage } from '../movements/storyteller';
import { createModel, type Model } from '../oracle/model';
import type { QualityStep } from '../oracle/quality-story';
import { play, settle, type World } from '../oracle/story';

type Blocking = Extract<QualityStep, { do: 'block batch' | 'unblock batch' }>;
/** What a story does between its steps, by the number of the step it comes before, and the steps that cannot be done because of it. */
export interface Between { before: Map<number, Blocking>; left: Set<number> }

/** Numbers from 0 to 1 that depend on nothing but the seed. */
export const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/**
 * Block Batch and Unblock Batch at random between the steps of a story of the stages before (rule 215 of docs/stages/06-quality/design.md). A story of the quality stage
 * itself begins with inspections, and blocks a batch only now and then. The steps were thought up without a blocked batch: where one names a draft that is not made now, it is
 * left out. The second calculation is asked beforehand which those are.
 */
export const blockingBetween = (
  { seed, steps, places, today, workOrderReservations }: { seed: number; steps: { do: string }[]; places: World; today: string; workOrderReservations?: boolean },
): Between => {
  const chance = random(seed);
  const moments: number[] = [];
  let now = Date.parse(today) + 12 * 3_600_000;
  const model = createModel({ now: () => now, workOrderReservations });
  settle(model, places);
  const between: Between = { before: new Map(), left: new Set() };
  const blocked = new Set<string>();
  steps.forEach((step, i) => {
    if (chance() < 0.15) {
      const { item, number: batch } = places.batches[Math.floor(chance() * places.batches.length)];
      // Now and then a batch is blocked twice, or unblocked while it is not blocked.
      const block = blocked.has(batch) ? chance() < 0.1 : chance() < 0.95;
      const it: Blocking = block ? { do: 'block batch', item, batch, reason: 'Told so', by: 'quality manager' } : { do: 'unblock batch', item, batch, by: 'quality manager' };
      between.before.set(i, it);
      if (play(model, it as never, moments, places).ok) blocked[block ? 'add' : 'delete'](batch);
    }
    now = step.do === 'next day' ? Date.parse((step as unknown as { day: string }).day) : now;
    moments.push(now);
    try {
      play(model, step as never, moments, places);
    } catch {
      between.left.add(i);
    }
    now += 1000;
  });
  return between;
};

/** Blocks or unblocks in both, and compares what is usable of the item in every warehouse afterwards. */
export const blockOrUnblock = async (step: Blocking, room: Pick<Stage['room'], 'call' | 'idOf'>, model: Model, moments: number[], places: World) => {
  const action = step.do === 'block batch' ? 'erp_block_batch' : 'erp_unblock_batch';
  const answer = await room.call('qualityManager', 'POST', `/actions/erp_batch/${action}/${room.idOf(step.batch)}`, { params: step.do === 'block batch' ? { why: step.reason } : {} });
  if (!answer.ok) expect(['BATCH_ALREADY_BLOCKED', 'BATCH_NOT_BLOCKED'], answer.message).toContain(answer.code);
  expect(answer.ok, JSON.stringify(step)).toBe(play(model, step as never, moments, places).ok);
  const shown = await room.call('manager', 'POST', `/actions/erp_item/erp_stock_by_warehouse/${room.idOf(step.item)}`, { params: {} });
  expect(shown.ok, shown.message).toBe(true);
  for (const { warehouse, usable } of (shown.data.stock ?? []) as { warehouse: string; usable: number }[])
    expect([warehouse, Number(usable)], JSON.stringify(step)).toEqual([warehouse, Number(model.available(step.item, warehouse).usable)]);
};
