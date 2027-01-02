import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { runConversions } from '../conversions/conversion-room';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';

/** Rules 361, 366 and 370 of docs/stages/07/design.md, with two people at once. */
describe('Conversions with two people at once', () => {
  let room: Awaited<ReturnType<typeof runConversions>>;
  let two: User[];
  beforeAll(async () => {
    room = await runConversions();
    two = await room.app.users(2, 'erp_stock_manager');
  });
  afterAll(() => room?.close());
  afterEach(async () => {
    for (const { id, batch_number } of await room.rows('erp_batch')) room.know(batch_number, id);
    await room.addsUp();
  });
  let made = 0;
  const newItem = async (what: string, others: Record<string, unknown> = {}) => {
    const code = `${what}-${++made}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0, ...others })).id);
    return code;
  };

  it('EX-07-138: the last ten go once', async () => {
    for (let round = 0; round < 5; round++) {
      const [desk, fresh] = [await newItem('DESK'), await newItem('NEW')];
      await room.receive('MAIN', [{ item: desk, quantity: 10 }]);
      const drafts = [await room.drafted([`10 ${desk}`], [`10 ${fresh}`]), await room.drafted([`10 ${desk}`], [`10 ${fresh}`])];
      expect(outcomes(await allAtOnce(two, (by, i) => room.postConversion(drafts[i], by)))).toEqual({ ok: 1, NOT_ENOUGH_STOCK: 1 });
      expect(await room.onHand()).toMatchObject({ [`${fresh} MAIN`]: 10 });
    }
  });

  it('EX-07-138: both into one new batch', async () => {
    for (let round = 0; round < 5; round++) {
      const [glue, bottle] = [await newItem('GLUE', { batch_tracked: true }), await newItem('GLUEB', { batch_tracked: true })];
      const [drum, new_batch] = [`G1-${glue}`, `B9-${bottle}`];
      await room.batch(glue, drum, day(100));
      await room.receive('MAIN', [{ item: glue, batch: drum, quantity: 10 }]);
      const drafts: { id: string }[] = [];
      for (let i = 0; i < 2; i++) drafts.push(await room.drafted([[`5 ${glue}`, { batch: drum }]], [[`10 ${bottle}`, { new_batch }]]));
      expect(outcomes(await allAtOnce(two, (by, i) => room.postConversion(drafts[i], by)))).toEqual({ ok: 2 });
      const batches = await room.rows('erp_batch', { item: room.idOf(bottle) });
      expect(batches.map(({ batch_number, expires_on }) => [batch_number, String(expires_on instanceof Date ? expires_on.toISOString() : expires_on).slice(0, 10)])).toEqual([[new_batch, day(100)]]);
      room.know(new_batch, batches[0].id);
      expect(await room.onHand()).toMatchObject({ [`${bottle} ${new_batch} MAIN`]: 20 });
    }
  });

  it('both into one new batch, of goods that expire on different days: it never expires later than what is in it', async () => {
    for (let round = 0; round < 8; round++) {
      const [glue, bottle] = [await newItem('GLUE', { batch_tracked: true }), await newItem('GLUEB', { batch_tracked: true })];
      const new_batch = `B9-${bottle}`;
      const drafts: { id: string }[] = [];
      for (const expires of [100, 50]) {
        const drum = `G${expires}-${glue}`;
        await room.batch(glue, drum, day(expires));
        await room.receive('MAIN', [{ item: glue, batch: drum, quantity: 5 }]);
        drafts.push(await room.drafted([[`5 ${glue}`, { batch: drum }]], [[`10 ${bottle}`, { new_batch }]]));
      }
      const [late, soon] = await allAtOnce(two, (by, i) => room.postConversion(drafts[i], by));
      const [{ expires_on }] = await room.rows('erp_batch', { item: room.idOf(bottle) });
      const on = String(expires_on instanceof Date ? expires_on.toISOString() : expires_on).slice(0, 10);
      // The one that is first dates the batch. What lives longer may go into it then, and what expires sooner may not.
      expect([late.ok, soon.ok || soon.code, on]).toEqual(soon.ok ? [true, true, day(50)] : [true, 'EXPIRES_AFTER_WHAT_GOES_IN', day(100)]);
    }
  });

  it('one conversion is posted once and reversed once', async () => {
    const [desk, fresh] = [await newItem('DESK'), await newItem('NEW')];
    await room.receive('MAIN', [{ item: desk, quantity: 10 }]);
    const draft = await room.drafted([`10 ${desk}`], [`10 ${fresh}`]);
    expect(outcomes(await allAtOnce(two, (by) => room.postConversion(draft, by)))).toEqual({ ok: 1, ALREADY_POSTED: 1 });
    expect(outcomes(await allAtOnce(two, (by) => room.reverse(draft, undefined, by)))).toEqual({ ok: 1, ALREADY_REVERSED: 1 });
    expect(await room.onHand()).toMatchObject({ [`${desk} MAIN`]: 10 });
  });
});
