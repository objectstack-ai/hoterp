import { afterAll, expect } from 'vitest';
import * as buttons from '../../src/actions/correct.action';
import type { Role } from '../fixtures/stock-company';
import { documentsTold, forgetMoney, knowMoney } from '../money/storyteller';
import { ACTS, refusedWith, type Acts, type Corrections, type Stage } from '../movements/storyteller';
import { forget, know, saveLines } from '../orders/storyteller';
import type { CorrectingWho } from '../oracle/correcting-story';
import type { Model } from '../oracle/model';
import type { AnyStep, play } from '../oracle/story';

type Row = Record<string, any>;
const STOCK = ['erp_stock_movement', 'erp_delivery', 'erp_purchase_receipt', 'erp_material_issue'] as const;
const MONEY = ['erp_sales_bill', 'erp_purchase_bill', 'erp_customer_payment', 'erp_supplier_payment'] as const;
const DATED: Record<string, string> = {
  erp_stock_movement: 'movement_date', erp_delivery: 'delivery_date', erp_purchase_receipt: 'receipt_date', erp_material_issue: 'issue_date',
  erp_sales_bill: 'bill_date', erp_purchase_bill: 'bill_date', erp_customer_payment: 'payment_date', erp_supplier_payment: 'payment_date',
};
const BY: Record<CorrectingWho, Role> = { clerk: 'clerk', manager: 'manager', accounts: 'accounts', 'accounts manager': 'accountsManager' };
const REFUSALS = [...new Set(Object.values(buttons).flatMap(({ refusals }) => Object.keys(refusals ?? {})))];
const day = (value: unknown) => String(value instanceof Date ? value.toISOString() : value).slice(0, 10);

const idOf = (stage: Stage, name: string) => stage.documents.get(name)?.id ?? documentsTold().get(name)!;
/** A document of the story in the app: which kind it is, and its row. */
const find = async (stage: Stage, name: string): Promise<{ object: string; row: Row }> => {
  const id = idOf(stage, name);
  for (const object of stage.documents.has(name) ? STOCK : MONEY) {
    const [row] = await stage.room.rows(object, { id });
    if (row) return { object, row };
  }
  throw new Error(`${name} is nowhere in the app`);
};
const linesOf = async ({ room }: Stage, object: string, id: string): Promise<Row[]> =>
  (await room.rows(`${object}_line`, { [object.slice('erp_'.length)]: id })).sort((a, b) => a.line_number - b.line_number);
const learn = (stage: Stage, object: string, name: string, id: string) => {
  if (object === 'erp_delivery') know(stage, name, 'sales', id);
  else if (object === 'erp_purchase_receipt') know(stage, name, 'purchase', id);
  else if ((MONEY as readonly string[]).includes(object)) knowMoney(object, name, id);
  else stage.documents.set(name, { id, whole: true });
};

/** What the window said before *Correct* was pressed, and what the button answered, until the second calculation has done the step too. */
let pressed: { document: string; object: string; window: Row; answer: Row } | undefined;
/** How often the stories met what they are told for. */
const met: Record<string, number> = {};
const count = (what: string) => void (met[what] = (met[what] ?? 0) + 1);

/** *Correct* as the steps of a random story: rules 408 to 410 of docs/stages/07/design.md. */
export const correctActs = {
  /** What was wrong is put right on the draft. Every other draft of a story is saved a second time only for another date. */
  async save(step, stage) {
    const { id, type, reason, date, from, to, note, partner, lines } = step.movement;
    const { room, unitOf, documents } = stage;
    const old = documents.get(id);
    const corrects = old && (await room.rows('erp_stock_movement', { id: old.id }))[0].corrects;
    if (!corrects) return ACTS.save!(step, stage);
    const named = (code?: string) => (code ? room.idOf(code) : null);
    const customer = reason === 'sale' || reason === 'brought back';
    const head = {
      movement_type: type, reason: reason?.replaceAll(' ', '_') ?? null, movement_date: date, from_warehouse: named(from), to_warehouse: named(to), note: note ?? null,
      customer: customer ? named(partner) : null, supplier: customer ? null : named(partner),
    };
    const baseOf = new Map((await room.rows('erp_item')).map(({ id: item, base_unit }) => [item, base_unit]));
    const saved = await saveLines(stage, step.by, 'erp_stock_movement_line', 'stock_movement', old.id, head, lines.map(({ item, batch, unit, quantity, unitCost, ...line }) => ({
      line: (line as { line?: number }).line,
      values: { item: room.idOf(item), batch: named(batch), unit: unit ? unitOf(unit) : baseOf.get(room.idOf(item)), quantity: Number(quantity), ...(unitCost === undefined ? {} : { unit_cost: Number(unitCost) }) },
    })));
    if (saved.ok) count('a movement put right');
    return saved;
  },
  async correct({ document, as, date, by }, stage) {
    const { object, row } = await find(stage, document);
    const window = await stage.room.call(/_bill$|_payment$/.test(object) ? 'accountsManager' : 'manager', 'GET', `/data/erp_correction?document_object=${object}&document=${row.id}&top=1`);
    const answer = await stage.room.call(BY[by], 'POST', `/actions/${object}/erp_correct_${object.slice('erp_'.length)}/${row.id}`, { params: date ? { date } : {} });
    pressed = undefined;
    if (answer.ok) {
      const [reversal] = await stage.room.rows(object, { reverses: row.id });
      const [draft] = await stage.room.rows(object, { corrects: row.id });
      learn(stage, object, `${document}, reversed for ${as}`, reversal.id);
      learn(stage, object, as, draft.id);
      pressed = { document, object, window: window.data?.records?.[0], answer: answer.data };
      count(object);
      if (answer.data.dated_today) count('dated today after a refusal');
    } else {
      count(`${object} refused`);
      if (/when nothing else of it was there/.test(answer.message ?? '')) count('refused, as goods left a closed day');
    }
    return refusedWith(answer, [...REFUSALS, 'PERMISSION_DENIED', 'RESOURCE_NOT_FOUND']);
  },
  /** The grid sends the whole row, and nothing in it is another. */
  async 'save line anew'({ draft, line }, stage) {
    const { object, row } = await find(stage, draft);
    const { id, quantity, unit, price, discount, tax_rate, amount } = (await linesOf(stage, object, row.id)).find(({ line_number }) => line_number === line)!;
    const values = /_payment$/.test(object) ? { amount } : { quantity, unit, ...(/_bill$/.test(object) ? { price, discount, tax_rate } : {}) };
    count('a line saved anew');
    return stage.room.call(/_bill$|_payment$/.test(object) ? 'accountsManager' : 'manager', 'PATCH', `/data/${object}_line/${id}`, values);
  },
  async 'delete correction'({ draft }, stage) {
    const { object, row } = await find(stage, draft);
    const answer = await stage.room.call(/_bill$|_payment$/.test(object) ? 'accountsManager' : 'manager', 'DELETE', `/data/${object}/${row.id}`);
    if (answer.ok) {
      stage.documents.delete(draft);
      forget(draft);
      forgetMoney(draft);
      count('a correction deleted');
    }
    return refusedWith(answer, ['PERMISSION_DENIED']);
  },
} satisfies Acts;

/** What the button said, and what is on the draft, after a step that was accepted. */
const sameCorrection = async (step: AnyStep, stage: Stage, model: Model, expected: ReturnType<typeof play>) => {
  if (step.do !== 'correct' || !pressed || !expected.ok) return;
  const { document, object, window, answer } = pressed;
  const { corrected } = expected;
  const { row: draft } = await find(stage, step.as);
  expect(answer.drafts.map(({ date }: Row) => date), 'the date of the reversal').toEqual([corrected!.date]);
  expect(day(draft[DATED[object]]), 'the date of the draft').toBe(corrected!.date);
  // What the window proposed is what was taken, unless Reverse was refused as of that day.
  if (!step.date && !answer.dated_today) expect(day(window.proposed_date), 'the date in the window').toBe(corrected!.date);
  const named = (list?: string) => (list ?? '').split(', ').filter(Boolean);
  expect([...new Set([...named(answer.other_prices), ...named(answer.other_units)].map((line) => Number.parseInt(line, 10)))].sort((a, b) => a - b), 'lines with other prices or units').toEqual(corrected!.lines);
  expect(named(answer.other_units), 'what the unit of a line held and holds').toEqual(corrected!.otherUnits.map(({ line, held, holds }) => `${line} (${Number(held)} → ${Number(holds)})`));
  // The second calculation names the items of others that are open again, and the app what was undone: a write-off of the document's own amount opens nothing else.
  const { open } = corrected!;
  if (answer.to_match) expect(open, `open again, for ${answer.to_match}`).not.toEqual([]);
  if (open.length) expect(answer, `open again: ${JSON.stringify(open)}`).toSatisfy(({ to_match, written_off }: Row) => to_match || written_off);
  if (answer.written_off) expect(model.money.matches().filter(({ items, reason, undone }) => items.includes(document) && reason && undone), `written off of ${document}`).not.toEqual([]);
  expect((answer.cost_entries ?? '').split(', ').filter(Boolean).length, 'cost entries that name it').toBe(corrected!.costEntries.length);
  // Rule 77 of stage 3: what left meanwhile gets its cost only from a draft with the day of the right receipt.
  if (object === 'erp_stock_movement' || object === 'erp_purchase_receipt') {
    const left = model.costs.leftWithout(document).filter((one) => one.date !== corrected!.date).map(({ item }) => item).sort();
    expect((answer.left_since ?? '').split(', ').filter(Boolean).sort(), 'what left since').toEqual(left);
  }
  if (answer.to_match) count('open again');
  if (answer.other_prices) count('other prices');
  if (answer.cost_entries) count('cost entries');
  if (answer.left_since) count('left since');
  if (object === 'erp_stock_movement') {
    const { type, reason, from, to, note, partner, lines } = model.movement(step.as);
    const { room, unitOf } = stage;
    const baseOf = new Map((await room.rows('erp_item')).map(({ code, base_unit }) => [code, base_unit]));
    expect({
      type: draft.movement_type, reason: draft.reason?.replaceAll('_', ' '), from: room.codeOf(draft.from_warehouse) ?? null, to: room.codeOf(draft.to_warehouse) ?? null, note: draft.note ?? null, partner: room.codeOf(draft.customer ?? draft.supplier) ?? null,
      lines: (await linesOf(stage, object, draft.id)).map((line) => [line.line_number, room.codeOf(line.item), room.codeOf(line.batch) ?? null, line.unit === baseOf.get(room.codeOf(line.item)) ? null : line.unit, Number(line.quantity), line.unit_cost == null ? null : Number(line.unit_cost)]),
    }, `the draft ${step.as} for ${document}`).toEqual({
      type, reason, from: from ?? null, to: to ?? null, note: note ?? null, partner: partner ?? null,
      lines: lines.map((line) => [line.line, line.item, line.batch ?? null, !line.unit || unitOf(line.unit) === baseOf.get(line.item) ? null : unitOf(line.unit), Number(line.quantity), line.unitCost === undefined ? null : Number(line.unitCost)]),
    });
  }
};

/** Rule 410: what names what, on every document of the story, and which corrections are not posted. */
const sameLinks = async (stage: Stage, model: Model) => {
  const names = new Map([...[...stage.documents].map(([name, { id }]) => [id, name] as const), ...[...documentsTold()].map(([name, id]) => [id, name] as const)]);
  const rows = (await Promise.all([...STOCK, ...MONEY].map((object) => stage.room.rows(object)))).flat();
  const linked = rows.filter(({ corrects, corrected_by }) => corrects || corrected_by);
  const nameOf = (id: string | null) => (id == null ? null : (names.get(id) ?? id));
  expect(Object.fromEntries(linked.map((row) => [nameOf(row.id), [nameOf(row.corrects), nameOf(row.corrected_by)]])))
    .toEqual(Object.fromEntries(linked.map((row) => {
      const { corrects, correctedBy } = model.correcting.links(names.get(row.id)!);
      return [names.get(row.id)!, [corrects, correctedBy]];
    })));
  expect(rows.filter(({ corrects, status }) => corrects && status === 'draft').map(({ id }) => nameOf(id)).sort()).toEqual([...model.correcting.notPosted()].sort());
};

/** For `tellStories` and `tellMakingStories`. */
export const corrections: Corrections = {
  async same(step, stage, model, expected) {
    await sameCorrection(step, stage, model, expected);
    await sameLinks(stage, model);
  },
};

/** The seeds of a file were chosen for what happens in them. Other stories are asked for nothing. */
export const expectMet = (...what: string[]) =>
  afterAll(() => {
    if (process.env.STORIES) console.log(JSON.stringify(met));
    else expect(what.filter((one) => !met[one])).toEqual([]);
  });
