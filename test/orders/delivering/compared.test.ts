import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { start } from '../../oracle/bench';
import type { DocumentLine, LineRef } from '../../oracle/trade';
import { openOrderroom } from '../orderroom';
import { delivering } from './acts';

/** Numbers that look like chance and are the same in every run. */
const chance = (seed: number) => {
  let state = seed;
  const next = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
  const below = (most: number) => Math.floor(next() * most);
  return { below, one: <T>(list: readonly T[]) => list[below(list.length)], sometimes: (share: number) => next() < share };
};

const KINDS = { sales: 'delivery', purchase: 'receipt' } as const;
const PARTNERS = { sales: ['NORTH', 'SOUTH'], purchase: ['MILL', 'PAINTCO'] } as const;
/** An item, the units an order may have it in by the names of the model, and quantities that fit. */
const GOODS = [
  { item: 'DESK', units: { piece: 9 } },
  { item: 'SCREW', units: { piece: 700, box: 4 } },
  { item: 'OIL', units: { litre: 12, 'US gallon': 3 } },
  { item: 'ASSEMBLY', units: { hour: 5 } },
] as const;
const CODES: Record<string, string> = { piece: UNITS.piece, box: UNITS.box, litre: UNITS.litre, 'US gallon': UNITS.usGallon, hour: UNITS.hour };

/**
 * The same story in the app and in the second calculation (`test/oracle`), which was written from the design alone: after each press of Deliver or
 * Receive both have made the same drafts, line by line, passed over the same lines, and name the same drafts when they made none.
 */
describe('Deliver and Receive propose what the second calculation does', () => {
  const open = async () => {
    const room = await openOrderroom();
    return { ...room, ...delivering(room) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });

  it.each([3, 4, 8, 13, 15, 21])('EX-02-117 and the like, story %i', async (seed) => {
    const { below, one, sometimes } = chance(seed * 7919);
    const model = start();
    const side = seed % 4 === 0 ? 'purchase' : 'sales';
    const kind = KINDS[side];
    /** Whole pieces and boxes, hours in hundredths, and what flows in thousandths. */
    const quantityOf = (most: number, unit: string) => {
      const parts = { piece: 1, box: 1, hour: 100 }[unit] ?? 1000;
      return (1 + below(most * parts)) / parts;
    };
    const stock = async (warehouse: string) => {
      const lines = [{ item: 'DESK', quantity: 1 + below(14) }, { item: 'SCREW', quantity: 1 + below(1200) }, { item: 'OIL', quantity: quantityOf(20, 'litre') }];
      const id = `stock ${model.documents().length} ${below(1e9)}`;
      expect(model.save({ id, type: 'receipt', reason: 'purchase', to: warehouse, lines })).toEqual({ ok: true });
      expect(model.post(id)).toMatchObject({ ok: true });
      await room.receive(warehouse, lines);
    };
    if (side === 'sales') for (const warehouse of ['MAIN', 'SHOP']) await stock(warehouse);

    const orders: { id: string; saved: { id: string; number: string; lines: string[] } }[] = [];
    for (let i = 0; i < 4; i++) {
      const id = `O${i}`;
      const partner = one(PARTNERS[side]);
      const address = side === 'sales' && sometimes(0.4) ? 'Plant 2' : '';
      const by_hand = side === 'sales' && sometimes(0.5);
      const lines = Array.from({ length: 1 + below(4) }, () => {
        const { item, units } = one(GOODS);
        const [unit, most] = one(Object.entries(units));
        return { item, unit, quantity: quantityOf(most, unit), ...(item === 'ASSEMBLY' ? {} : { warehouse: one(['MAIN', 'MAIN', 'SHOP']) }) };
      });
      expect(model.saveOrder({ id, kind: side, partner, address, reserve: by_hand ? 'by hand' : 'when confirmed', lines: lines.map((line) => ({ ...line, price: 1 })) })).toEqual({ ok: true });
      const saved = await room.draftOrder(side, {
        with: partner, lines: lines.map((line) => ({ ...line, unit: CODES[line.unit] })), ...(address ? { delivery_address: address } : {}), ...(by_hand ? { reserve_stock: 'by_hand' } : {}),
      });
      orders.push({ id, saved });
      if (sometimes(0.9)) {
        expect(model.confirm(id)).toEqual({ ok: true });
        await room.did(side, 'confirm', saved);
      }
    }
    const nameOf = new Map(orders.map(({ id, saved }) => [saved.number, id]));
    const refOf = new Map(orders.flatMap(({ id, saved }) => saved.lines.map((line, i) => [line, { order: id, line: i + 1 }] as const)));
    /** The drafts of the model and of the app that belong together. */
    let drafts: { name: string; id: string; number: string; warehouse: string | null }[] = [];

    const press = async (step: number) => {
      const ticked = sometimes(0.5) ? [...refOf.keys()].filter(() => sometimes(0.6)) : undefined;
      if (ticked && !ticked.length) return;
      const order = one(orders);
      const said = model[side === 'sales' ? 'deliver' : 'receive'](ticked ? ticked.map((line): LineRef => refOf.get(line)!) : order.id, `D${step}`);
      if (!said.ok) throw new Error(said.says);
      const answer = ticked ? await room.pressLines(side, ticked) : await room.press(side, order.saved);
      const known = new Set(drafts.map(({ id }) => id));
      const made = (await room.documents(side, { status: 'draft' })).filter(({ id }) => !known.has(id));
      const story = `story ${seed}, step ${step}`;
      // The design leaves open in which order they are made.
      const inOrder = <T extends { party: string; warehouse: string | null; address: string }>(list: T[]) =>
        list.map((draft) => ({ key: JSON.stringify([draft.party, draft.address, draft.warehouse]), draft })).sort((a, b) => (a.key < b.key ? -1 : 1)).map(({ draft }) => draft);
      const ours = inOrder(made.map(({ id, number, address, ...draft }) => ({ ...draft, id, number, address: address ?? '' })));
      const theirs = inOrder(said.made!.map((name) => {
        const { partner, warehouse, address, lines } = model.document(name);
        return { name, party: partner, warehouse: warehouse ?? null, address: address ?? '', lines: lines.map((line) => [line.order, line.orderLine, Number(line.quantity), CODES[line.unit]]) };
      }));
      const linesOf = (lines: [string, number, string][]) => lines.map(([line, ...rest]) => [nameOf.get(line.split('/')[0]), Number(line.split('/')[1]), ...rest]);
      expect(ours.map(({ party, address, warehouse, lines }) => ({ party, address, warehouse, lines: linesOf(lines) })), story)
        .toEqual(theirs.map(({ party, address, warehouse, lines }) => ({ party, address, warehouse, lines })));
      const passedOver = (said.passedOver ?? []).map(({ order: of, line }) => `${of}/${line}`).sort();
      if (made.length) {
        expect(answer, story).toMatchObject({ ok: true });
        if (ticked) {
          const failed = answer.data.failed as { id: string; message: string }[];
          const late = failed.filter(({ message }) => message === 'The order is not confirmed.').map(({ id }) => `${refOf.get(id)!.order}/${refOf.get(id)!.line}`);
          expect(late.sort(), story).toEqual(passedOver);
          const onDrafts = new Set(made.flatMap(({ lines }) => lines.map(([line]) => line)));
          expect(new Set(answer.data.succeeded), story).toEqual(new Set(ticked.filter((line) => {
            const { order: of, line: number } = refOf.get(line)!;
            return onDrafts.has(`${orders.find(({ id }) => id === of)!.saved.number}/${number}`);
          })));
        }
        drafts.push(...ours.map(({ id, number, warehouse }, i) => ({ name: theirs[i].name, id, number, warehouse })));
      } else {
        expect(answer, story).toMatchObject({ ok: false, status: 409, code: side === 'sales' ? 'NOTHING_TO_DELIVER' : 'NOTHING_TO_RECEIVE' });
        const named = /^Already on these drafts: (.*)\.$/m.exec(answer.message ?? '')?.[1].split(', ') ?? [];
        expect(named.map((number) => drafts.find((draft) => draft.number === number)?.name).sort(), `${story}: ${answer.message}`).toEqual([...(said.drafts ?? [])].sort());
        const late = /^Not confirmed: (.*)\.$/m.exec(answer.message ?? '')?.[1].split(', ') ?? [];
        expect(late.map((number) => nameOf.get(number)).sort(), story).toEqual([...new Set((said.passedOver ?? []).map(({ order: of }) => of))].sort());
      }
    };
    const change = async () => {
      if (!drafts.length) return;
      const draft = one(drafts);
      const { lines, id, partner, warehouse } = model.document(draft.name);
      const most = Math.max(1, Math.ceil(Number(lines[0].quantity) * 1.5));
      const quantity = quantityOf(most, lines[0].unit);
      const saved = lines.map(({ line, order, orderLine, quantity: old, unit }, i): DocumentLine => ({ line, order, orderLine, unit, quantity: i ? old : quantity }));
      expect(model.saveDocument({ id, kind, partner, warehouse: warehouse ?? undefined, lines: saved })).toEqual({ ok: true });
      await room.changeDraft(side, draft, { quantity });
    };
    const remove = async () => {
      if (!drafts.length) return;
      const draft = one(drafts);
      expect(model.deleteDocument(draft.name)).toEqual({ ok: true });
      // A clerk deletes what the button made for them.
      expect(await room.call('clerk', 'DELETE', `/data/${side === 'sales' ? 'erp_delivery' : 'erp_purchase_receipt'}/${draft.id}`)).toMatchObject({ ok: true });
      drafts = drafts.filter((other) => other !== draft);
    };
    const post = async () => {
      if (!drafts.length) return;
      const draft = one(drafts);
      const said = model.postDocument(draft.name);
      const answer = await room.postGoods(side, draft);
      expect(answer.ok, `story ${seed}, post ${draft.number}: ${answer.message ?? ''} The second calculation says ${JSON.stringify(said)}`).toBe(said.ok);
      if (!said.ok) return;
      drafts = drafts.filter((other) => other !== draft);
    };
    let holds = 200;
    const box = async () => {
      holds = holds === 200 ? 250 : 200;
      model.saveUnit('SCREW', 'box', holds);
      await room.unitHolds('SCREW', UNITS.box, holds);
    };
    const reopen = async () => {
      const { id, saved } = one(orders);
      if (model.order(id).status !== 'confirmed') return;
      expect(model.reopen(id)).toEqual({ ok: true });
      await room.did(side, 'reopen', saved);
    };
    for (let step = 1; step <= 12; step++) await one([press, press, press, change, remove, post, box, reopen])(step);
    await press(13);
  });
});
