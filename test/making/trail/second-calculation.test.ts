import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import type { Answer } from '../../kit/app';
import { beginMaking, bringBack, did, issueFor, undo, without } from '../../oracle/making-bench';
import { holds, model, move, OK, T } from '../../oracle/bench';
import type { Material } from '../../oracle/model';
import { openTrail, rowsOf, type Moved, type Trail } from './trail';

/** `STORIES=40 FROM_SEED=100 pnpm vitest run test/making/trail/second-calculation.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 2) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
const LENGTH = Number(process.env.LENGTH ?? 45);
const ORDERS = 9;

/** The same numbers for the same seed. */
const dice = (seed: number) => {
  let state = seed * 2654435761;
  const below = (n: number) => {
    state = (Math.imul(state ^ (state >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
    return Math.floor((((state ^ (state >>> 13)) >>> 0) / 2 ** 32) * n);
  };
  return { below, one: <T>(of: readonly T[]) => of[below(of.length)] };
};

/** Every batch that a story may use, and what is not kept in batches. Few, so that goods go round in circles and one batch comes from several orders. */
const BATCHES = { GLUE: ['L1', 'L2'], PANEL: ['P1', 'P2', 'P3', 'P4'], PAINT: ['C1', 'C2', 'C3'] };
const PLAIN = ['BOARD', 'TOP', 'LEG'];
const ALL = Object.entries(BATCHES).flatMap(([item, numbers]) => numbers.map((number) => [item, number] as const));
const batchOf = (item: string, { one }: ReturnType<typeof dice>) => (item in BATCHES ? one(BATCHES[item as keyof typeof BATCHES]) : undefined);

/**
 * Random orders that use what others have made, with issues, returns, reports, sales, samples, receipts and reversals, told to the app and to the second
 * calculation (test/oracle/README.md). At the end both follow every batch both ways.
 */
describe('The trail of every batch is as the second calculation has it', () => {
  let shop: Trail;
  beforeAll(async () => {
    shop = await openTrail();
  });
  afterAll(() => shop?.close());

  /** Of all stories together: what both have taken, and the deepest level of a trail. */
  const accepted: Record<string, number> = {};
  let deepest = 0;

  it.each(SEEDS)('story %i', async (seed) => {
    const roll = dice(seed);
    beginMaking();
    model.saveBatch({ item: 'GLUE', number: 'L2' });
    for (const [item, number] of ALL.filter(([item]) => item !== 'GLUE')) expect(model.saveBatch({ item, number })).toEqual(OK);
    await shop.empty();
    for (const [item, number] of ALL) await shop.batch(item, number);

    const orders: { name: string; id: string; number: string; product: string; uses: string[] }[] = [];
    const documents = new Map<string, string>();
    const reversible: { name: string; reverse: () => Promise<{ ok?: boolean; code?: string }> }[] = [];
    let named = 0;
    /** Told to both, which take it or refuse it alike. */
    const both = async (what: string, inModel: { ok: boolean }, inApp: { ok?: boolean; code?: string } & Partial<Answer>) => {
      expect(inApp.code === undefined && inApp.ok !== false, `${what}: ${JSON.stringify([inModel, inApp])}`).toBe(inModel.ok);
      if (inModel.ok) accepted[what] = (accepted[what] ?? 0) + 1;
      return inModel.ok;
    };
    const stockMove = async (type: 'receipt' | 'issue', reason: string, item: string, quantity: number, batch: string | undefined) => {
      const name = `movement ${++named}`;
      const note = reason === 'other' ? { note: 'As the story goes' } : {};
      const party = type === 'receipt' ? { supplier: shop.idOf('MILL') } : { customer: shop.idOf('NORTH') };
      const answer = await shop.move({ type, reason, [type === 'receipt' ? 'to' : 'from']: 'MAIN', lines: [{ item, quantity, batch }], ...party, ...note }, 'manager');
      const { id, movement_number } = (await shop.rows('erp_stock_movement')).sort((a, b) => (a.movement_number < b.movement_number ? 1 : -1))[0];
      documents.set(name, movement_number);
      if (!(await both(`${type} for ${reason}`, move(type, [[item, quantity, batch]] as never, { id: name, reason: reason as never, ...note }), answer))) return;
      reversible.push({ name, reverse: () => shop.call('manager', 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${id}`, { params: {} }) });
    };

    const order = async () => {
      const name = `order ${orders.length + 1}`;
      const product = roll.one(['PANEL', 'PANEL', 'PAINT', 'TOP', 'DESK']);
      const uses = [...new Set([roll.one(['GLUE', 'PANEL', 'PAINT']), roll.one(['PANEL', 'PAINT']), roll.one(PLAIN)])];
      const plain = uses.at(-1)!;
      const materials = uses.map((item): Material => ({ item, quantity: 1, how: item === plain ? 'when reported' : 'by hand' }));
      if (uses.includes(product) && plain === product) return;
      without(name, product, 50, materials);
      // Each needs far more than there is, so that one that reserved its materials would leave nothing to the others, and there would be no trail to follow.
      const lines = materials.map(({ item, how }) => ({ item, base_quantity: 1, how_taken: how === 'by hand' ? 'by_hand' as const : 'when_reported' as const }));
      const { id, number } = await shop.without(product, 50, lines, { reserve_stock: 'by_hand' });
      orders.push({ name, id, number, product, uses: uses.slice(0, -1) });
    };
    const issued: { order: (typeof orders)[number]; item: string; batch: string; quantity: number }[] = [];
    const hand = async (kind: 'issue' | 'return', { order: { name, id }, item, batch, quantity }: (typeof issued)[number]) => {
      const document = `${kind} ${++named}`;
      const inApp = await shop.draftIssue(id, { kind, lines: [{ item, quantity, batch }] });
      const done = await both(kind, (kind === 'issue' ? issueFor : bringBack)(name, [[item, quantity, batch]], { id: document }), await shop.postIssue(inApp));
      if (done) reversible.push({ name: document, reverse: () => shop.reverseIssue(inApp) });
      return done;
    };
    const issue = async () => {
      const order = roll.one(orders);
      const item = roll.one(order.uses);
      const line = { order, item, batch: batchOf(item, roll)!, quantity: 1 + roll.below(5) };
      if (await hand('issue', line)) issued.push(line);
    };
    /** Mostly all of it, because only then the order leaves the trail. The issue may have been reversed since. */
    const bring = async () => {
      if (!issued.length) return;
      const line = roll.one(issued);
      await hand('return', roll.below(3) ? line : { ...line, quantity: 1 });
    };
    const report = async () => {
      const { name, id, product } = roll.one(orders);
      const [quantity, batch, document] = [1 + roll.below(6), batchOf(product, roll), `report ${++named}`];
      const inApp = await shop.report(id, 10, quantity, 0, batch ? { batch_number: batch } : {});
      if (await both('report', did(name, 10, quantity, 0, { id: document, batch }), inApp))
        reversible.push({ name: document, reverse: () => shop.reverse((inApp.data.result ?? inApp.data).id) });
    };
    const back = async () => {
      if (!reversible.length) return;
      const [{ name, reverse }] = reversible.splice(roll.below(reversible.length), 1);
      await both('reverse', name.startsWith('movement') ? model.reverse(name, `${name} back`) : undo(name), await reverse());
    };
    const moved = async () => {
      const [item, number] = roll.one(ALL);
      const [type, reason] = roll.one([['issue', 'sale'], ['issue', 'sample'], ['issue', 'scrap'], ['receipt', 'made'], ['receipt', 'purchase'], ['receipt', 'found'], ['issue', 'other'], ['receipt', 'other']] as const);
      await stockMove(type, reason, item, 1 + roll.below(3), number);
    };

    holds(PLAIN.map((item) => [item, 1000]));
    await shop.receive('MAIN', PLAIN.map((item) => ({ item, quantity: 1000 })));
    for (const [item, number] of ALL) await stockMove('receipt', 'purchase', item, 10, number);
    for (let i = 0; i < ORDERS; i++) await order();
    for (let i = 0; i < LENGTH; i++) {
      await roll.one([issue, issue, issue, report, report, bring, back, moved])();
      // The reason Other is one of receipts and of issues.
      if (i === LENGTH - 10) for (const [at, [item, number]] of ALL.entries()) {
        await stockMove('issue', 'sale', item, 1, number);
        await stockMove(at % 2 ? 'issue' : 'receipt', 'other', item, 1, number);
      }
    }

    const numberOf = (name: string) => orders.find((order) => order.name === name)!.number;
    /** Quantity by reason and document, because the app has a table for each reason. */
    const flat = (tables: Record<string, Moved[]>) =>
      Object.entries(tables).flatMap(([reason, rows]) => rows.map(({ party: _, ...row }) => JSON.stringify({ ...row, reason }))).sort();
    const movements = (rows: ReturnType<typeof model.making.whereDidItGo>['movements']) =>
      rows.map(({ document, reason, date, item, batch, quantity }) => {
        expect(date).toBe(T());
        return JSON.stringify({ date: day(), document: documents.get(document), item, batch, quantity, reason });
      }).sort();
    for (const [item, number] of ALL) {
      const [went, came] = [await shop.where(number), await shop.what(number)];
      const [wentThere, cameThere] = [model.making.whereDidItGo(item, number), model.making.whatIsInIt(item, number)];
      expect(went.orders, `where ${number} went`).toEqual(rowsOf(wentThere.orders, numberOf));
      expect(came.orders, `what is in ${number}`).toEqual(rowsOf(cameThere.orders, numberOf));
      expect(flat({ sale: went.sold, sample: went.samples ?? [] }), `sales of ${number}`).toEqual(movements(wentThere.movements));
      expect(flat(came.received), `receipts in ${number}`).toEqual(movements(cameThere.movements));
      deepest = Math.max(deepest, ...[...wentThere.orders, ...cameThere.orders].map(({ level }) => level));
    }
    await shop.addsUp();
    await shop.workAddsUp();
  }, 180_000);

  // Stories in which nothing happened would agree as well.
  it('and the stories had something to follow', () => {
    for (const what of ['issue', 'report', 'return', 'reverse', 'issue for sale', 'issue for other', 'receipt for other']) expect(accepted[what] ?? 0, `${what}: ${JSON.stringify(accepted)}`).toBeGreaterThan(0);
    expect(deepest).toBeGreaterThan(1);
  });
});
