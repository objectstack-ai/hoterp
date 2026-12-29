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
  /** The supplier or the customer. */
  partner?: string | null;
}
export interface QualityBooks {
  /** Everything on hand by warehouse and batch, as the app shows it. `usable` is *usable here*. */
  stock: { item: string; warehouse: string; batch: string | null; onHand: string; waiting: string; held: string; usable: string }[];
  /** `hold`: the one that sent it back. `sourceReversed`: *source reversed*. */
  inspections: (BookSubject & {
    id: string; kind?: string; status: string; hold: string | null; accepted: string | null; rejected: string | null; sourceReversed?: boolean;
    rows: { result: string | null; note: string | null; picture?: string | null }[];
  })[];
  /** `inspection`: the one that found them. `document` of a decision: what it posted, or the inspection that it made. */
  holds: (BookSubject & {
    id: string; status: string; left: string; inspection: string | null;
    /** *Not OK in the end*. */
    notOk?: string;
    pictures?: string[];
    /** `broughtBack`: the returns of materials that brought back what a *Rework* gave out, and what each took off it. */
    decisions: { decision: string; quantity: string; document: string | null; takenBack: boolean; broughtBack?: { document: string; quantity: string }[] }[];
  })[];
  /** Posted, reversed and reversing documents of every kind and the reports. `made`: the good pieces, for the report of an operation that is inspected. */
  documents: {
    id: string; status: string; made?: string;
    /** Of the report of work done outside: who did it. `null` for the other reports. */
    supplier?: string | null;
    /** Of a return: the receipt or delivery whose lines it `returns`. */
    of?: string;
    lines: { line: number; hold?: string; returns?: number; baseQuantity: string }[];
  }[];
  /** *How good a supplier is*, the months added up. */
  suppliers?: { supplier: string | null; item: string; inspected: string; notOk: string }[];
}

const number = (value: string) => parseDecimal(value)!;
const sum = (values: string[]) => values.reduce((total, value) => total + number(value), 0n);
const POSTS = ['Scrap', 'Return to Supplier', 'Rework'];

/** What does not hold, in words. Empty when all is well. */
export function brokenInQuality({ stock, inspections, holds, documents, suppliers }: QualityBooks): string[] {
  const found: string[] = [];
  const say = (holdsTrue: boolean, what: string) => {
    if (!holdsTrue) found.push(what);
  };
  const same = (what: string, shown: string, expected: bigint) => say(number(shown) === expected, `${what} is ${shown}, and should be ${formatDecimal(expected)}`);
  const isUnfinished = ({ status }: { status: string }) => status === 'open' || status === 'in progress';
  const documentOf = (id: string) => documents.find((one) => one.id === id);
  const notOkOf = ({ quantity, decisions }: QualityBooks['holds'][number]) => number(quantity) - sum(decisions.filter(({ decision }) => decision === 'Good after All').map((one) => one.quantity));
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
    // Rule 202: pieces that came back from a supplier name it.
    const from = one.isGoods ? undefined : documentOf(one.source!.document)?.supplier;
    if (from !== undefined && one.partner !== undefined) say(one.partner === from, `${one.id} names ${one.partner}, and ${one.source!.document} came from ${from}`);
    // Rules 211 and 216.
    if (isUnfinished(one)) say(isLive(one), `${one.id} waits and ${one.source?.document} is not in force`);
    if (one.status === 'cancelled') say(!isLive(one), `${one.id} is cancelled and ${one.source?.document} is in force`);
  }

  for (const hold of holds) {
    // Rule 219.
    if (hold.notOk !== undefined) same(`not OK in the end of ${hold.id}`, hold.notOk, notOkOf(hold));
    const from = inspections.find(({ id }) => id === hold.inspection);
    if (from) say(hold.partner === from.partner, `${hold.id} names ${hold.partner}, and ${from.id} names ${from.partner}`);
    // Rule 207: in the order of the rows, and before those given to Finish.
    const taken = from?.rows.flatMap(({ result, picture }) => (result === 'not OK' && picture ? [picture] : [])) ?? [];
    if (hold.pictures) say(taken.every((picture, index) => hold.pictures![index] === picture), `${hold.id} has the pictures ${hold.pictures.join(', ')}, and its rows ${taken.join(', ')}`);
    // Rule 213.
    const inForce = hold.decisions.filter(({ takenBack }) => !takenBack);
    const status = hold.status === 'cancelled' ? 'cancelled' : hold.left === '0' ? 'decided' : 'open';
    same(`left of ${hold.id}`, hold.left, status === 'cancelled' ? 0n : number(hold.quantity) - sum(inForce.map(({ quantity }) => quantity)));
    say(!hold.left.startsWith('-') && hold.status === status, `${hold.id} is ${hold.status} with ${hold.left} left`);
    say((hold.status === 'cancelled') === !isLive(hold), `${hold.id} is ${hold.status}, and ${hold.source?.document} is ${isLive(hold) ? '' : 'not '}in force`);
    const again = hold.decisions.filter(({ decision }) => decision === 'Inspect Again');
    same(`what goes back to be inspected from ${hold.id}`, formatDecimal(sum(inspections.filter((one) => one.hold === hold.id).map(({ quantity }) => quantity))), sum(again.map(({ quantity }) => quantity)));
    // Rule 214: a document and its decision are in force together, but for a *Rework* that came back whole: its issue stays posted.
    for (const { decision, quantity, document, takenBack, broughtBack = [] } of hold.decisions) {
      if (!POSTS.includes(decision) || !hold.isGoods) continue;
      const its = documentOf(document ?? '');
      const wanted = takenBack && broughtBack.length === 0 ? 'reversed' : 'posted';
      const gaveOut = number(quantity) + sum(broughtBack.map((one) => one.quantity));
      say(its?.status === wanted, `${decision} of ${hold.id} is ${takenBack ? 'taken back' : 'in force'}, and ${document} is ${its?.status ?? 'gone'}`);
      say(its?.lines.some((line) => line.hold === hold.id && number(line.baseQuantity) === gaveOut) ?? false, `${document} did not take ${formatDecimal(gaveOut)} of ${hold.id}`);
      if (broughtBack.length > 0) say(takenBack === (quantity === '0'), `${decision} of ${hold.id} has ${quantity} left and is ${takenBack ? '' : 'not '}taken back`);
      for (const back of broughtBack) say(documentOf(back.document)?.status === 'posted', `${back.document} brought back ${back.quantity} of ${hold.id} and is not in force`);
    }
  }
  for (const { id, status, lines, made } of documents) {
    for (const { hold, baseQuantity } of lines) {
      if (hold === undefined || status !== 'posted') continue;
      say(holds.some((one) => one.id === hold && one.decisions.some(({ document, takenBack, broughtBack = [] }) => (document === id && (!takenBack || broughtBack.length > 0)) || broughtBack.some((back) => back.document === id))), `${id} took ${baseQuantity} of ${hold}, which has no such decision`);
    }
    // Rule 214: a return takes all that it brings to a hold off the decisions.
    for (const hold of holds) {
      const off = hold.decisions.flatMap(({ broughtBack = [] }) => broughtBack).filter(({ document }) => document === id);
      if (off.length > 0) same(`what ${id} brought back to ${hold.id}`, formatDecimal(sum(lines.filter((line) => line.hold === hold.id).map(({ baseQuantity }) => baseQuantity))), sum(off.map(({ quantity }) => quantity)));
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
    const cameBack = holds.filter(isIts).flatMap(({ decisions }) => decisions).flatMap(({ broughtBack = [] }) => broughtBack);
    const left = number(documentOf(id)!.lines.find((one) => one.line === line)!.baseQuantity) - sum(back.map(({ baseQuantity }) => baseQuantity));
    const kept = sum(ofReceipts.filter(isIts).map(({ quantity }) => quantity));
    say(kept <= left + sum([...givenBack, ...cameBack].map(({ quantity }) => quantity)), `${formatDecimal(kept)} of ${id} line ${line} wait or are held, and ${formatDecimal(left)} are left of it`);
  }
  // Rule 219: what a supplier brought and what it made, first inspections only.
  if (suppliers) {
    const counted = inspections.filter((one) => one.status === 'done' && one.hold === null && !one.sourceReversed && (one.kind === 'received' || (one.kind === 'made' && one.partner !== null)));
    const rowOf = (supplier: string | null | undefined, item: string) => JSON.stringify([supplier, item]);
    for (const row of new Set([...counted.map((one) => rowOf(one.partner, one.item)), ...suppliers.map((one) => rowOf(one.supplier, one.item))])) {
      const its = counted.filter((one) => rowOf(one.partner, one.item) === row);
      const shown = suppliers.filter((one) => rowOf(one.supplier, one.item) === row);
      same(`inspected of ${row}`, formatDecimal(sum(shown.map(({ inspected }) => inspected))), sum(its.map(({ quantity }) => quantity)));
      const notOk = holds.filter(({ inspection }) => its.some(({ id }) => id === inspection)).map(notOkOf);
      same(`not OK in the end of ${row}`, formatDecimal(sum(shown.map((one) => one.notOk))), notOk.reduce((all, one) => all + one, 0n));
    }
  }
  return found;
}

/** The shelves of a warehouse together (rule 384). `shelves-holds.ts` looks at each. */
const byWarehouse = (rows: (QualityBooks['stock'][number] & { shelf?: string })[]): QualityBooks['stock'] => {
  const all = new Map<string, QualityBooks['stock'][number]>();
  for (const { shelf: _, ...row } of rows) {
    const key = JSON.stringify([row.item, row.warehouse, row.batch]);
    const { onHand, waiting, held, usable } = all.get(key) ?? { onHand: '0', waiting: '0', held: '0', usable: '0' };
    const add = (one: string, other: string) => formatDecimal(number(one) + number(other));
    all.set(key, { ...row, onHand: add(onHand, row.onHand), waiting: add(waiting, row.waiting), held: add(held, row.held), usable: add(usable, row.usable) });
  }
  return [...all.values()];
};
export function qualityBooksOf(model: Model): QualityBooks {
  const { quality, making } = model;
  type Line = { line?: number; hold?: string; returns?: number; baseQuantity?: string };
  const linesOf = (lines: Line[]) => lines.flatMap(({ line, hold, returns, baseQuantity }) => (
    baseQuantity === undefined ? [] : [{ line: line!, baseQuantity, ...(hold === undefined ? {} : { hold }), ...(returns === undefined ? {} : { returns }) }]
  ));
  const isNoDraft = ({ status }: { status: string }) => status !== 'draft';
  const inspections = quality.inspections().map((id) => quality.inspection(id));
  const ofReports = new Set(inspections.filter(({ isGoods }) => !isGoods).map(({ source }) => source!.document));
  // The report of a receipt line is named after it.
  const suppliersOf = new Map(model.documents().map((id) => model.document(id)).flatMap(({ id, partner, lines }) => lines.map(({ line }) => [`${id}/${line}`, partner])));
  // What a line of a movement was in base units stands in the ledger.
  const ledger = model.ledger();
  return {
    stock: byWarehouse(model.inStock()),
    inspections,
    holds: quality.holds().map((id) => quality.hold(id)),
    suppliers: quality.bySupplier(),
    documents: [
      ...model.movements().map((id) => model.movement(id)).filter(isNoDraft).map(({ id, status, lines }) => (
        { id, status, lines: linesOf(lines.map((line) => ({ ...line, baseQuantity: ledger.find((row) => row.document === id && row.line === line.line)?.quantity.replace('-', '') }))) }
      )),
      ...model.documents().map((id) => model.document(id)).filter(isNoDraft).map(({ id, of, status, lines }) => ({ id, of, status, lines: linesOf(lines) })),
      ...making.issues().map((id) => making.issue(id)).filter(isNoDraft).map(({ id, status, lines }) => ({ id, status, lines: linesOf(lines) })),
      ...making.reports().map((id) => making.reportOf(id)).filter(isNoDraft).map(({ id, status, good }) => ({ id, status, lines: [], supplier: suppliersOf.get(id) ?? null, ...(ofReports.has(id) ? { made: good } : {}) })),
    ],
  };
}
