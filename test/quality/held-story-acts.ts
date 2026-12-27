import { expect, vi } from 'vitest';
import {
  HeldGoodsGoodAfterAll, HeldGoodsInspectAgain, HeldGoodsReturnToSupplier, HeldGoodsScrap, HeldGoodsUseAsIs, HoldGoods,
} from '../../src/actions/held-goods.action';
import { HeldGoodsRework, HeldGoodsTakeBack } from '../../src/actions/held-pieces.action';
import { Hold } from '../../src/objects/hold.object';
import { HoldReasons, SupplierQuality, WorkshopQuality } from '../../src/reports/quality.report';
import { ACTS, refusedWith, type Acts, type Quality, type Stage } from '../movements/storyteller';
import { returnActs } from '../orders/returns/story-acts';
import { documentOf, know, NOT_THEIRS, saveLines, workOrders } from '../orders/storyteller';
import { holdIdOf, holdNameOf, inspectionNameOf, nameOfPerson, planIdOf, quality, ROLES } from './story-acts';

const BUTTONS = {
  'Good after All': HeldGoodsGoodAfterAll, 'Use as Is': HeldGoodsUseAsIs, 'Inspect Again': HeldGoodsInspectAgain, Scrap: HeldGoodsScrap, 'Return to Supplier': HeldGoodsReturnToSupplier,
  Rework: HeldGoodsRework,
};
/** The platform refuses a dialog without what it requires, before the button does anything. */
const codes = ({ refusals }: { refusals?: object }) => [...Object.keys(refusals!), ...NOT_THEIRS, 'VALIDATION_ERROR'];

/** The second calculation calls the documents that a hold has made `<hold>-1`, `<hold>-2` and so on, and gives the name of a draft that was deleted again. */
const nameFor = ({ documents }: Stage, hold: string) => {
  let count = 1;
  while (documents.has(`${hold}-${count}`)) count++;
  return `${hold}-${count}`;
};

const isDecided = (document: string) => document.startsWith('HG-');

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
  async decide({ hold, decision, how: { quantity, note, plan, replacement, supplier, order }, by }, stage) {
    const { room, documents } = stage;
    const button = BUTTONS[decision as keyof typeof BUTTONS];
    const params = {
      ...(quantity === undefined ? {} : { quantity: Number(quantity) }), ...(note ? { note } : {}), ...(plan ? { plan: planIdOf(plan) } : {}),
      ...(replacement ? { replacement } : {}), ...(supplier ? { supplier: await supplierIdOf(room, supplier) } : {}),
      ...(order ? { work_order: workOrders.get(order) } : {}),
    };
    const answer = await room.call(ROLES[by], 'POST', `/actions/erp_hold/${button.name}/${holdIdOf(hold)}`, { params });
    if (answer.ok && (decision === 'Scrap' || decision === 'Rework')) documents.set(nameFor(stage, hold), { id: answer.data.id, whole: true });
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
    // Good goods besides those of the hold: no screen of the app adds a line that names a receipt line, so it is put on the draft past the app.
    const others = lines.filter(({ line }) => line === undefined).map(({ returns, quantity, unit }, i) => {
      const from = original.find(({ line_number }) => line_number === returns)!;
      return {
        purchase_receipt: documents.get(id)!.id, line_number: Math.max(...there.map(({ line_number }) => line_number)) + i + 1, order_line: from.order_line, purchase_order: from.purchase_order, document_status: 'draft', item: from.item,
        batch: from.batch, base_unit: from.base_unit, returned_line: from.id, quantity: Number(quantity), unit: unit ? unitOf(unit) : from.base_unit, replacement_wanted: false,
      };
    });
    const saved = await saveLines(stage, step.by, 'erp_purchase_receipt_line', 'purchase_receipt', documents.get(id)!.id, head, lines.filter(({ line }) => line !== undefined).map(({ line, quantity, unit, replacement = false }) => ({
      line,
      values: { quantity: Number(quantity), ...(unit ? { unit: unitOf(unit) } : {}), replacement_wanted: replacement },
    })));
    if (saved.ok) for (const values of others) await room.stack.seed('erp_purchase_receipt_line', [values]);
    return saved;
  },
  /** Pieces at an operation only: goods come back with the reversal of their issue, and the button refuses them. */
  async 'take back'({ hold, decision, by }, { room }) {
    const decisions = (await room.rows('erp_hold_decision', { hold: holdIdOf(hold) })).sort((a, b) => a.created_at < b.created_at ? -1 : 1);
    return refusedWith(await room.call(ROLES[by], 'POST', `/actions/erp_hold_decision/${HeldGoodsTakeBack.name}/${decisions[decision - 1].id}`, { params: {} }), codes(HeldGoodsTakeBack));
  },
};

const sorted = (rows: unknown[][]) => rows.map((row) => JSON.stringify(row)).sort();
/** A report names a choice as people read it. */
const labelIn = (field: 'reason' | 'kind', words: string) => Hold.fields[field].options!.find(({ value }) => value === words.replaceAll(' ', '_'))!.label;
/** Rule 220: who has a notice in their inbox about which hold, by the names of the second calculation. */
const tellings = async ({ rows }: Stage['room']) =>
  sorted((await rows('sys_inbox_message')).filter(({ action_url }) => action_url?.startsWith('/erp_hold/')).map(({ user_id, action_url }) => [nameOfPerson(user_id), holdNameOf(action_url.split('/').at(-1))]));
/** SQLite adds binary fractions. The reports show five decimals. */
const exact = (sum: unknown) => Math.round(Number(sum) * 1e5) / 1e5;
const percent = (share: number) => Math.round(share * 1000 + 1e-9) / 10;
/**
 * The rows of Workshop Quality by item, number and month. The app has one for each name of an operation, and a story gives an operation of an order that it writes 100 more than its number
 * (test/making/issues/storyteller.ts), so what the second calculation has in one row is added up here. The operation that Release gives an order without any has its own number, 10.
 */
const byOperation = (rows: Record<string, any>[]) => {
  const found = new Map<string, [item: string, operation: number, month: string, inspected: number, notOk: number]>();
  for (const { item, operation_number, month, inspected, not_ok, not_ok_share } of rows) {
    expect(percent(not_ok_share)).toBe(percent(exact(not_ok) / exact(inspected)));
    const number = Number(operation_number) > 50 ? Number(operation_number) - 100 : Number(operation_number);
    const [, , , before, notOkBefore] = found.get([item, number, month].join()) ?? [item, number, month, 0, 0];
    found.set([item, number, month].join(), [item, number, month, exact(before + Number(inspected)), exact(notOkBefore + Number(not_ok))]);
  }
  return [...found.values()].map((row) => [...row, percent(row[4] / row[3])]);
};
/** The three reports of rule 219 as their pages ask for them, a month as 2026-12 and the share as the percentage it is shown as. */
const reported = async ({ call }: Stage['room']) => {
  const rowsOf = async ({ dataset, rows, values, runtimeFilter }: any) => {
    const answer = await call('qualityManager', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: rows, measures: values, runtimeFilter } });
    expect(answer.ok, answer.message).toBe(true);
    return answer.data.rows as Record<string, any>[];
  };
  return {
    suppliers: sorted((await rowsOf(SupplierQuality)).map((row) => [row.supplier, row.item, row.month, exact(row.inspected), exact(row.not_ok), percent(row.not_ok_share)])),
    operations: sorted(byOperation(await rowsOf(WorkshopQuality))),
    reasons: sorted((await rowsOf(HoldReasons)).map((row) => [row.reason, row.kind, row.unit, row.month, exact(row.held)])),
  };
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
      await room.stack.kernel.getService<any>('objectql').delete('sys_inbox_message', { where: { id: { $ne: null } }, multi: true, context: { isSystem: true } });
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
      // Rule 214: which lines of issues and returns name a hold. *Return* makes one for each.
      const issueLines = await stage.room.rows('erp_material_issue_line');
      for (const id of model.making.issues()) {
        const named = issueLines.filter(({ material_issue }) => material_issue === stage.documents.get(id)?.id).sort((a, b) => a.line_number - b.line_number);
        expect(named.map(({ hold }) => holdNameOf(hold) ?? null), `the holds on ${id}`).toEqual(model.making.issue(id).lines.map(({ hold }) => hold ?? null));
      }
      const told = sorted(model.quality.notices().map(({ to, hold }) => [to, hold]));
      // The flow runs beside the request that made the hold. One notice too many is seen after the next step at the latest.
      await vi.waitFor(async () => expect(await tellings(stage.room)).toEqual(told), { timeout: 10_000 });
      expect(await reported(stage.room)).toEqual({
        suppliers: sorted(model.quality.bySupplier().map(({ supplier, item, month, inspected, notOk, percent }) => [supplier, item, month, Number(inspected), Number(notOk), Number(percent)])),
        operations: sorted(model.quality.byOperation().map(({ item, operation, month, inspected, notOk, percent }) => [item, operation, month, Number(inspected), Number(notOk), Number(percent)])),
        reasons: sorted(model.quality.reasons().map(({ reason, kind, unit, month, quantity }) => [labelIn('reason', reason), labelIn('kind', kind), `${unit} (${stage.unitOf(unit)})`, month, Number(quantity)])),
      });
    },
  };
};
