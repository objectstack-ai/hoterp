import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PostMovement } from '../../src/actions/post-movement.action';
import { day } from '../fixtures/stock-company';
import { createModel } from '../oracle/model';
import { play, settle, story, world, type Step } from '../oracle/story';
import { openStockroom } from './stockroom';

/** How many stories, and from which seed: `STORIES=40 FROM_SEED=100 pnpm vitest run test/movements/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 3) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);

// Random receipts, issues and transfers, posted here and by the second calculation (test/oracle/README.md).
describe('Random movements come out as the second calculation has them', () => {
  const today = day();
  const places = world(today);
  const unitOf = (name: string) => `STORY_${name.toUpperCase()}`;
  let room: Awaited<ReturnType<typeof openStockroom>>;

  beforeAll(async () => {
    room = await openStockroom();
    const [admin, keeper] = [await room.stack.signIn(), (await room.rows('sys_user', { email: 'manager@example.com' }))[0].id];
    for (const name of new Set(places.items.flatMap(({ unit, units = {} }) => [unit, ...Object.keys(units)]))) {
      const answer = await room.stack.apiAs(admin, 'POST', '/data/sys_unit', { code: unitOf(name), label: name, dimension: 'package' });
      expect(answer.status).toBe(201);
    }
    for (const code of [...places.warehouses, places.inactiveWarehouse]) {
      const active = code !== places.inactiveWarehouse;
      room.know(code, (await room.create('masterData', 'erp_warehouse', { code, name: code, keeper, active })).id);
    }
    for (const { code, unit, decimals, batches = false, units = {} } of places.items) {
      const item = (await room.create('masterData', 'erp_item', { code, name: code, base_unit: unitOf(unit), decimals, batch_tracked: batches })).id;
      room.know(code, item);
      for (const [name, holds] of Object.entries(units)) {
        await room.create('masterData', 'erp_item_unit', { item, unit: unitOf(name), base_units_per_unit: Number(holds) });
      }
    }
  });
  afterAll(() => room?.close());

  const switchItem = (code: string, active: boolean) => room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(code)}`, { active });
  beforeEach(async () => {
    await room.empty();
    // What the story before this one may have changed.
    await switchItem('LAMP', true);
    for (const { code, units = {} } of places.items) for (const [name, holds] of Object.entries(units)) await room.unitHolds(code, unitOf(name), Number(holds));
    for (const { item, number, expires } of places.batches) await room.batch(item, number, expires);
  });

  it.each(SEEDS)('seed %i', async (seed) => {
    const model = createModel();
    settle(model, places);
    const documents = new Map<string, { id: string; whole: boolean }>();

    const inTheApp = async (step: Step): Promise<boolean> => {
      switch (step.do) {
        case 'save': {
          const { id, type, reason, date, from, to, lines } = step.movement;
          const old = documents.get(id);
          // A story saves a movement a second time only to give it another date.
          if (old) return (await room.call(step.by, 'PATCH', `/data/erp_stock_movement/${old.id}`, { movement_date: date })).ok;
          const draft = await room.draft({ type, reason: reason?.replaceAll(' ', '_'), date, from, to, lines: [] }, step.by);
          let whole = true;
          for (const [i, { unit, quantity, ...line }] of lines.entries()) {
            const saved = await room.addLine(draft.id, { ...line, quantity: Number(quantity), ...(unit ? { unit: unitOf(unit) } : {}) }, i + 1, step.by);
            // The model takes any quantity into a draft and refuses it at posting; the app has no field for more than 5 decimals.
            if (!saved.ok) expect(quantity, saved.message).toMatch(/\.\d{6,}$/);
            whole &&= saved.ok;
          }
          documents.set(id, { id: draft.id, whole });
          return true;
        }
        case 'post': {
          const { id, whole } = documents.get(step.movement)!;
          if (!whole) return false;
          const answer = await room.post(id, step.by);
          if (!answer.ok) expect(Object.keys(PostMovement.refusals!), answer.message).toContain(answer.code);
          return answer.ok;
        }
        case 'close': return (await room.call(step.by, 'POST', '/data/erp_stock_closing', { closed_through: step.through })).ok;
        case 'change unit': return room.unitHolds(step.item, unitOf(step.unit), Number(step.holds)).then(() => true);
        case 'switch item': return (await switchItem(step.item, step.active)).ok;
        default: throw new Error(`No such step here: ${step.do}`);
      }
    };

    // Counts, reversals and Fill in batches are told by the cards that build them.
    const kinds = { count: false, reversal: false, 'fill batches': false };
    // A story closes a warehouse only while it holds stock, which is refused and changes nothing. That refusal is issues/11.
    const steps = story({ seed, today, length: 120, kinds }).filter((step) => step.do !== 'close warehouse');
    const moments: number[] = [];
    let posted = 0;
    for (const [i, step] of steps.entries()) {
      const ok = await inTheApp(step);
      moments.push(Date.now());
      const expected = play(model, step, moments, places);
      expect(ok, `step ${i}, ${JSON.stringify(step)}: the second calculation says ${JSON.stringify(expected)}`).toBe(expected.ok);
      if (ok && step.do === 'post') posted++;
    }
    expect(posted).toBeGreaterThan(20);

    const placeOf = ({ item, batch, warehouse }: { item: string; batch: string | null; warehouse: string }) => [item, batch, warehouse].filter(Boolean).join(' ');
    const balances = model.balances().map((balance): [string, number] => [placeOf(balance), Number(balance.onHand)]);
    expect(await room.onHand()).toEqual(Object.fromEntries(balances));

    const documentOf = new Map([...documents].map(([name, { id }]) => [id, name]));
    const inOrder = (rows: Record<string, any>[]) => rows.map((row) => JSON.stringify(row)).sort();
    const ledger = (await room.ledger()).map((row) => ({
      document: documentOf.get(row.source_record), line: row.source_line_number, place: placeOf(row as any), quantity: row.quantity,
      date: String(row.ledger_date).slice(0, 10), reason: row.reason.replaceAll('_', ' '),
    }));
    expect(inOrder(ledger)).toEqual(inOrder(model.ledger().map((row) => ({
      document: row.document, line: row.line, place: placeOf(row), quantity: Number(row.quantity), date: row.date, reason: row.reason,
    }))));
    await room.addsUp();
  }, 180_000);
});
