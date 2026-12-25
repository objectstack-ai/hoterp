import { expect } from 'vitest';
import {
  HeldGoodsGoodAfterAll, HeldGoodsInspectAgain, HeldGoodsReturnToSupplier, HeldGoodsScrap, HeldGoodsUseAsIs, HoldGoods,
} from '../../src/actions/held-goods.action';
import { ACTS, refusedWith, type Acts, type Quality, type Stage } from '../movements/storyteller';
import { returnActs } from '../orders/returns/story-acts';
import { documentOf, know, NOT_THEIRS, saveLines } from '../orders/storyteller';
import { holdIdOf, inspectionNameOf, planIdOf, quality, ROLES } from './story-acts';

const BUTTONS = {
  'Good after All': HeldGoodsGoodAfterAll, 'Use as Is': HeldGoodsUseAsIs, 'Inspect Again': HeldGoodsInspectAgain, Scrap: HeldGoodsScrap, 'Return to Supplier': HeldGoodsReturnToSupplier,
};
/** The platform refuses a dialog without what it requires, before the button does anything. */
const codes = ({ refusals }: { refusals?: object }) => [...Object.keys(refusals!), ...NOT_THEIRS, 'VALIDATION_ERROR'];

/** Of each story, how many documents a hold has made: the second calculation calls them `<hold>-1`, `<hold>-2` and so on. */
const made = new WeakMap<Stage['documents'], Map<string, number>>();
const nameFor = ({ documents }: Stage, hold: string) => {
  if (!made.has(documents)) made.set(documents, new Map());
  const counts = made.get(documents)!;
  counts.set(hold, (counts.get(hold) ?? 0) + 1);
  return `${hold}-${counts.get(hold)}`;
};

const isDecided = (document: string) => document.startsWith('HO-');

/** A story without orders has no partners. */
const supplierIdOf = async (room: Stage['room'], code: string) =>
  (await room.rows('erp_supplier', { code }))[0]?.id ?? (await room.create('masterData', 'erp_supplier', { code, name: code, currency: 'USD', active: true })).id;

/** *Hold Goods* and the decisions as the steps of a random story. */
export const holdActs: Acts = {
  async 'hold goods'({ goods: { item, warehouse, batch, quantity }, reason, by }, { room }) {
    const [balance] = await room.rows('erp_stock_balance', { item: room.idOf(item), warehouse: room.idOf(warehouse), batch: batch ? room.idOf(batch) : null });
    const params = { quantity: Number(quantity), reason: reason.replaceAll(' ', '_') };
    return refusedWith(await room.call(ROLES[by], 'POST', `/actions/erp_stock_balance/${HoldGoods.name}/${balance.id}`, { params }), codes(HoldGoods));
  },
  async decide({ hold, decision, how: { quantity, note, plan, replacement, supplier }, by }, stage) {
    const { room, documents } = stage;
    const [{ source_object: from }] = await room.rows('erp_hold', { id: holdIdOf(hold) });
    const button = BUTTONS[decision as keyof typeof BUTTONS];
    const params = {
      ...(quantity === undefined ? {} : { quantity: Number(quantity) }), ...(note ? { note } : {}), ...(plan ? { plan: planIdOf(plan) } : {}),
      // A story asks for a replacement of any goods, and the second calculation leaves it out where no order is. The app refuses it: test/quality/held-goods.test.ts.
      ...(replacement && from === 'erp_purchase_receipt' ? { replacement } : {}), ...(supplier ? { supplier: await supplierIdOf(room, supplier) } : {}),
    };
    const answer = await room.call(ROLES[by], 'POST', `/actions/erp_hold/${button.name}/${holdIdOf(hold)}`, { params });
    // Everything that is left is on drafts already. The app refuses it and names them, the second calculation answers that it made nothing.
    if (answer.code === 'HOLD_HAS_LESS' && quantity === undefined) return { ok: true };
    if (answer.ok && decision === 'Scrap') documents.set(nameFor(stage, hold), { id: answer.data.id, whole: true });
    if (answer.ok && decision === 'Return to Supplier') {
      const name = nameFor(stage, hold);
      if (answer.data.object === 'erp_purchase_receipt') {
        know(stage, name, 'purchase', answer.data.id);
        // From a closed order the app makes the draft without it, as *Return* does, and the second calculation refuses to post it with it. So the story has it put back.
        if (answer.data.outcome === 'without_replacement') {
          const [line] = await room.rows('erp_purchase_receipt_line', { purchase_receipt: answer.data.id });
          expect(await room.call('clerk', 'PATCH', `/data/erp_purchase_receipt_line/${line.id}`, { replacement_wanted: true })).toMatchObject({ ok: true });
        }
      } else documents.set(name, { id: answer.data.id, whole: true });
    }
    return refusedWith(answer, codes(button));
  },
  /** A draft that a decision has made is changed as a grid sends it. Another movement is saved by the act of the movements. */
  async save(step, stage) {
    const { room, documents, unitOf } = stage;
    const { id, date, from, partner, lines } = step.movement;
    const draft = documents.get(id);
    if (!draft || !isDecided(id)) return ACTS.save!(step, stage);
    const head = { movement_date: date, from_warehouse: from ? room.idOf(from) : null, supplier: partner ? await supplierIdOf(room, partner) : null };
    return saveLines(stage, step.by, 'erp_stock_movement_line', 'stock_movement', draft.id, head, lines.map(({ line, item, batch, quantity, unit }) => ({
      line, values: { item: room.idOf(item), batch: batch ? room.idOf(batch) : null, quantity: Number(quantity), ...(unit ? { unit: unitOf(unit) } : {}) },
    })));
  },
  async 'save return'(step, stage) {
    const { room, documents, unitOf } = stage;
    const { id, of, warehouse, date, lines } = step.back;
    if (!documents.has(id) || !isDecided(id)) return returnActs['save return']!(step, stage);
    const original = await room.rows('erp_purchase_receipt_line', { purchase_receipt: documentOf(of).id });
    const there = await room.rows('erp_purchase_receipt_line', { purchase_receipt: documents.get(id)!.id });
    const head = { ...(date ? { receipt_date: date } : {}), ...(warehouse ? { warehouse: room.idOf(warehouse) } : {}) };
    return saveLines(stage, step.by, 'erp_purchase_receipt_line', 'purchase_receipt', documents.get(id)!.id, head, lines.map(({ returns, quantity, unit, replacement = false }) => ({
      line: there.find(({ returned_line }) => returned_line === original.find(({ line_number }) => line_number === returns)!.id)?.line_number,
      values: { quantity: Number(quantity), ...(unit ? { unit: unitOf(unit) } : {}), replacement_wanted: replacement },
    })));
  },
  // Goods come back by the reversal of their issue. The button is for pieces at an operation (part 6Q-2).
  'take back': async () => ({ ok: false }),
};

/** For `tellStories`: a story with holds and decisions, which are the same here and in the second calculation after every step. */
export const heldQuality = (switches: Quality['switches'] = {}): Quality => {
  const inspections = quality(switches);
  return {
    ...inspections,
    async prepare(room, places, stage) {
      await inspections.prepare(room, places, stage);
      // Here every warehouse has a keeper.
      for (const code of places.warehouses) places.laboratory!.keepers[code] = 'KEEP';
    },
    async same(stage, model) {
      await inspections.same(stage, model);
      const decisions = await stage.room.rows('erp_hold_decision');
      const nameOf = new Map([...stage.documents].map(([name, { id }]) => [id, name]));
      const inOrder = (rows: object[]) => rows.map((row) => JSON.stringify(row)).sort();
      for (const id of model.quality.holds()) {
        const inApp = decisions.filter(({ hold }) => hold === holdIdOf(id)).map((row) => ({
          decision: row.decision.replaceAll('_', ' '), quantity: Number(row.quantity), document: nameOf.get(row.document_record) ?? inspectionNameOf(row.inspection) ?? null, takenBack: Boolean(row.taken_back),
        }));
        expect(inOrder(inApp), `the decisions on ${id}`).toEqual(inOrder(model.quality.hold(id).decisions.map(({ decision, quantity, document, takenBack }) => ({
          decision: decision.toLowerCase(), quantity: Number(quantity), document, takenBack,
        }))));
      }
    },
  };
};
