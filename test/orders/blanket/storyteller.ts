import { expect } from 'vitest';
import type { LineRef } from '../../oracle/trade';
import type { Model } from '../../oracle/model';
import { refusedWith, type Acts, type Stage, type Trade } from '../../movements/storyteller';
import * as blanket from '../../../src/actions/blanket-orders.action';
import { knowOrder, NOT_THEIRS, ordersTold, saveLines, saveOrder, trade } from '../storyteller';

type Side = 'sales' | 'purchase';
/** The blanket orders of the story in the app, in the order in which they were made. */
const told = new Map<string, { id: string; side: Side }>();
const objectOf = (side: Side) => `erp_blanket_${side}_order` as const;
const linesOf = async ({ room }: Stage, name: string) => {
  const { id, side } = told.get(name)!;
  return (await room.rows(`${objectOf(side)}_line`, { [`blanket_${side}_order`]: id })).sort((a, b) => a.line_number - b.line_number);
};
const lineOf = async (stage: Stage, { order, line }: LineRef) => (await linesOf(stage, order)).find(({ line_number }) => line_number === line)!.id as string;
const day = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
const number = (value: unknown) => (value == null ? null : Number(value));

const codesOf = (...actions: { refusals?: object }[]) => [...actions.flatMap(({ refusals }) => Object.keys(refusals!)), ...NOT_THEIRS];
const button = (word: string, action: { refusals?: object }) => async ({ blanket: name, by }: { blanket: string; by: string }, { room }: Stage) => {
  const { id, side } = told.get(name)!;
  return refusedWith(await room.call(by as 'sales', 'POST', `/actions/${objectOf(side)}/erp_${word}_blanket_${side}_order/${id}`, { params: {} }), codesOf(action));
};

/** As `saveLines`, but the lines come from a file that changes those that are there and brings new ones. What a file leaves out stays. */
const importLines: typeof saveLines = async (stage, by, object, field, id, head, lines) => {
  const { room } = stage;
  const saved = await room.call(by as 'sales', 'PATCH', `/data/${object.replace(/_line$/, '')}/${id}`, head);
  if (!saved.ok) return saved;
  const [{ last_line_number: last }] = await room.rows(object.replace(/_line$/, ''), { id });
  let next = Number(last);
  const answer = await room.call(by as 'sales', 'POST', `/data/${object}/import`, {
    format: 'json', writeMode: 'upsert', matchFields: [field, 'line_number'], rows: lines.map(({ line, values }) => ({ [field]: id, line_number: line ?? ++next, ...values })),
  });
  expect(answer, JSON.stringify(answer.data)).toMatchObject({ ok: true, data: { errors: 0 } });
  return answer;
};

export const blanketActs: Acts = {
  async 'save blanket'({ blanket: { id: name, kind: side, partner, from, through, currency, warehouse, note, lines }, by }, stage) {
    const { room, unitOf } = stage;
    const object = objectOf(side);
    const old = told.get(name);
    const head = {
      [side === 'sales' ? 'customer' : 'supplier']: room.idOf(partner), ...(from && { valid_from: from }), ...(through && { valid_through: through }), ...(currency && { currency }),
      ...(warehouse && { warehouse: room.idOf(warehouse) }), ...(note === undefined ? {} : { note }),
    };
    const rows = lines.map(({ line, item, quantity, unit, price, discount }) => ({
      line,
      values: {
        item: room.idOf(item), quantity: Number(quantity), ...(unit && { unit: unitOf(unit) }), ...(price === undefined ? {} : { price: Number(price) }), ...(discount === undefined ? {} : { discount: Number(discount) }),
      },
    }));
    if (old) return saveLines(stage, by, `${object}_line`, `blanket_${side}_order`, old.id, head, rows);
    const made = await room.call(by as 'sales', 'POST', `/data/${object}`, head);
    if (!made.ok) return made;
    const id = (made.data.record ?? made.data).id as string;
    const saved = await saveLines(stage, by, `${object}_line`, `blanket_${side}_order`, id, null, rows);
    if (saved.ok) told.set(name, { id, side });
    else expect(await room.call(by as 'sales', 'DELETE', `/data/${object}/${id}`)).toMatchObject({ ok: true });
    return saved;
  },
  'confirm blanket': button('confirm', blanket.ConfirmBlanketSalesOrder),
  'reopen blanket': button('reopen', blanket.ReopenBlanketSalesOrder),
  'close blanket': button('close', blanket.CloseBlanketSalesOrder),
  'cancel blanket': button('cancel', blanket.CancelBlanketSalesOrder),
  async 'delete blanket'({ blanket: name, by }, { room }) {
    const { id, side } = told.get(name)!;
    const answer = await room.call(by as 'sales', 'DELETE', `/data/${objectOf(side)}/${id}`);
    if (answer.ok) told.delete(name);
    return answer;
  },
  async 'call off'({ what, as, quantity, by }, stage) {
    const { room } = stage;
    const [first] = what;
    const { id, side } = told.get(typeof first === 'string' ? first : first.order)!;
    const object = objectOf(side);
    const ticked = async () => (await Promise.all(what.map(async (one) => (typeof one === 'string' ? (await linesOf(stage, one)).map((row) => row.id as string) : [await lineOf(stage, one)])))).flat();
    const answer = what.length === 1 && typeof first === 'string'
      ? await room.call(by as 'sales', 'POST', `/actions/${object}/erp_call_off_blanket_${side}_order/${id}`, { params: {} })
      : await room.call(by as 'sales', 'POST', `/actions/${object}_line/erp_call_off_blanket_${side}_order_lines`, { params: { ...(quantity === undefined ? {} : { quantity: Number(quantity) }), _selectedIds: await ticked() } });
    // The app refuses where nothing comes out. The second calculation answers that it made nothing, unless somebody typed how much of a line that
    // has nothing left.
    if (answer.code === 'NOTHING_TO_CALL_OFF') return { ok: quantity === undefined || !answer.message?.startsWith('Nothing is left'), message: answer.message };
    if (answer.ok) {
      // The story names the drafts by the numbers of the blanket orders.
      const known = new Set([...ordersTold()].map(([, order]) => order.id));
      const place = new Map<string, number>();
      for (const [i, name] of [...told.keys()].entries()) for (const row of await linesOf(stage, name)) place.set(row.id, i);
      const lines = await room.rows(`erp_${side}_order_line`);
      const made = (await room.rows(`erp_${side}_order`)).filter((order) => !known.has(order.id))
        .map((order) => ({ id: order.id as string, at: place.get(lines.find((line) => line[`${side}_order`] === order.id)!.blanket_order_line)! }));
      made.sort((a, b) => a.at - b.at).forEach((order, i) => knowOrder(`${as}-${i + 1}`, side, order.id));
    }
    return refusedWith(answer, codesOf(blanket.CallOffBlanketSalesOrder, blanket.CallOffBlanketSalesOrderLines));
  },
  async 'save order from blanket'({ order, isImport, by }, stage) {
    const { room, unitOf } = stage;
    const changes = order.lines.some(({ line }) => line !== undefined);
    if (!isImport || changes)
      return saveOrder(order, by, stage, async ({ blanket: from }) => (from === undefined ? {} : { blanket_order_line: from && (await lineOf(stage, from)) }), isImport ? importLines : undefined);
    const saved = await saveOrder({ ...order, lines: [] }, by, stage);
    if (!saved.ok) return saved;
    const { id } = [...ordersTold()].find(([name]) => name === order.id)![1];
    const [{ order_number }] = await room.rows(`erp_${order.kind}_order`, { id });
    const rows = order.lines.map(({ item, quantity, unit, price, discount, warehouse }) => [order_number, item, quantity, unit && unitOf(unit), price, discount, warehouse].map((cell) => cell ?? '').join(','));
    const answer = await room.call(by as 'sales', 'POST', `/data/erp_${order.kind}_order_line/import`, {
      format: 'csv', csv: ['Order,Item,Quantity,Unit,Price,Discount,Warehouse', ...rows].join('\n'), mappingName: `erp_${order.kind}_order_line_spreadsheet`,
    });
    expect(answer, JSON.stringify(answer.data)).toMatchObject({ ok: true, data: { created: order.lines.length } });
    return answer;
  },
};

/** Every blanket order is the same here and in the second calculation, and so is what each line of an order takes from which. */
const sameBlankets = async (stage: Stage, model: Model) => {
  const { room, unitOf } = stage;
  const [inApp, inModel]: [Record<string, unknown>, Record<string, unknown>] = [{}, {}];
  const lineName = new Map<string, string>();
  for (const [name, { id, side }] of told) {
    const [row] = await room.rows(objectOf(side), { id });
    const lines = await linesOf(stage, name);
    for (const line of lines) lineName.set(line.id, `${name} ${line.line_number}`);
    inApp[name] = {
      partner: room.codeOf(row[side === 'sales' ? 'customer' : 'supplier']), from: day(row.valid_from), through: day(row.valid_through), currency: row.currency, status: row.status, revision: row.revision,
      lines: lines.map((line) => ({
        line: line.line_number, item: room.codeOf(line.item), quantity: Number(line.quantity), unit: line.unit, price: number(line.price), discount: Number(line.discount ?? 0),
        agreed: Number(line.agreed_quantity ?? 0), taken: Number(line.taken_quantity ?? 0), left: Number(line.left_quantity ?? 0),
      })),
    };
  }
  for (const name of model.blanket.orders()) {
    const { partner, from, through, currency, status, revision, lines } = model.blanket.order(name)!;
    inModel[name] = {
      partner, from, through, currency, status, revision,
      lines: lines.map(({ line, item, quantity, unit, price, discount, agreed, taken, left }) => ({
        line, item, quantity: Number(quantity), unit: unitOf(unit), price: number(price), discount: Number(discount), agreed: Number(agreed), taken: Number(taken), left: Number(left),
      })),
    };
  }
  const nameOf = new Map([...ordersTold()].map(([name, { id }]) => [id, name]));
  const links: [Record<string, unknown>, Record<string, unknown>] = [{}, {}];
  for (const side of ['sales', 'purchase'] as const)
    for (const line of await room.rows(`erp_${side}_order_line`))
      if (line.blanket_order_line) links[0][`${nameOf.get(line[`${side}_order`])} ${line.line_number}`] = { from: lineName.get(line.blanket_order_line), takes: Number(line.takes_quantity ?? 0) };
  for (const name of model.orders())
    for (const { line, blanket: from, takes } of model.order(name).lines) if (from) links[1][`${name} ${line}`] = { from: `${from.order} ${from.line}`, takes: Number(takes) };
  expect({ blankets: inApp, links: links[0] }).toEqual({ blankets: inModel, links: links[1] });
};

/** For `tellStories`: a story with blanket orders on both sides. */
export const tradeWithBlankets = (switches: Parameters<typeof trade>[0] = {}): Trade => {
  const orders = trade(switches);
  return {
    ...orders, blankets: true,
    // The app refuses to save a blanket order without a period, the second calculation only to confirm it, and the design leaves it open.
    skip: (step) => (step.do === 'save blanket' && !told.has(step.blanket.id) && !(step.blanket.from && step.blanket.through))
      || ('blanket' in step && typeof step.blanket === 'string' && !told.has(step.blanket)),
    async prepare(...given) {
      told.clear();
      await orders.prepare(...given);
    },
    async same(stage, model) {
      await sameBlankets(stage, model);
      await orders.same(stage, model);
    },
  };
};
