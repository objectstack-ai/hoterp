import assert from 'node:assert/strict';
import { vi } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { ordering } from '../outside/ordering';
import { receiving } from '../outside/receiving';
import { shop as outsideShop } from '../outside/shop';
import type { openShop } from '../quality/workshop/shop';
import type { Rejected } from '../quality/acts';

type Row = Record<string, any>;
type Room = Awaited<ReturnType<typeof openShop>>;
const [PANEL, HANDLE, LEG, DESK, GLUE] = ['BRD-WAL-18', 'HDL-160', 'LEG-720', 'DSK-140', 'GLU-CONT'];
const [MILL, TRUSTED, FITTINGS, ADHESIVES] = ['S-1001', 'S-1002', 'S-1004', 'S-1006'];

/** What quality needs on top of its own shop to buy, and to write a bill of materials. */
export const openCompany = (room: Room) => {
  const outside = { ...room, ...outsideShop(room as never) };
  return { ...outside, ...ordering(outside as never), ...receiving(outside as never) };
};
export type Company = ReturnType<typeof openCompany>;

/**
 * Two months of inspections at Maple Lane Furniture, beside the story of maple-lane.ts: docs/stages/06-quality/design.md, *Demo data*. It is done with the buttons, by the people whose work it
 * is, on the demo company as it is without it, and what they wrote is saved as src/data/quality/saved.json.
 *
 * A desk of walnut is new. Its panels come from the mill, whose panels are inspected, and once from the supplier who is trusted. Each decision about goods that are not OK is there once at least:
 * panels go back, some of them for others that have not come yet, and some are used as they are; a desk is made firm and inspected again; two are scrapped and made again; one that a customer sent
 * back is taken apart and passes. A batch of glue is blocked after ten desks were made with it. In the last days something of every kind waits.
 */
export const playInspections = async (company: Company) => {
  const { good, press, idOf, inspections, held, rows, call } = company;
  const midnight = Date.parse(new Date().toISOString().slice(0, 10));
  /** From here on it is this time on the day so many days ago. */
  let now = midnight - 60 * 86_400_000;
  vi.useFakeTimers({ toFake: ['Date'], now });
  const at = (ago: number, time: string) => {
    const [hours, minutes] = time.split(':').map(Number);
    const moment = midnight - ago * 86_400_000 + (hours! * 60 + minutes!) * 60_000;
    assert.ok(moment > now, `${ago} days ago at ${time} comes after what stands before it`);
    now = moment;
    vi.setSystemTime(moment);
  };
  const later = (minutes: number) => vi.setSystemTime(now += minutes * 60_000);
  const WORKSHOP = idOf('WORKSHOP');
  const device = idOf('CAL-1');

  /** What waits of the goods that came with a document. */
  const waiting = async (source_record: string) => (await rows('erp_inspection', { source_record, status: 'open' }))[0]!.id as string;
  /** Bought without an order. Answers the inspection, when there is one. */
  const came = async (supplier: string, paper: string, item: string, quantity: number, unit_cost: number, batch?: string) => {
    const { id } = await company.receive('WORKSHOP', [{ item, quantity, unit_cost, ...(batch ? { batch } : {}) }], { supplier: idOf(supplier), party_document_number: paper });
    return (await rows('erp_inspection', { source_record: id }))[0]?.id as string;
  };
  const glue = async (batch: string, theirs: string, madeAgo: number) => {
    const day = (ago: number) => new Date(midnight - ago * 86_400_000).toISOString().slice(0, 10);
    company.know(batch, (await company.create('masterData', 'erp_batch', { item: idOf(GLUE), batch_number: batch, supplier_batch_number: theirs, made_on: day(madeAgo), expires_on: day(madeAgo - 365) })).id);
  };
  const stand = (inspection: string, where_they_stand: string) => good(call('inspector', 'PATCH', `/data/erp_inspection/${inspection}`, { where_they_stand }));
  type Found = Record<string, Row | Row[]>;
  /** What was seen and measured, by what the plan says. What is not named is OK, and a measured one has a list. */
  const fill = async (inspection: string, found: Found, only = Infinity) => {
    for (const { id, what, kind, piece, device_needed, lowest, highest } of (await company.checksOf('erp_inspection', inspection)).slice(0, only)) {
      const said = found[what];
      const one = Array.isArray(said) ? said[piece - 1] : said;
      const right = kind === 'measured' ? { value: (Number(lowest) + Number(highest)) / 2 } : { result: 'ok' };
      await good(inspections.fill(id, { ...(one ?? right), ...(device_needed ? { device } : {}) }));
    }
  };
  /** Start, the results, and Finish. Answers the hold, when something was rejected. */
  const inspected = async (inspection: string, found: Found = {}, rejected: Rejected = {}) => {
    await good(inspections.start(inspection));
    later(5);
    await fill(inspection, found);
    later(15);
    return (await good(inspections.finish(inspection, rejected))).hold_id as string;
  };
  /** Values of a measured check, for each piece. */
  const measured = (...values: number[]) => values.map((value) => ({ value }));
  const decide = (hold: string, decision: Parameters<typeof held.decide>[1], quantity?: number, params: Row = {}) => good(held.decide(hold, decision, quantity, params));
  const learned = (hold: string, cause: string, what_we_change: string) => good(call('qualityManager', 'PATCH', `/data/erp_hold/${hold}`, { cause, what_we_change }));
  const workOrder = async (quantity: number, start: number, due: number, note: string, more: Row = {}) => {
    const day = (days: number) => new Date(midnight + days * 86_400_000).toISOString().slice(0, 10);
    const { id } = await company.create('production', 'erp_work_order', {
      product: idOf(DESK), quantity, start_on: day(start), due_on: day(due), note, material_warehouse: WORKSHOP, product_warehouse: WORKSHOP, reserve_stock: 'by_hand', ...more,
    });
    return id as string;
  };
  /** Assembled, and its inspection. */
  const assembled = async (order: string, quantity: number, minutes: number, operation = 20) => {
    await company.did(order, operation, quantity, 0, { minutes });
    return (await company.lookedAt(order, operation)).find(({ status }) => status === 'open')!.id;
  };
  /** The glue for the edges, whose batch whoever hands it out writes down. */
  const glued = async (order: string, batch: string, quantity: number) => {
    const { id } = await company.create('clerk', 'erp_material_issue', { kind: 'issue', work_order: order, warehouse: WORKSHOP, issue_date: new Date(now).toISOString().slice(0, 10) });
    await company.create('clerk', 'erp_material_issue_line', { material_issue: id, item: idOf(GLUE), batch: idOf(batch), quantity });
    await good(press('erp_material_issue', 'erp_post_material_issue', id, 'clerk'));
    return id;
  };
  const moved = (type: 'issue' | 'receipt', reason: string, customer: string, warehouse: string, quantity: number, note: string) =>
    company.moved({ type, reason, customer: idOf(customer), [type === 'issue' ? 'from' : 'to']: warehouse, note, lines: [{ item: DESK, quantity }] }, 'clerk');

  at(58, '09:10');
  const bill = await company.bill(DESK, [
    { operation_number: 10, name: 'Cut and edge', work_center: idOf('SAW'), setup_minutes: 15, minutes: 25, reported: true, instructions: 'Book-match the two halves of the front.' },
    { operation_number: 20, name: 'Assemble', work_center: idOf('BENCH'), setup_minutes: 5, minutes: 30, reported: true },
  ], [[PANEL, 1, 'when_reported', 10], [LEG, 4, 'when_reported', 20], [HANDLE, 2, 'when_reported', 20], [GLUE, 0.4, 'by_hand', 20]]);
  await good(company.activate(bill.id));

  // The first series.
  at(55, '08:20');
  const first = await came(MILL, 'NW-20644', PANEL, 12, 128);
  at(55, '09:30');
  await inspected(first, { Thickness: measured(18.02, 17.96, 18.05) });
  at(54, '10:00');
  const handles = await came(FITTINGS, 'AF-5402', HANDLE, 50, 4.6);
  await came(FITTINGS, 'AF-5402', LEG, 120, 9.8);
  at(54, '13:15');
  await good(inspections.accept([handles]));
  at(52, '08:45');
  await glue('CA-88', 'OA-61088', 60);
  const goodGlue = await came(ADHESIVES, 'OA-7712', GLUE, 9.75, 12.15, 'CA-88');
  at(52, '09:20');
  await good(inspections.accept([goodGlue]));
  at(48, '08:30');
  const second = await came(MILL, 'NW-20702', PANEL, 14, 128);
  at(48, '10:10');
  const scratched = await inspected(second, { Surface: { result: 'not_ok', note: 'Two have a deep scratch across the grain.' }, Thickness: measured(17.98, 18.01, 18.04) },
    { rejected: 2, reason: 'material', what_is_wrong: 'A deep scratch across the grain, about 40 cm long. It cannot be sanded out.' });
  at(47, '08:15');
  const series = await workOrder(8, -47, -39, 'The first series of the walnut desk.');
  await good(company.release(series));
  at(47, '11:00');
  const back = await decide(scratched, 'back');
  at(46, '09:00');
  await good(press('erp_stock_movement', 'erp_post_movement', back.id, 'manager'));
  at(46, '15:40');
  await company.did(series, 10, 8, 0, { minutes: 220 });
  at(45, '08:10');
  await glued(series, 'CA-88', 3.2);
  at(44, '14:10');
  await inspected(await assembled(series, 4, 130), { Height: measured(740.1, 739.8) });
  at(41, '14:30');
  const loose = await inspected(await assembled(series, 4, 125), { 'Legs and joints are firm': { result: 'not_ok', note: 'The left leg at the back of one desk moves.' } },
    { rejected: 1, reason: 'work', what_is_wrong: 'The left leg at the back moves: its screws were not tightened.' });
  at(40, '08:40');
  await decide(loose, 'again', undefined, { note: 'Tightened and glued at the bench.' });
  at(40, '09:30');
  await inspected((await rows('erp_inspection', { hold: loose }))[0]!.id);
  await good(press('erp_work_order', 'erp_finish_work_order', series, 'production'));
  at(40, '11:00');
  const pale = await came(FITTINGS, 'AF-5467', HANDLE, 40, 4.6);
  at(40, '13:20');
  const wrong = await inspected(pale, {}, { rejected: 6, reason: 'wrong_goods', what_is_wrong: 'One bag has handles of 128 mm.' });
  at(39, '09:15');
  await moved('issue', 'sale', 'C-2001', 'WORKSHOP', 4, 'For a show room.');
  at(39, '10:00');
  const theirs = await decide(wrong, 'back');
  at(38, '09:00');
  await good(press('erp_stock_movement', 'erp_post_movement', theirs.id, 'manager'));
  assert.equal(await came(TRUSTED, 'LP-3318', PANEL, 6, 134), undefined, 'a trusted supplier is not inspected');
  at(36, '14:00');
  await moved('issue', 'sale', 'C-2003', 'WORKSHOP', 3, 'For the reading room.');

  // The second series.
  at(34, '08:25');
  const third = await came(MILL, 'NW-20790', PANEL, 12, 128);
  at(34, '09:40');
  const small = await inspected(third, { Surface: { result: 'not_ok', note: 'Small dents at the short edge of three.' }, Thickness: measured(18.06, 18.11, 18.03) },
    { rejected: 3, reason: 'damaged_on_the_way', what_is_wrong: 'Small dents at the short edge, up to 2 cm deep.' });
  at(33, '08:30');
  await decide(small, 'use', undefined, { note: 'The desk is shorter than the panel, so the edge is cut off anyway.' });
  at(31, '10:20');
  await glue('CA-93', 'OA-61093', 40);
  const open = await came(ADHESIVES, 'OA-7790', GLUE, 7.8, 12.15, 'CA-93');
  at(31, '10:50');
  const dry = await inspected(open, {}, { rejected: 1.3, reason: 'material', what_is_wrong: 'The seal of two bottles is broken, and the glue at the top is dry.' });
  at(31, '11:30');
  await decide(dry, 'scrap', undefined, { note: 'Not worth sending back.' });
  at(30, '08:30');
  const next = await workOrder(10, -30, -20, 'The second series.');
  await good(company.release(next));
  at(29, '15:30');
  await company.did(next, 10, 10, 0, { minutes: 265 });
  at(28, '08:10');
  await glued(next, 'CA-93', 4);
  at(27, '15:10');
  const split = await inspected(await assembled(next, 6, 190), { 'Legs and joints are firm': { result: 'not_ok', note: 'The top of two is split at the screws.' }, Height: measured(740.3, 740) },
    { rejected: 2, reason: 'work', what_is_wrong: 'The top is split where the legs are screwed on.' });
  at(26, '08:20');
  await decide(split, 'scrap', undefined, { note: 'Made again.' });
  await learned(split, 'The holes were not drilled first.', 'A drilling jig for the legs hangs at the bench, and the instructions name it.');
  at(26, '11:40');
  await company.did(next, 10, 2, 0, { minutes: 65 });
  later(10);
  await glued(next, 'CA-93', 0.8);
  at(25, '15:00');
  await inspected(await assembled(next, 6, 185), { Height: measured(739.9, 740.2) });
  await good(press('erp_work_order', 'erp_finish_work_order', next, 'production'));

  // Two came back, and one of them is taken apart.
  at(24, '10:30');
  const sentBack = await moved('receipt', 'returned_by_customer', 'C-2001', 'RETURNS', 2, 'The show room has closed.');
  at(24, '11:15');
  const shaky = await inspected(await waiting(sentBack.id), { 'Legs and joints are firm': { result: 'not_ok', note: 'One leg was torn out when it was carried.' } },
    { rejected: 1, reason: 'damaged_on_the_way', what_is_wrong: 'One leg was torn out. The top is whole.' });
  at(23, '08:30');
  const repair = await workOrder(1, -23, -18, 'Takes one apart that came back, and makes it firm again.', { bill: null });
  await company.create('production', 'erp_work_order_operation', { work_order: repair, operation_number: 10, name: 'Take apart and assemble', work_center: idOf('BENCH'), minutes: 60, reported: true });
  await company.create('production', 'erp_work_order_material', { work_order: repair, item: idOf(DESK), base_quantity: 1, how_taken: 'by_hand' });
  await good(company.release(repair));
  at(23, '09:00');
  const issue = await good(press('erp_hold', 'erp_held_goods_rework', shaky, 'qualityManager', { work_order: repair }));
  at(23, '09:40');
  await good(press('erp_material_issue', 'erp_post_material_issue', issue.id, 'clerk'));
  at(21, '11:00');
  await inspected(await assembled(repair, 1, 75, 10), { Height: measured(740.1) });
  await good(press('erp_work_order', 'erp_finish_work_order', repair, 'production'));

  // A receipt that was entered with two panels too many, and once more as it was.
  at(21, '14:00');
  const ordered = await company.confirmedPurchase(MILL, [{ item: PANEL, quantity: 12, unit: UNITS.piece, price: 128, warehouse: WORKSHOP }]);
  const [line] = ordered.lines;
  at(20, '08:15');
  const tooMany = await company.receiveWork([{ for: line!, good: 12 }], { from: MILL, warehouse: 'WORKSHOP' });
  at(20, '08:50');
  await company.reverseReceipt(tooMany.id);
  later(10);
  const right = await company.receiveWork([{ for: line!, good: 10 }], { from: MILL, warehouse: 'WORKSHOP' });
  at(20, '10:00');
  await inspected(await waiting(right.id), { Thickness: measured(17.93, 17.97, 18) });
  at(19, '08:30');
  const rest = await company.receiveWork([{ for: line!, good: 2 }], { from: MILL, warehouse: 'WORKSHOP' });
  at(19, '09:00');
  await inspected(await waiting(rest.id), { Thickness: measured(18.02, 18) });

  at(18, '13:30');
  const damp = await good(inspections.inspect((await company.at(PANEL, 'WORKSHOP')).id, 5, 'Panels, Surface and Thickness'));
  await stand(damp.id, 'Rack 4, by the outer wall');
  at(18, '14:10');
  await inspected(damp.id, { Thickness: measured(18.12, 18.16, 18.09) });
  at(16, '09:50');
  const black = await came(FITTINGS, 'AF-5588', HANDLE, 60, 4.6);
  at(16, '11:00');
  const shiny = await inspected(black, {}, { rejected: 3, reason: 'other', what_is_wrong: 'They look lighter than the sample.' });
  at(15, '09:00');
  await decide(shiny, 'good', undefined, { note: 'They had a protective film on them.' });
  at(12, '08:40');
  await glue('CA-97', 'OA-61097', 25);
  const cure = await came(ADHESIVES, 'OA-7844', GLUE, 11.7, 12.15, 'CA-97');
  at(12, '09:10');
  await good(inspections.accept([cure]));
  at(10, '16:20');
  await good(held.hold(HANDLE, 2, { warehouse: 'WORKSHOP', reason: 'other', what_is_wrong: 'Bent. They lay under the pallet truck.' }));

  // Four go back, and four others are on their way.
  at(9, '08:20');
  const more = await company.confirmedPurchase(MILL, [{ item: PANEL, quantity: 14, unit: UNITS.piece, price: 128, warehouse: WORKSHOP, expected_on: new Date(midnight + 3 * 86_400_000).toISOString().slice(0, 10) }]);
  at(8, '08:30');
  const thick = await company.receiveWork([{ for: more.lines[0]!, good: 14 }], { from: MILL, warehouse: 'WORKSHOP' });
  at(8, '10:20');
  const tooThick = await inspected(await waiting(thick.id), { Thickness: [{ value: 18.05 }, { value: 18.31, note: 'Too thick. So are three others of the same pack.' }, { value: 18.08 }] },
    { rejected: 4, reason: 'material', what_is_wrong: 'Four panels of one pack are 18.3 mm thick. The edging does not cover them.' });
  at(7, '08:45');
  const swap = await decide(tooThick, 'back', undefined, { replacement: true, note: 'They send four others.' });
  at(7, '13:30');
  await good(company.postReceipt(swap.id));
  at(6, '15:00');
  await good(press('erp_batch', 'erp_block_batch', idOf('CA-93'), 'qualityManager', { why: 'The edges of two walnut desks came loose. The supplier is testing a sample of this batch.' }));

  // What waits now.
  at(5, '08:30');
  const running = await workOrder(6, -5, 3, 'The third series.');
  await good(company.release(running));
  at(4, '09:00');
  await stand(await came(FITTINGS, 'AF-5630', HANDLE, 40, 4.6), 'Goods in, shelf 1');
  at(4, '15:20');
  await company.did(running, 10, 6, 0, { minutes: 165 });
  later(10);
  const tooMuch = await glued(running, 'CA-97', 2.4);
  at(3, '11:10');
  const oneBack = await moved('receipt', 'returned_by_customer', 'C-2003', 'RETURNS', 1, 'It does not fit through the door of the reading room.');
  await stand(await waiting(oneBack.id), 'By the door of the returns');
  at(2, '08:20');
  const begun = await came(MILL, 'NW-20931', PANEL, 18, 128);
  await stand(begun, 'Goods in, rack 2');
  at(2, '15:30');
  await good(inspections.start(begun));
  await fill(begun, { Thickness: measured(18.01) }, 2);
  at(1, '08:10');
  const large = await came(MILL, 'NW-20940', PANEL, 20, 128);
  await stand(large, 'Goods in, rack 3');
  at(1, '08:40');
  // Eight are needed today.
  const part = await good(inspections.split(large, 8));
  at(1, '09:00');
  await inspected(part.id, { Surface: { result: 'not_ok', note: 'A stain on one.' }, Thickness: measured(17.99, 18.03, 18.02) }, { rejected: 1, reason: 'material', what_is_wrong: 'A dark stain, as large as a hand. It may be oil.' });
  at(1, '10:00');
  await glue('CA-99', 'OA-61099', 12);
  await stand(await came(ADHESIVES, 'OA-7901', GLUE, 6.5, 12.15, 'CA-99'), 'Cabinet for glue, bottom');
  at(1, '14:00');
  const last = await good(inspections.inspect((await company.at(DESK, 'WORKSHOP')).id, 2, 'Desks, After Assembly'));
  await stand(last.id, 'By the loading door');
  at(1, '15:45');
  await stand(await assembled(running, 3, 95), 'Bench 1');
  // The can was still a third full. The draft waits for the clerk to weigh it.
  at(1, '16:10');
  await good(press('erp_material_issue', 'erp_correct_material_issue', tooMuch, 'manager'));
  at(0, '00:01'); // whoever reads it reads it today
};
