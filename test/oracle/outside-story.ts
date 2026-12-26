/**
 * Random stories of work done outside, the same for the same seed, and what must hold after every step: rules 271 to 279 of
 * docs/stages/05/design.md. A step is plain data, so a test of the app can play it on the app too: `playOutside` does it on the model.
 * The items, bills, suppliers and work centers are those of `outside-bench.ts`. With `inspections` what the suppliers bring is inspected
 * by the plans of `OUTSIDE_PLANS`: rules 202, 211 and 213 of docs/stages/06-quality/design.md. With `halves` somebody asks for a part of a piece
 * on a draft before *Order Outside Work* is pressed (rule 273).
 */
import { formatDecimal, parseDecimal } from './decimal';
import type { Answer, Decision, Model } from './model';
import { dice } from './story';

export type OutsideStep =
  | { do: 'report'; id: string; order: string; operation: number; good: number; scrapped: number }
  | { do: 'reverse report'; report: string; as: string }
  | { do: 'order outside work'; as: string; ticked: { order: string; operation: number }[] }
  | { do: 'write purchase order'; id: string; order: string; operation: number; quantity: number; paysScrap: boolean; supplier: string }
  | { do: 'confirm' | 'reopen purchase order' | 'close' | 'cancel' | 'delete purchase order'; purchase: string }
  | { do: 'send'; as: string; order: string; operation: number }
  | { do: 'post issue'; issue: string }
  | { do: 'write issue'; id: string; kind: 'issue' | 'return'; order: string; operation: number; pieces: number; material?: { item: string; quantity: number } }
  | { do: 'reverse issue'; issue: string; as: string }
  | { do: 'receive'; id: string; lines: { purchase: string; line: number; good: number; scrapped: number; anyway: boolean }[]; warehouse: string }
  | { do: 'reverse receipt'; receipt: string; as: string }
  | { do: 'reopen work order' | 'release' | 'finish'; order: string }
  | { do: 'change work order'; order: string; quantity?: number; supplier?: string }
  /** `nth`: of the inspections that are not done, of the open holds, or of the decisions that scrapped and are in force, from the oldest one, or the last if there are fewer. */
  | { do: 'finish inspection'; nth: number; rejected: number }
  | { do: 'decide'; nth: number; decision: Decision; quantity?: number }
  | { do: 'take back'; nth: number };
/** With `inspections`: the plan `LOOK` for the coating of FRAME and for DRAWER, *inspect when made*. */
export const OUTSIDE_PLANS = { plan: { id: 'LOOK', responsible: 'QM' }, operation: { product: 'FRAME', number: 20 }, made: 'DRAWER' } as const;
/** More than there ever are. */
const LAST = 999;
export const OUTSIDE_ORDERS = [{ id: 'W1', product: 'FRAME', quantity: 20 }, { id: 'W2', product: 'FRAME', quantity: 12 }, { id: 'D1', product: 'DRAWER', quantity: 8 }] as const;
export const OUTSIDE_STOCK = [['TUBE', 150], ['HANGER', 90], ['BOARD', 12]] as const;

export function outsideStory({ seed, inspections = false, halves = false, length = inspections ? 200 : 120 }: { seed: number; length?: number; inspections?: boolean; halves?: boolean }): OutsideStep[] {
  const { between, chance, pick } = dice(seed);
  const frames = ['W1', 'W1', 'W2'];
  /** Names that earlier steps may have given to something. Many a step is refused, and then its name stands for nothing. */
  const [reports, purchases, issues, receipts] = [[] as string[], [] as string[], [] as string[], [] as string[]];
  let last = 0;
  const name = (of: string) => `${of} ${++last}`;
  const oneOf = (names: string[]) => (names.length === 0 ? 'nothing' : chance(0.6) ? names.at(-1)! : pick(names));
  /** An outside operation. */
  const work = () => (chance(0.8) ? { order: pick(frames), operation: 20 } : { order: 'D1', operation: 10 });
  const noted = (names: string[], id: string) => (names.push(id), id);
  /** A small order of which some pieces are bad. They are scrapped, mostly brought again, and then somebody takes the scrap back. */
  const foundBad = (): OutsideStep[] => {
    const purchase = noted(purchases, name('order'));
    const quantity = between(2, 4);
    const bad = between(1, quantity);
    const receive = (good: number): OutsideStep => ({ do: 'receive', id: noted(receipts, name('receipt')), warehouse: 'MAIN', lines: [{ purchase, line: 1, good, scrapped: 0, anyway: true }] });
    return [
      { do: 'write purchase order', id: purchase, order: pick(frames), operation: 20, quantity, paysScrap: chance(0.3), supplier: 'BRIGHT COATING' },
      { do: 'confirm', purchase }, receive(quantity),
      { do: 'finish inspection', nth: LAST, rejected: bad }, ...(chance(0.2) ? [{ do: 'close', purchase } as const] : []), { do: 'decide', nth: LAST, decision: 'Scrap' },
      ...(chance(0.7) ? [receive(bad)] : []),
      ...(chance(0.3) ? [{ do: 'reopen purchase order', purchase } as const] : []),
      { do: 'take back', nth: LAST },
    ];
  };
  /** A draft for some pieces and a half, which Confirm would refuse, then the button for the same work. The draft goes in the end. */
  const half = (): OutsideStep[] => {
    const purchase = noted(purchases, name('order'));
    const as = name('order');
    purchases.push(`${as}-1`);
    const what = work();
    return [
      { do: 'write purchase order', id: purchase, ...what, quantity: between(0, 5) + 0.5, paysScrap: false, supplier: what.order === 'D1' ? 'OAK WORKS' : 'BRIGHT COATING' },
      { do: 'order outside work', as, ticked: [what] },
      ...(chance(0.4) ? [{ do: 'confirm', purchase } as const] : []), { do: 'delete purchase order', purchase },
    ];
  };
  const makers: [number, () => OutsideStep | OutsideStep[]][] = [
    [14, () => ({ do: 'report', id: noted(reports, name('report')), order: pick(frames), operation: pick([10, 10, 30, 20]), good: between(0, 9), scrapped: chance(0.2) ? between(1, 2) : 0 })],
    [4, () => ({ do: 'reverse report', report: oneOf(chance(0.9) ? reports : receipts.map((id) => `${id}/1`)), as: name('back') })],
    [6, () => {
      const as = name('order');
      purchases.push(`${as}-1`);
      return { do: 'order outside work', as, ticked: chance(0.4) ? [{ order: 'W1', operation: 20 }, { order: 'W2', operation: 20 }] : [work()] };
    }],
    [4, () => ({ do: 'write purchase order', id: noted(purchases, name('order')), ...work(), quantity: between(1, 25), paysScrap: chance(0.5), supplier: chance(0.7) ? 'BRIGHT COATING' : 'OAK WORKS' })],
    [12, () => ({ do: 'confirm', purchase: oneOf(purchases) })],
    [2, () => ({ do: 'reopen purchase order', purchase: oneOf(purchases) })],
    [2, () => ({ do: pick(['close', 'cancel', 'delete purchase order']), purchase: oneOf(purchases) })],
    [6, () => {
      const as = name('sent');
      issues.push(`${as}-1`);
      return { do: 'send', as, ...work() };
    }],
    [8, () => ({ do: 'post issue', issue: oneOf(issues) })],
    [7, () => ({
      do: 'write issue', id: noted(issues, name('issue')), kind: pick(['issue', 'return']), ...work(), pieces: between(0, 8), ...(chance(0.3) ? { material: { item: pick(['HANGER', 'BOARD']), quantity: between(1, 6) } } : {}),
    })],
    [4, () => ({ do: 'reverse issue', issue: oneOf(issues), as: name('back') })],
    [18, () => ({
      do: 'receive', id: noted(receipts, name('receipt')), warehouse: pick(['MAIN', 'SHOP']),
      lines: Array.from({ length: chance(0.2) ? 2 : 1 }, (_, index) => ({ purchase: oneOf(purchases), line: chance(0.85) ? 1 : 2, good: between(index, 8), scrapped: chance(0.3) ? between(1, 3) : 0, anyway: chance(0.3) })),
    })],
    [5, () => ({ do: 'reverse receipt', receipt: oneOf(receipts), as: name('back') })],
    [3, () => ({ do: 'reopen work order', order: pick(['W1', 'W2', 'D1']) })],
    [5, () => ({ do: 'release', order: pick(['W1', 'W2', 'D1']) })],
    [1, () => ({ do: 'finish', order: pick(['W1', 'W2', 'D1']) })],
    [3, () => ({ do: 'change work order', order: pick(['W1', 'W2', 'D1']), ...(chance(0.6) ? { quantity: between(4, 25) } : { supplier: pick(['BRIGHT COATING', 'OAK WORKS']) }) })],
    ...(halves ? [[8, half]] satisfies [number, () => OutsideStep[]][] : []),
    // Orders are closed and reopened more often here, so that decisions meet every state of theirs.
    ...(inspections ? [
      [20, () => ({ do: 'finish inspection', nth: between(1, 3), rejected: chance(0.7) ? between(1, 4) : 0 })],
      [16, () => ({ do: 'decide', nth: between(1, 3), decision: pick(['Scrap', 'Scrap', 'Scrap', 'Inspect Again', 'Good after All', 'Use as Is']), ...(chance(0.6) ? { quantity: between(1, 2) } : {}) })],
      [8, () => ({ do: 'take back', nth: between(1, 3) })],
      [4, () => ({ do: pick(['close', 'reopen purchase order']), purchase: oneOf(purchases) })],
      [3, foundBad],
    ] satisfies [number, () => OutsideStep | OutsideStep[]][] : []),
  ];
  const all = makers.reduce((sum, [weight]) => sum + weight, 0);
  const steps: OutsideStep[] = [];
  while (steps.length < length) {
    let at = between(1, all);
    steps.push(...[makers.find(([weight]) => (at -= weight) <= 0)![1]()].flat());
  }
  return steps;
}

/** `null` when the step names something that is not there, because an earlier one was refused. */
export function playOutside(model: Model, step: OutsideStep): Answer | null {
  const { making, outside, quality } = model;
  const isOrder = (id: string) => model.orders().includes(id);
  const nthOf = <T>(list: T[], nth: number) => list[Math.min(nth, list.length) - 1] as T | undefined;
  switch (step.do) {
    case 'report': {
      const { do: _, scrapped, ...report } = step;
      const saved = making.saveReport({ ...report, scrapped, ...(scrapped > 0 ? { reason: 'work' } : {}), minutes: 10 });
      if (!saved.ok) return saved;
      const posted = making.postReport(step.id);
      if (!posted.ok) making.deleteReport(step.id);
      return posted;
    }
    case 'reverse report': return making.reports().includes(step.report) ? making.reverse(step.report, step.as) : null;
    case 'order outside work': return outside.order(step.ticked, step.as);
    case 'write purchase order': {
      const { id, order, operation: number, quantity, paysScrap, supplier } = step;
      return model.saveOrder({ id, kind: 'purchase', partner: supplier, lines: [{ item: number === 10 ? 'DRAWER WORK' : 'COATING', quantity, price: 5, paysScrap, operation: { order, number } }] });
    }
    case 'confirm': return isOrder(step.purchase) ? model.confirm(step.purchase) : null;
    case 'reopen purchase order': return isOrder(step.purchase) ? model.reopen(step.purchase) : null;
    case 'close': return isOrder(step.purchase) ? model.closeOrder(step.purchase) : null;
    case 'cancel': return isOrder(step.purchase) ? model.cancel(step.purchase) : null;
    case 'delete purchase order': return isOrder(step.purchase) ? model.deleteOrder(step.purchase) : null;
    case 'send': return making.send(step.order, step.operation, step.as);
    case 'post issue': return making.issues().includes(step.issue) ? making.postIssue(step.issue) : null;
    case 'write issue': {
      const { id, kind, order, operation, pieces, material } = step;
      return making.saveIssue({ id, kind, order, warehouse: 'MAIN', operation, pieces, lines: material ? [material] : [] });
    }
    case 'reverse issue': return making.issues().includes(step.issue) ? making.reverse(step.issue, step.as) : null;
    case 'receive': {
      const { id, lines, warehouse } = step;
      const found = lines.filter(({ purchase, line }) => isOrder(purchase) && model.order(purchase).lines.some((one) => one.line === line));
      if (found.length === 0) return null;
      const partner = model.order(found[0].purchase).partner;
      const saved = model.saveDocument({
        id, kind: 'receipt', partner, warehouse,
        lines: found.map(({ purchase, line, good, scrapped, anyway }) => ({ order: purchase, orderLine: line, quantity: good, ...(scrapped > 0 ? { scrapped, reason: 'work' } : {}), anyway })),
      });
      if (!saved.ok) return saved;
      const posted = model.postDocument(id);
      if (!posted.ok) model.deleteDocument(id);
      return posted;
    }
    case 'reverse receipt': return model.documents().includes(step.receipt) ? model.reverseDocument(step.receipt, step.as) : null;
    case 'reopen work order': return making.reopen(step.order);
    case 'release': return making.release(step.order);
    case 'finish': return making.finish(step.order);
    case 'change work order': {
      const { product, from, to, operations } = making.order(step.order);
      return making.save({
        id: step.order, product, from, to, quantity: step.quantity ?? making.order(step.order).quantity,
        ...(step.supplier === undefined ? {} : {
          operations: operations.map(({ line, number, name, reported, workCenter, service }) => ({ line, number, name, reported, workCenter: workCenter ?? undefined, ...(service === undefined ? {} : { service, supplier: step.supplier }) })),
        }),
      });
    }
    case 'finish inspection': {
      const id = nthOf(quality.inspections().filter((one) => ['open', 'in progress'].includes(quality.inspection(one).status)), step.nth);
      return id === undefined ? null : quality.finish(id, step.rejected > 0 ? { rejected: step.rejected, reason: 'work' } : {});
    }
    case 'decide': {
      const id = nthOf(quality.holds().filter((one) => quality.hold(one).status === 'open'), step.nth);
      return id === undefined ? null : quality.decide(id, step.decision, { quantity: step.quantity, note: 'As the customer said' });
    }
    case 'take back': {
      const scrapped = quality.holds().filter((one) => quality.hold(one).status !== 'cancelled').flatMap((hold) => (
        quality.hold(hold).decisions.flatMap(({ decision, takenBack }, index) => (decision === 'Scrap' && !takenBack ? [{ hold, number: index + 1 }] : []))
      ));
      const one = nthOf(scrapped, step.nth);
      return one ? quality.takeBack(one.hold, one.number) : null;
    }
  }
}

// ---- What must hold ----

/** As it was posted. `scrappedLater`: how many of the good pieces decisions of the inspection have scrapped, less what was taken back. */
interface ReceivedLine { line: number; order: string; orderLine: number; good: string; scrapped: string; scrappedLater?: string }

export interface OutsideBooks {
  /** `line` stays when the number of an operation changes. */
  operations: { order: string; status: string; number: number; service: string | null; good: string; scrapped: string; before: string | null; onOrder: string; sent: string; atSupplier: string }[];
  purchases: { id: string; status: string; confirmedOnce: boolean; lines: { line: number; operation?: { order: string; number: number | null }; paysScrap: boolean; ordered: string; delivered: string; open: string }[] }[];
  receipts: { id: string; status: string; date: string; warehouse: string; reverses: string | null; lines: ReceivedLine[] }[];
  /** Production reports, as they were posted. */
  reports: { id: string; order: string; operation: number; status: string; date: string; good: string; scrapped: string; reverses: string | null }[];
  issues: { kind: string; order: string; operation: number | null; status: string; pieces: string }[];
}
const amount = (value: string) => parseDecimal(value)!;
const sum = (values: string[]) => values.reduce((all, one) => all + amount(one), 0n);
const later = (lines: ReceivedLine[]) => sum(lines.map(({ scrappedLater = '0' }) => scrappedLater));

/** What does not hold, in words. */
export function brokenOutside({ operations, purchases, receipts, reports, issues }: OutsideBooks): string[] {
  const found: string[] = [];
  const same = (what: string, shown: string, wanted: bigint) => {
    if (amount(shown) !== wanted) found.push(`${what} is ${shown}, and should be ${formatDecimal(wanted)}`);
  };
  const say = (holds: boolean, what: string) => {
    if (!holds) found.push(what);
  };
  const lines = purchases.flatMap(({ lines: all, ...order }) => all.flatMap((line) => (line.operation ? [{ ...line, id: order.id, status: order.status, confirmedOnce: order.confirmedOnce, for: line.operation }] : [])));
  const received = receipts.flatMap(({ lines: all, ...receipt }) => all.map((line) => ({ ...line, receipt })));
  for (const { order, status, number, service, good, scrapped, before, onOrder, sent, atSupplier } of operations) {
    const what = `operation ${number} of ${order}`;
    const isIts = (one: { order: string; operation: number | null }) => one.order === order && one.operation === number;
    const processed = amount(good) + amount(scrapped);
    // Rule 278: whatever state the work order is in.
    same(`on order for ${what}`, onOrder, sum(lines.filter((line) => line.for.order === order && line.for.number === number).map(({ open }) => open)));
    if (service === null) continue;
    const its = reports.filter(isIts);
    // Rules 276 and 277: only receipts report it.
    for (const report of its) say(received.some(({ receipt, line }) => `${receipt.id}/${line}` === report.id), `${report.id} for ${what} comes from no receipt`);
    const pieces = (kind: string) => sum(issues.filter((one) => isIts(one) && one.kind === kind && one.status === 'posted').map((one) => one.pieces));
    const taken = pieces('issue') - pieces('return');
    say(amount(sent) >= processed && amount(sent) >= taken, `${sent} are sent for ${what}`);
    say(amount(sent) <= (taken > 0n ? taken : 0n) + processed + pieces('return'), `${sent} are sent for ${what}, more than ever went`);
    same(`at the supplier for ${what}`, atSupplier, amount(sent) - processed);
    // Rule 276, and rule 213 of stage 6: what an inspection found is as good as seen at the door.
    const brought = received.filter((one) => one.receipt.status === 'posted' && lines.some((line) => line.id === one.order && line.line === one.orderLine && line.for.order === order && line.for.number === number));
    same(`good of ${what}`, good, sum(brought.map((one) => one.good)) - later(brought));
    same(`scrapped of ${what}`, scrapped, sum(brought.map((one) => one.scrapped)) + later(brought));
    // Rule 274: checked by whatever changes either, but a reopened order may be on its way to something else.
    if (before !== null && status === 'released') say(amount(sent) <= amount(before), `${sent} are sent for ${what}, which was given ${before}`);
  }
  for (const line of lines) {
    const what = `line ${line.line} of ${line.id}`;
    const its = received.filter(({ order, orderLine, receipt }) => order === line.id && orderLine === line.line && receipt.status === 'posted');
    same(`delivered on ${what}`, line.delivered, sum(its.flatMap(({ good, scrapped }) => (line.paysScrap ? [good, scrapped] : [good]))) - (line.paysScrap ? 0n : later(its)));
    const live = line.status === 'confirmed' || (line.status === 'draft' && line.confirmedOnce);
    const rest = amount(line.ordered) - amount(line.delivered);
    say(rest >= 0n || line.status === 'draft', `more is delivered on ${what} than was ordered`);
    say(line.status !== 'cancelled' || its.length === 0, `${line.id} is cancelled and has a receipt for ${what}`);
    same(`open on ${what}`, line.open, live && rest > 0n ? rest : 0n);
  }
  for (const { receipt, line, order, orderLine, good, scrapped } of received) {
    const work = lines.find((one) => one.id === order && one.line === orderLine);
    if (!work) continue;
    const report = reports.find(({ id }) => id === `${receipt.id}/${line}`);
    say(report?.status === receipt.status && report.date === receipt.date && amount(report.good) === amount(good) && amount(report.scrapped) === amount(scrapped)
      && report.order === work.for.order && report.operation === work.for.number, `line ${line} of ${receipt.id} and its report differ`);
  }
  return found;
}

export function outsideBooksOf(model: Model): OutsideBooks {
  const { making, outside } = model;
  return {
    operations: making.orders().flatMap((id) => {
      const { status, operations } = making.order(id);
      const steps = [...operations].sort((a, b) => a.number - b.number);
      return steps.map(({ number, service, good, scrapped }, index) => {
        const { onOrder, sent, atSupplier } = service === undefined ? { onOrder: '0', sent: '0', atSupplier: '0' } : outside.of(id, number);
        return { order: id, status, number, service: service ?? null, good, scrapped, before: steps[index - 1]?.good ?? null, onOrder, sent, atSupplier };
      });
    }),
    purchases: model.orders().map((id) => {
      const { status, lines, kind: _, ...order } = model.order(id);
      return {
        id, status, confirmedOnce: order.revision > 0,
        lines: lines.map(({ line, operation, paysScrap, ordered, delivered, open }) => ({ line, operation, paysScrap: paysScrap ?? false, ordered, delivered, open })),
      };
    }),
    receipts: model.documents().map((id) => model.document(id)).filter(({ status }) => status !== 'draft').map(({ id, status, date, warehouse, reverses, lines }) => ({
      id, status, date, warehouse: warehouse!, reverses: reverses ?? null,
      lines: lines.map(({ line, order, orderLine, quantity, scrapped = 0, work }) => (
        { line, order, orderLine, good: quantity, scrapped: String(scrapped), ...(work ? { scrappedLater: formatDecimal(amount(work.scrapped) - amount(String(scrapped))) } : {}) }
      )),
    })),
    reports: making.reports().map((id) => making.reportOf(id)).filter(({ status }) => status !== 'draft').map(({ id, order, operation, status, date, good, scrapped, reverses }) => ({ id, order, operation, status, date, good, scrapped, reverses: reverses ?? null })),
    issues: making.issues().map((id) => making.issue(id)).map(({ kind, order, operation, status, pieces }) => ({ kind, order, operation: operation ?? null, status, pieces: pieces ?? '0' })),
  };
}
