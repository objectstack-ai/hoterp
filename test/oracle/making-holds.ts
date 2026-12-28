/**
 * What must hold after every step of making, from rules 105 to 120 and 124 to 126 of docs/stages/04/design.md. Like `holds.ts` it looks at plain
 * data, which a test of the app fills in from its database and `makingBooksOf` from the model.
 */
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import type { Model } from './model';
import type { ForRef } from './stock';

export interface MakingBooks {
  /** `revision` 0: never released. */
  orders: {
    id: string;
    product: string;
    status: string;
    revision: number;
    toMake: string;
    mayExceed: string;
    made: string;
    open: string;
    /** Part 4B: what the order is made for. */
    for?: ForRef | null;
    materials: {
      line: number; item: string; how: string; operation: number | null;
      required: string; issued: string; returned: string; taken: string; owed: string; stillNeeded: string;
      /** Part 4B. */
      reserved?: string;
    }[];
    /** `toInspect` and `held` where pieces are inspected. */
    operations: {
      line: number; number: number; reported: boolean; good: string; scrapped: string; minutesReported: number; ready: string; leftToDo: string; toInspect?: string; held?: string;
    }[];
  }[];
  /** Issues and returns. `material` and `baseQuantity` once they are posted. `hold`: whose goods a line took or brought back (rule 214 of docs/stages/06-quality/design.md). */
  issues: { id: string; kind: string; order: string; status: string; date: string; lines: { material?: number; item: string; batch?: string; baseQuantity?: string; hold?: string }[] }[];
  /** `operation` is the `line` of an operation, as its number can change. */
  reports: { id: string; order: string; operation: number; status: string; date: string; good: string; scrapped: string; minutes?: number }[];
  /** The ledger rows of reports and of their reversals. */
  rows: { document: string; item: string; line: number; quantity: string; reason: string }[];
  /** Good pieces that a decision on held ones has scrapped (rule 213), without what was taken back. `report` made them. */
  decidedScrap: { report: string; quantity: string }[];
  items: { code: string; decimals: number }[];
}

const number = (value: string) => parseDecimal(value)!;
const sum = (values: string[]) => values.reduce((total, value) => total + number(value), 0n);
const notBelowZero = (value: bigint) => (value > 0n ? value : 0n);

/** What does not hold, in words. Empty when all is well. */
export function brokenInMaking({ orders, issues, reports, rows, decidedScrap, items }: MakingBooks): string[] {
  const found: string[] = [];
  const stepOf = (item: string) => 10n ** BigInt(PLACES - items.find(({ code }) => code === item)!.decimals);
  for (const order of orders) {
    const same = (what: string, shown: string | number, expected: bigint | number) => {
      const wanted = typeof expected === 'bigint' ? formatDecimal(expected) : expected;
      if (shown !== wanted) found.push(`${order.id}: ${what} is ${shown}, and should be ${wanted}`);
    };
    const say = (holds: boolean, what: string) => {
      if (!holds) found.push(`${order.id}: ${what}`);
    };
    const live = order.status === 'released' || (order.status === 'draft' && order.revision > 0);
    const moved = issues.filter((one) => one.order === order.id && one.status === 'posted');
    const its = reports.filter((one) => one.order === order.id);
    const inForce = its.filter(({ status }) => status === 'posted');
    say((order.revision > 0 && order.status !== 'cancelled') || moved.length + inForce.length === 0, `has documents in force and is ${order.status}`);

    const steps = [...order.operations].sort((a, b) => a.number - b.number).filter(({ reported }, index, all) => reported || index === all.length - 1);
    for (const step of order.operations) {
      const mine = inForce.filter(({ operation }) => operation === step.line);
      const later = sum(decidedScrap.filter(({ report }) => mine.some(({ id }) => id === report)).map(({ quantity }) => quantity));
      same(`good of ${step.number}`, step.good, sum(mine.map(({ good }) => good)) - later);
      same(`scrapped of ${step.number}`, step.scrapped, sum(mine.map(({ scrapped }) => scrapped)) + later);
      same(`minutes of ${step.number}`, step.minutesReported, mine.reduce((total, { minutes = 0 }) => total + minutes, 0));
      if (mine.length > 0) say(steps.includes(step), `operation ${step.number} has reports and is not reported`);
    }
    const toMake = number(order.toMake);
    const processed = (index: number) => number(steps[index].good) + number(steps[index].scrapped);
    /** Rule 210: what waits and what is held is not given to the next operation. */
    const passedOn = ({ good, toInspect = '0', held = '0' }: (typeof steps)[number]) => number(good) - number(toInspect) - number(held);
    const scrappedFrom = (index: number) => sum(steps.slice(index).map(({ scrapped }) => scrapped));
    steps.forEach((step, index) => {
      const released = order.status === 'released';
      const leftToDo = notBelowZero(toMake + scrappedFrom(index + 1) - number(step.good));
      same(`left to do of ${step.number}`, step.leftToDo, released ? leftToDo : 0n);
      const ready = index === 0 ? leftToDo : passedOn(steps[index - 1]) - processed(index);
      same(`ready of ${step.number}`, step.ready, released ? ready : 0n);
      // The second half of rule 115 does not always hold: a reversed scrap is no longer made again.
      if (released && index > 0) say(ready >= 0n, `operation ${step.number} has processed more than it was given`);
    });
    const made = steps.length > 0 ? passedOn(steps.at(-1)!) : 0n;
    same('made', order.made, made);
    same('open', order.open, live ? notBelowZero(toMake - made) : 0n);
    const itsRows = rows.filter(({ document }) => its.some(({ id }) => id === document));
    same('what came into stock', formatDecimal(sum(itsRows.filter(({ reason }) => reason === 'made').map(({ quantity }) => quantity))), made);

    const link = order.for;
    if (link?.isMaterial) {
      const other = orders.find(({ id }) => id === link.order);
      say(other !== undefined && other.materials.some(({ line }) => line === link.line), `is made for line ${link.line} of ${link.order}, which is gone`);
      const passed = new Set([order.id]);
      for (let next = other; next; next = next.for?.isMaterial ? orders.find(({ id }) => id === next!.for!.order) : undefined) {
        say(next.id !== order.id, 'is made for a material of its own');
        if (passed.has(next.id)) break;
        passed.add(next.id);
      }
    }

    // Rule 113: through no day has more come back than had left. What was reversed never left or came back.
    const flows = [
      ...moved.flatMap(({ kind, date, lines }) => lines.map(({ item, batch = '', baseQuantity }) => ({ date, item, batch, out: kind === 'issue' ? number(baseQuantity!) : -number(baseQuantity!) }))),
      ...inForce.flatMap(({ id, date }) => itsRows.filter(({ document, reason }) => document === id && reason !== 'made').map(({ item, quantity }) => ({ date, item, batch: '', out: -number(quantity) }))),
    ];
    for (const { date, item, batch } of flows.filter(({ out }) => out < 0n)) {
      const out = flows.filter((one) => one.item === item && one.batch === batch && one.date <= date).reduce((total, one) => total + one.out, 0n);
      say(out >= 0n, `through ${date} ${formatDecimal(-out)} more ${item} ${batch} came back than had left`);
    }

    const takenRows = itsRows.filter(({ reason }) => reason !== 'made');
    for (const { line } of takenRows) say(order.materials.some((one) => one.line === line), `line ${line} was taken and is gone`);
    for (const material of order.materials) {
      const where = `${material.item} on line ${material.line}`;
      const byBatch = new Map<string, bigint>();
      const sums = { issue: 0n, return: 0n };
      const outByHold = new Map<string, { batch: string; out: bigint }>();
      for (const { kind, lines } of moved) {
        for (const { material: line, item, batch = '', baseQuantity, hold } of lines) {
          if (line !== material.line) continue;
          say(item === material.item, `${item} was booked on ${where}`);
          sums[kind as keyof typeof sums] += number(baseQuantity!);
          byBatch.set(batch, (byBatch.get(batch) ?? 0n) + (kind === 'issue' ? number(baseQuantity!) : -number(baseQuantity!)));
          if (hold !== undefined) outByHold.set(hold, { batch, out: (outByHold.get(hold)?.out ?? 0n) + (kind === 'issue' ? number(baseQuantity!) : -number(baseQuantity!)) });
        }
      }
      for (const { line, item } of takenRows) say(line !== material.line || item === material.item, `${item} was taken for ${where}`);
      const taken = -sum(takenRows.filter(({ line }) => line === material.line).map(({ quantity }) => quantity));
      byBatch.set('', (byBatch.get('') ?? 0n) + taken);
      same(`issued of ${where}`, material.issued, sums.issue);
      same(`returned of ${where}`, material.returned, sums.return);
      same(`taken of ${where}`, material.taken, taken);
      for (const [batch, used] of byBatch) say(used >= 0n, `${where} ${batch} is used ${formatDecimal(used)}`);

      // Rule 214 of stage 6: what a hold has out with the order is part of what the order has used.
      for (const [hold, { out }] of outByHold) say(out >= 0n, `${formatDecimal(out)} of ${where} are out from ${hold}`);
      for (const [batch, used] of byBatch) {
        const out = [...outByHold.values()].filter((one) => one.batch === batch).reduce((total, one) => total + one.out, 0n);
        say(used >= out, `${where} ${batch} is used ${formatDecimal(used)}, and ${formatDecimal(out)} are out from holds`);
      }

      const reserved = number(material.reserved ?? '0');
      say(reserved >= 0n && reserved <= number(material.stillNeeded), `${material.reserved} of ${where} is reserved, and ${material.stillNeeded} still needed`);

      const place = material.operation === null ? 0 : steps.findIndex((step) => step.number === material.operation);
      if (place < 0 || order.revision === 0) continue;
      const step = stepOf(material.item);
      const forPieces = (pieces: bigint) => ((number(material.required) * pieces + toMake * step - 1n) / (toMake * step)) * step;
      const whenReported = material.how === 'when reported';
      const needed = forPieces(toMake + scrappedFrom(place)) - (whenReported ? taken : sums.issue - sums.return);
      same(`still needed of ${where}`, material.stillNeeded, live ? notBelowZero(needed) : 0n);
      same(`owed of ${where}`, material.owed, live && whenReported && steps.length > 0 ? notBelowZero(forPieces(processed(place)) - taken) : 0n);
    }
  }
  return found;
}

export function makingBooksOf({ making, quality, ledger, item }: Model): MakingBooks {
  const orders = making.orders().map((id) => making.order(id));
  const reports = making.reports().map((id) => making.reportOf(id));
  const ids = new Set(reports.map(({ id }) => id));
  return {
    orders,
    issues: making.issues().map((id) => making.issue(id)),
    reports: reports.map(({ operation, ...report }) => (
      { ...report, operation: orders.find(({ id }) => id === report.order)!.operations.find((one) => one.number === operation)!.line }
    )),
    rows: ledger().filter(({ document }) => ids.has(document)),
    decidedScrap: quality.holds().map((id) => quality.hold(id)).filter(({ isGoods }) => !isGoods).flatMap(({ source, decisions }) => (
      decisions.filter(({ decision, takenBack }) => decision === 'Scrap' && !takenBack).map(({ quantity }) => ({ report: source!.document, quantity }))
    )),
    items: [...new Set(orders.flatMap(({ product, materials }) => [product, ...materials.map((one) => one.item)]))].map((code) => ({ code, decimals: item(code).decimals })),
  };
}
