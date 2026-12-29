import { expect } from 'vitest';
import { LoadStock } from '../../src/actions/load-stock.action';
import { PostCount } from '../../src/actions/post-count.action';
import { WorkOutDifferences } from '../../src/actions/work-out-differences.action';
import { refusedWith, type Acts, type Stage } from '../movements/storyteller';
import { countroom } from './countroom';

const countOf = ({ documents }: Stage, count: string) => documents.get(count)!.id;

/** The steps of a random story that are about a count. Not in countroom.ts, which the browser tests use without vitest. */
export const countingActs: Acts = {
  async 'start count'({ count, warehouse, group, countedAfter, countedAt, by }, { room, documents, moments }) {
    const counted_at = countedAfter === undefined ? countedAt : new Date(moments[countedAfter]).toISOString();
    const { id } = await countroom(room).startCount(warehouse, { ...(group ? { item_group: room.idOf(group) } : {}), counted_at }, by);
    documents.set(count, { id, whole: true });
    return { ok: true };
  },
  async 'load stock'({ count, by }, stage) {
    const answer = await countroom(stage.room).load(countOf(stage, count), by);
    // The app says so when there is nothing to load. The model just adds nothing.
    return answer.code === 'NOTHING_TO_LOAD' ? { ok: true } : refusedWith(answer, Object.keys(LoadStock.refusals!));
  },
  async enter({ count, item, batch, quantity, by }, stage) {
    const { linesOf, addLine, editLine } = countroom(stage.room);
    const { idOf, batchOf } = stage.room;
    const id = countOf(stage, count);
    const place = { item: idOf(item), batch: batch === null ? null : batchOf(batch, item) };
    const find = async () => (await linesOf(id)).find((line) => line.item === place.item && line.batch === place.batch);
    const line = await find();
    const counted_quantity = quantity === null ? null : Number(quantity);
    const answer = line ? await editLine(line.id, { counted_quantity }, by) : await addLine(id, { ...place, counted_quantity }, by);
    // The app has no field for more than 5 decimals. And in a story where batches are blocked in between, a count can be posted earlier than the story knows.
    if (!answer.ok && answer.code !== 'RECORD_LOCKED') expect(quantity, answer.message).toMatch(/\.\d{6,}$/);
    return { ok: answer.ok };
  },
  async 'work out'({ count, by }, stage) {
    return refusedWith(await countroom(stage.room).workOut(countOf(stage, count), by), [...Object.keys(WorkOutDifferences.refusals!), 'PERMISSION_DENIED']);
  },
  async 'post count'({ count, by }, stage) {
    // Sometimes a clerk tries, whom the platform refuses.
    return refusedWith(await countroom(stage.room).postCount(countOf(stage, count), by), [...Object.keys(PostCount.refusals!), 'PERMISSION_DENIED']);
  },
};
