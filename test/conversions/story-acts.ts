import { expect } from 'vitest';
import { PostCostEntry } from '../../src/actions/cost-entries.action';
import { CopyConversion, FillInConversionBatches, PostConversion, ReverseConversion } from '../../src/actions/conversions.action';
import { costActs, entries } from '../costs/story-acts';
import { refusedWith, type Acts, type Costs, type Stage, type Trade } from '../movements/storyteller';
import type { Model } from '../oracle/model';
import { converting } from './conversion-room';

/** The steps of a random story that are about conversions, and what is the same afterwards in the app and in the second calculation (test/oracle/README.md, *Checking conversions*). */
const day = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
const cents = (value: number) => Math.round(value * 100) / 100;
const amount = (value: unknown) => (value == null ? null : Number(value));
const codes = (action: { refusals?: object }) => [...Object.keys(action.refusals!), 'PERMISSION_DENIED', 'FORBIDDEN'];
const SHARED = { quantity: 'quantity', 'typed shares': 'shares' } as const;
const press = ({ room }: Stage, action: string, id: string, by: 'clerk' | 'manager', params = {}) => converting(room).pressed(action, id, by, params);

/** `placed`: the shelf that a line names, in a story of a warehouse with shelves. `fill`: the button that fills in the lines there. */
export const conversionActsWith = ({ placed = () => ({}), fill = FillInConversionBatches }: { placed?: (line: { shelf?: string | null }) => object; fill?: { name: string; refusals?: object } } = {}): Acts => ({
  async 'save conversion'({ conversion: { id, date, warehouse, shareBy, compareIn, note, lines }, by }, { room, documents, unitOf }) {
    const old = documents.get(id);
    // A story saves one a second time only to give it another date.
    if (old) return room.call(by, 'PATCH', `/data/erp_conversion/${old.id}`, { conversion_date: date });
    const draft = await room.create(by, 'erp_conversion', {
      warehouse: room.idOf(warehouse), conversion_date: date, note, ...(shareBy && { share_by: SHARED[shareBy] }), ...(compareIn && { compare_in: unitOf(compareIn) }),
    });
    let whole = true;
    for (const line of lines) {
      const { side, item, batch, quantity, unit, newBatch, expires, share } = line;
      const saved = await room.call(by, 'POST', '/data/erp_conversion_line', {
        conversion: draft.id, side, item: room.idOf(item), quantity: Number(quantity), ...(batch && { batch: room.batchOf(batch, item) }), ...(unit && { unit: unitOf(unit) }), new_batch: newBatch, expires_on: expires,
        ...(share !== undefined && { share: Number(share) }), ...placed(line),
      });
      // A draft that names a shelf which it cannot is refused as a whole by the second calculation, as the form saves it.
      if (!saved.ok && line.shelf && /shel(f|ves) /.test(saved.message ?? '')) {
        expect(await room.call('manager', 'DELETE', `/data/erp_conversion/${draft.id}`)).toMatchObject({ ok: true });
        return saved;
      }
      // The second calculation takes any quantity into a draft and refuses it at posting; the app has no field for more than 5 decimals.
      if (!saved.ok) expect(quantity, saved.message).toMatch(/\.\d{6,}$/);
      whole &&= saved.ok;
    }
    documents.set(id, { id: draft.id, whole });
    return { ok: true };
  },
  'fill conversion': async ({ conversion, by }, stage) => refusedWith(await press(stage, fill.name, stage.documents.get(conversion)!.id, by), codes(fill)),
  async 'post conversion'({ conversion, by }, stage) {
    const { id, whole } = stage.documents.get(conversion)!;
    return whole ? refusedWith(await press(stage, 'erp_post_conversion', id, by), codes(PostConversion)) : { ok: false };
  },
  async 'reverse conversion'({ conversion, as, date, by }, stage) {
    const answer = await press(stage, 'erp_reverse_conversion', stage.documents.get(conversion)!.id, by, { conversion_date: date });
    if (answer.ok) stage.documents.set(as, { id: answer.data.id, whole: true });
    return refusedWith(answer, codes(ReverseConversion));
  },
  async 'copy conversion'({ conversion, as, by }, stage) {
    const answer = await press(stage, 'erp_copy_conversion', stage.documents.get(conversion)!.id, by);
    if (answer.ok) stage.documents.set(as, { id: answer.data.id, whole: true });
    return refusedWith(answer, codes(CopyConversion));
  },
  /** Somebody enters it and posts it. What is refused is not kept. */
  async 'add cost to conversion'({ entry, by }, { room, documents }) {
    const conversion = documents.get(entry.conversion!)?.id;
    const draft = await room.call(by, 'POST', '/data/erp_cost_entry', { kind: 'added_cost', conversion, amount: Number(entry.amount), entry_date: entry.date });
    if (!draft.ok) return draft;
    const { id } = draft.data.record ?? draft.data;
    const posted = await room.call(by, 'POST', `/actions/erp_cost_entry/erp_post_cost_entry/${id}`, { params: {} });
    if (posted.ok) entries.set(entry.id, id);
    else expect(await room.call(by, 'DELETE', `/data/erp_cost_entry/${id}`)).toMatchObject({ ok: true });
    return refusedWith(posted, codes(PostCostEntry));
  },
});
export const conversionActs = conversionActsWith();
/** All that a story with conversions and costs does. */
export const convertingActs: Acts = { ...costActs, ...conversionActs };

/** A batch that a conversion made without a number has the conversion's here, and there the name that the story gave the conversion. It gets that name here too, because lists are in the order of the numbers. */
const nameBatches = async ({ room, documents }: Stage, model: Model) => {
  const batches = new Map((await room.rows('erp_batch')).map((batch) => [batch.id, batch]));
  const lines = await room.rows('erp_conversion_line', { side: 'in' });
  for (const name of model.converting.all()) {
    const { status, lines: said } = model.converting.conversion(name)!;
    if (status === 'draft' || status === 'reversal') continue;
    const [{ conversion_number }] = await room.rows('erp_conversion', { id: documents.get(name)!.id });
    for (const { line, side, item, batch } of said) {
      if (side !== 'in' || !batch) continue;
      const { batch: id } = lines.find((row) => row.conversion === documents.get(name)!.id && row.line_number === line)!;
      const number = batches.get(id)?.batch_number;
      expect(number === conversion_number ? name : number, `the batch of ${name} line ${line}`).toBe(batch);
      if (number !== batch) await room.stack.kernel.getService<any>('objectql').update('erp_batch', { id, batch_number: batch }, { context: { isSystem: true } });
      room.know(`${item} ${batch}`, id);
      room.know(batch, id);
    }
  }
};

const ofReversal = (status: string, lines: { line: number; side: string; item: string | null; batch: string | null }[]) => (status === 'reversal' ? lines.map(({ line, side, item, batch }) => ({ line, side, item, batch })) : lines);
/** Every conversion is the same in both, with what its page says about the loss. Where nothing is compared at all, only the second calculation names every item as left out; and only there a reversal keeps on its lines the unit, the new batch and the expiry of what it reverses. What it moves is compared in the ledger. */
export const expectSameConversions = async (stage: Stage, model: Model) => {
  await nameBatches(stage, model);
  const { room, documents, unitOf } = stage;
  const names = new Map([...documents].map(([name, { id }]) => [id, name]));
  const lines = await room.rows('erp_conversion_line');
  const unit = (name?: string | null) => (name == null ? null : unitOf(name));
  const inApp = Object.fromEntries((await room.rows('erp_conversion')).map((row) => [names.get(row.id), {
    status: row.status, date: day(row.conversion_date), warehouse: room.codeOf(row.warehouse), shareBy: row.share_by ?? null, compareIn: row.compare_in ?? null, reverses: names.get(row.reverses) ?? null,
    wentOut: row.items_out ?? '', cameIn: row.items_in ?? '',
    loss: ['posted', 'reversed'].includes(row.status) ? [row.compared_in ?? null, amount(row.out_quantity), amount(row.in_quantity), amount(row.loss_quantity), amount(row.loss_percentage), row.left_out ?? '', row.comparison == null] : null,
    lines: ofReversal(row.status, lines.filter(({ conversion }) => conversion === row.id).sort((a, b) => a.line_number - b.line_number).map((line) => ({
      line: line.line_number, side: line.side, item: room.codeOf(line.item), batch: room.codeOf(line.batch), quantity: Number(line.quantity), unit: line.unit, share: amount(line.share), newBatch: line.new_batch ?? null, expires: line.expires_on == null ? null : day(line.expires_on),
    }))),
  }]));
  const units = new Map((await room.rows('erp_item')).map(({ code, base_unit }) => [code, base_unit]));
  const inModel = Object.fromEntries(model.converting.all().map((name) => {
    const { status, date, warehouse, shareBy, compareIn, reverses, wentOut, cameIn, figures, lines } = model.converting.conversion(name)!;
    return [name, {
      status, date, warehouse, shareBy: shareBy ? SHARED[shareBy] : null, compareIn: unit(compareIn), reverses: reverses ?? null, wentOut: status === 'draft' ? '' : wentOut, cameIn: status === 'draft' ? '' : cameIn,
      loss: ['posted', 'reversed'].includes(status) ? [figures.out == null ? null : unit(figures.unit), amount(figures.out), amount(figures.in), amount(figures.loss), amount(figures.percent), figures.unit == null ? '' : figures.leftOut.join(', '), figures.compared] : null,
      lines: ofReversal(status, lines.map(({ line, side, item, batch, quantity, unit: named, share, newBatch, expires }) => ({
        line, side, item, batch: batch ?? null, quantity: Number(quantity), unit: unit(named) ?? units.get(item), share: amount(share), newBatch: newBatch?.trim() || null, expires: expires ?? null,
      }))),
    }];
  }));
  expect(inApp).toEqual(inModel);
};

/** *What It Is Worth* of each conversion and *Conversion Costs* of all days say the same in both. */
const expectSameWorth = async (stage: Stage, model: Model) => {
  const { room, documents } = stage;
  const office = converting(room);
  const inWords = (text: unknown) => (text == null ? null : Number.parseFloat(String(text)));
  const from = day(Date.now() - 400 * 86_400_000 > 0 ? new Date(Date.now() - 400 * 86_400_000) : 0);
  for (const name of model.converting.all()) {
    const { status, lines } = model.converting.conversion(name)!;
    if (status !== 'posted') continue;
    const said = model.costs.conversions.worth(name);
    if ('ok' in said) throw new Error(`${name}: ${said.says}`);
    const answer = await office.worthWindow({ id: documents.get(name)!.id });
    expect(answer.ok, answer.message).toBe(true);
    const own = new Map([...answer.data.out, ...answer.data.in].map((line: Record<string, any>) => [line.line, line]));
    expect([name, inWords(answer.data.went_out), said.lines.map(({ line }) => [line, own.get(line)?.item, cents((inWords(own.get(line)?.value) ?? 0) + (inWords(own.get(line)?.extra) ?? 0))]), 'not_known' in answer.data])
      .toEqual([name, Number(said.worth), said.lines.map(({ line, item, worth }) => [line, item, Math.abs(Number(worth))]), said.costNotKnown]);
    expect(own.size).toBe(lines.length);
  }
  const numbers = new Map((await room.rows('erp_conversion')).map((row) => [row.conversion_number, [...documents].find(([, { id }]) => id === row.id)?.[0]]));
  const report = await office.costsReport({ from_date: from, to_date: day(new Date()) });
  expect(report.ok, report.message).toBe(true);
  const said = model.costs.conversions.report({ from, through: day(new Date()) });
  if ('ok' in said) throw new Error(said.says);
  const inOrder = (rows: unknown[][]) => rows.map((row) => JSON.stringify(row)).sort();
  const listed = (rows: Record<string, unknown>[]) => inOrder(rows.map((row) => [numbers.get(row.conversion as string), row.line, day(row.date), row.item, Number(row.quantity), amount(row.worth_before), Number(row.came_in_at), amount(row.times_before)]));
  // The second table does not say whether an item had no cost or one of zero.
  const there = (rows: typeof said.compared.lines) => inOrder(rows.map((row) => [row.conversion, row.line, row.date, row.item, Number(row.quantity), Number(row.before) ? Number(row.before) : null, Number(row.cameInAt), amount(row.times)]));
  expect(listed(report.data.compared)).toEqual(there(said.compared.lines));
  expect(listed(report.data.others)).toEqual(there(said.without.lines));
  expect(Number(report.data.not_valued ?? 0)).toBe(said.notValued);
};

/** For `tellStories` and `tellMakingStories`: a story that has conversions too. */
export const withConversions = (orders: Trade): Trade => ({
  ...orders,
  conversions: true,
  async prepare(room, ...more) {
    room.forgetBatches();
    await orders.prepare(room, ...more);
  },
  async same(stage, model) {
    await expectSameConversions(stage, model);
    await orders.same(stage, model);
  },
});
export const conversionCosts = (costs: Costs): Costs => ({
  ...costs,
  async valued(stage, model) {
    await costs.valued(stage, model);
    await expectSameWorth(stage, model);
  },
});
