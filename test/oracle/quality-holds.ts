/**
 * What must hold after every step of inspecting, from rules 203 to 216 of docs/stages/06-quality/design.md. Like `holds.ts` it looks
 * at plain data, which a test of the app fills in from its database and `qualityBooksOf` from the model.
 */
import { formatDecimal, parseDecimal } from './decimal';
import type { Model } from './model';

/** Goods in stock have a warehouse. Pieces have a work order and the `line` of an operation there. */
interface BookSubject {
  isGoods: boolean;
  /** What brought them: a posted document and its line, or a report with line 0. `null` when made by hand. */
  source: { document: string; line: number } | null;
  item: string; warehouse: string | null; batch: string | null; quantity: string;
}
export interface QualityBooks {
  /** Everything on hand by warehouse and batch, as the app shows it. `usable` is *usable here*. */
  stock: { item: string; warehouse: string; batch: string | null; onHand: string; waiting: string; held: string; usable: string }[];
  /** `hold`: the one that sent it back. */
  inspections: (BookSubject & {
    id: string; status: string; hold: string | null; accepted: string | null; rejected: string | null; rows: { result: string | null; note: string | null }[];
  })[];
  /** `inspection`: the one that found them. `document` of a decision: what it posted, or the inspection that it made. */
  holds: (BookSubject & {
    id: string; status: string; left: string; inspection: string | null;
    decisions: { decision: string; quantity: string; document: string | null; takenBack: boolean }[];
  })[];
  /** Posted, reversed and reversing documents of every kind and the reports. `made`: the good pieces, for the report of an operation that is inspected. */
  documents: {
    id: string; status: string; made?: string;
    /** Of a return: the receipt or delivery whose lines it `returns`. */
    of?: string;
    lines: { line: number; hold?: string; returns?: number; baseQuantity: string }[];
  }[];
}

const number = (value: string) => parseDecimal(value)!;
const sum = (values: string[]) => values.reduce((total, value) => total + number(value), 0n);
const POSTS = ['Scrap', 'Return to Supplier', 'Rework'];

/** What does not hold, in words. Empty when all is well. */
export function brokenInQuality({ stock, inspections, holds, documents }: QualityBooks): string[] {
  const found: string[] = [];
  const say = (holdsTrue: boolean, what: string) => {
    if (!holdsTrue) found.push(what);
  };
  const same = (what: string, shown: string, expected: bigint) => say(number(shown) === expected, `${what} is ${shown}, and should be ${formatDecimal(expected)}`);
  const isUnfinished = ({ status }: { status: string }) => status === 'open' || status === 'in progress';
  const documentOf = (id: string) => documents.find((one) => one.id === id);
  /** Whether what it came from is still in force. */
  const isLive = ({ source }: BookSubject) => source === null || documentOf(source.document)?.status === 'posted';

  // Rule 204.
  const place = ({ item, warehouse, batch }: Pick<BookSubject, 'item' | 'warehouse' | 'batch'>) => JSON.stringify([item, warehouse, batch]);
  const waiting = inspections.filter((one) => one.isGoods && isUnfinished(one));
  const held = holds.filter((one) => one.isGoods && one.left !== '0');
  for (const one of stock) {
    const where = `${one.item} ${one.batch ?? ''} in ${one.warehouse}`;
    same(`waiting of ${where}`, one.waiting, sum(waiting.filter((other) => place(other) === place(one)).map(({ quantity }) => quantity)));
    same(`held of ${where}`, one.held, sum(held.filter((other) => place(other) === place(one)).map(({ left }) => left)));
    same(`usable of ${where}`, one.usable, number(one.onHand) - number(one.waiting) - number(one.held));
    say(!one.usable.startsWith('-'), `${where}: ${one.onHand} are on hand, less than wait and are held`);
  }
  for (const one of [...waiting, ...held]) say(stock.some((other) => place(other) === place(one)), `${one.id} keeps goods that are not there`);

  for (const one of inspections) {
    // Rules 206 to 208.
    say(number(one.quantity) > 0n, `${one.id} is for ${one.quantity}`);
    if (one.status === 'done') {
      same(`accepted and rejected of ${one.id}`, one.quantity, sum([one.accepted!, one.rejected!]));
      say(one.rows.every(({ result, note }) => result !== 'not OK' || Boolean(note?.trim())), `${one.id} has a row that is not OK and does not say why`);
      say(one.rejected === one.quantity || one.rows.every(({ result }) => result !== null), `${one.id} is done and has empty rows`);
      say(one.rejected !== '0' || one.rows.every(({ result }) => result !== 'not OK'), `${one.id} rejected nothing and has a row that is not OK`);
      same(`what ${one.id} held`, one.rejected!, sum(holds.filter(({ inspection }) => inspection === one.id).map(({ quantity }) => quantity)));
    } else say(!holds.some(({ inspection }) => inspection === one.id), `${one.id} is ${one.status} and has a hold`);
    if (one.status === 'open') say(one.rows.length === 0, `${one.id} is open and has rows`);
    // Rules 211 and 216.
    if (isUnfinished(one)) say(isLive(one), `${one.id} waits and ${one.source?.document} is not in force`);
    if (one.status === 'cancelled') say(!isLive(one), `${one.id} is cancelled and ${one.source?.document} is in force`);
  }

  for (const hold of holds) {
    // Rule 213.
    const inForce = hold.decisions.filter(({ takenBack }) => !takenBack);
    const status = hold.status === 'cancelled' ? 'cancelled' : hold.left === '0' ? 'decided' : 'open';
    same(`left of ${hold.id}`, hold.left, status === 'cancelled' ? 0n : number(hold.quantity) - sum(inForce.map(({ quantity }) => quantity)));
    say(!hold.left.startsWith('-') && hold.status === status, `${hold.id} is ${hold.status} with ${hold.left} left`);
    say((hold.status === 'cancelled') === !isLive(hold), `${hold.id} is ${hold.status}, and ${hold.source?.document} is ${isLive(hold) ? '' : 'not '}in force`);
    const again = hold.decisions.filter(({ decision }) => decision === 'Inspect Again');
    same(`what goes back to be inspected from ${hold.id}`, formatDecimal(sum(inspections.filter((one) => one.hold === hold.id).map(({ quantity }) => quantity))), sum(again.map(({ quantity }) => quantity)));
    // Rule 214: a document and its decision are in force together.
    for (const { decision, quantity, document, takenBack } of hold.decisions) {
      if (!POSTS.includes(decision) || !hold.isGoods) continue;
      const its = documentOf(document ?? '');
      const wanted = takenBack ? 'reversed' : 'posted';
      say(its?.status === wanted, `${decision} of ${hold.id} is ${takenBack ? 'taken back' : 'in force'}, and ${document} is ${its?.status ?? 'gone'}`);
      say(its?.lines.some((line) => line.hold === hold.id && number(line.baseQuantity) === number(quantity)) ?? false, `${document} did not take ${quantity} of ${hold.id}`);
    }
  }
  for (const { id, status, lines, made } of documents) {
    for (const { hold, baseQuantity } of lines) {
      if (hold === undefined || status !== 'posted') continue;
      say(holds.some((one) => one.id === hold && one.decisions.some(({ document, takenBack }) => document === id && !takenBack)), `${id} took ${baseQuantity} of ${hold}, which has no such decision`);
    }
    // Rule 203: what one line brought is inspected whole, and once.
    const first = inspections.filter((one) => one.source?.document === id && one.hold === null);
    for (const line of new Set(first.map(({ source }) => source!.line))) {
      const brought = made ?? lines.find((one) => one.line === line)?.baseQuantity ?? '0';
      same(`inspected of ${id} line ${line}`, formatDecimal(sum(first.filter(({ source }) => source!.line === line).map(({ quantity }) => quantity))), number(brought));
    }
  }
  // Rule 213: what waits or is held of a receipt line is left of it, but for what a scrap or a rework gave back when others had gone in its place.
  const ofReceipts = [...waiting, ...held.map((one) => ({ ...one, quantity: one.left }))].filter(({ source }) => source !== null);
  for (const key of new Set(ofReceipts.map(({ source }) => JSON.stringify([source!.document, source!.line])))) {
    const [id, line] = JSON.parse(key) as [string, number];
    const isIts = ({ source }: BookSubject) => source?.document === id && source.line === line;
    const back = documents.filter(({ of, status }) => of === id && status === 'posted').flatMap(({ lines }) => lines).filter(({ returns }) => returns === line);
    if (back.length === 0) continue;
    const givenBack = holds.filter(isIts).flatMap(({ decisions }) => decisions).filter(({ decision, takenBack }) => takenBack && ['Scrap', 'Rework'].includes(decision));
    const left = number(documentOf(id)!.lines.find((one) => one.line === line)!.baseQuantity) - sum(back.map(({ baseQuantity }) => baseQuantity));
    const kept = sum(ofReceipts.filter(isIts).map(({ quantity }) => quantity));
    say(kept <= left + sum(givenBack.map(({ quantity }) => quantity)), `${formatDecimal(kept)} of ${id} line ${line} wait or are held, and ${formatDecimal(left)} are left of it`);
  }
  return found;
}

export function qualityBooksOf(model: Model): QualityBooks {
  const { quality, making } = model;
  type Line = { line?: number; hold?: string; returns?: number; baseQuantity?: string };
  const linesOf = (lines: Line[]) => lines.flatMap(({ line, hold, returns, baseQuantity }) => (
    baseQuantity === undefined ? [] : [{ line: line!, baseQuantity, ...(hold === undefined ? {} : { hold }), ...(returns === undefined ? {} : { returns }) }]
  ));
  const isNoDraft = ({ status }: { status: string }) => status !== 'draft';
  const inspections = quality.inspections().map((id) => quality.inspection(id));
  const ofReports = new Set(inspections.filter(({ isGoods }) => !isGoods).map(({ source }) => source!.document));
  // What a line of a movement was in base units stands in the ledger.
  const ledger = model.ledger();
  return {
    stock: model.inStock(),
    inspections,
    holds: quality.holds().map((id) => quality.hold(id)),
    documents: [
      ...model.movements().map((id) => model.movement(id)).filter(isNoDraft).map(({ id, status, lines }) => (
        { id, status, lines: linesOf(lines.map((line) => ({ ...line, baseQuantity: ledger.find((row) => row.document === id && row.line === line.line)?.quantity.replace('-', '') }))) }
      )),
      ...model.documents().map((id) => model.document(id)).filter(isNoDraft).map(({ id, of, status, lines }) => ({ id, of, status, lines: linesOf(lines) })),
      ...making.issues().map((id) => making.issue(id)).filter(isNoDraft).map(({ id, status, lines }) => ({ id, status, lines: linesOf(lines) })),
      ...making.reports().map((id) => making.reportOf(id)).filter(isNoDraft).map(({ id, status, good }) => ({ id, status, lines: [], ...(ofReports.has(id) ? { made: good } : {}) })),
    ],
  };
}
