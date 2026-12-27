/** Random inspections, holds, decisions and blocked batches: the part of `story.ts` that stage 6 adds. */
import type { Answer, Day, Deciding, Decision, GoodsHere, InspectionPlan, ItemPlans, MaterialIssue, Model, Movement, QualityPerson, Return, RowResult } from './model';
import { DECISIONS, HOLD_REASONS } from './quality';
import type { PermissionSet } from './roles';
import type { RequestStep } from './request-story';
import type { Tools, TradeStep } from './trade-story';

export type QualityWho = 'inspector' | 'quality manager' | 'clerk' | 'manager' | 'shop floor' | 'employee';
export type QualityStep =
  | { do: 'save inspection plan'; plan: InspectionPlan; by: QualityWho }
  | { do: 'delete inspection plan'; plan: string; by: QualityWho }
  | { do: 'set item plans'; item: string; plans: ItemPlans; by: QualityWho }
  | { do: 'trust supplier'; item: string; supplier: string; trusted: boolean; by: QualityWho }
  | { do: 'start inspection'; inspection: string; by: QualityWho }
  | { do: 'choose another plan'; inspection: string; plan: string; note: string; by: QualityWho }
  /** Rows are counted from 1, in the order of the checks and pieces. */
  | { do: 'fill in row'; inspection: string; row: number; value?: string; result?: RowResult; note?: string; picture?: string; by: QualityWho }
  /** Pictures are known by a name. */
  | { do: 'finish inspection'; inspection: string; rejected?: string; reason?: string; what?: string; pictures?: string[]; by: QualityWho }
  | { do: 'accept'; inspections: string[]; by: QualityWho }
  | { do: 'split inspection'; inspection: string; quantity: string; by: QualityWho }
  | { do: 'inspect goods'; goods: GoodsHere; plan: string; by: QualityWho }
  | { do: 'hold goods'; goods: GoodsHere; reason: string; pictures?: string[]; by: QualityWho }
  /** What it makes is known as `<hold>-1`, `<hold>-2` and so on. */
  | { do: 'decide'; hold: string; decision: Decision; how: Deciding; by: QualityWho }
  /** `decision`: its place among those of the hold, from 1. */
  | { do: 'take back'; hold: string; decision: number; by: QualityWho }
  /** *Return* on a receipt: the draft `as`, of what neither waits nor is held (rule 213). */
  | { do: 'propose return'; of: string; as: string; by: 'clerk' | 'manager' }
  | { do: 'block batch'; item: string; batch: string; reason: string; by: QualityWho }
  | { do: 'unblock batch'; item: string; batch: string; by: QualityWho };

/** What a story with inspections needs besides the stockroom. */
export interface Laboratory {
  plans: InspectionPlan[];
  itemPlans: Record<string, ItemPlans>;
  trusted: { item: string; supplier: string }[];
  /** Whom goods that are put aside are told to, by warehouse. */
  keepers: Record<string, string>;
}
export const laboratory = (making: boolean, trade: boolean): Laboratory => ({
  plans: [
    { id: 'LOOK', responsible: 'QM' },
    {
      id: 'FULL', percent: '12.5', atLeast: 3, responsible: 'QM',
      checks: [{ what: 'Surface', kind: 'yes or no' }, { what: 'Size', kind: 'measured', unit: 'millimetre', lowest: '9.95', highest: '10.05', pieces: 3 }],
    },
    { id: 'COLD', percent: 0, responsible: 'IN1', checks: [{ what: 'Temperature', kind: 'measured', highest: '-18', pieces: 2 }] },
  ],
  itemPlans: {
    LAMP: { received: 'FULL', returned: 'LOOK' }, WIRE: { received: 'LOOK' }, SEAL: { received: 'LOOK', returned: 'FULL' }, PNT1: { received: 'COLD' },
    ...(making ? { FRAM: { made: 'LOOK' }, VARN: { made: 'COLD' } } : {}),
  },
  trusted: trade ? [{ item: 'WIRE', supplier: 'SU2' }] : [],
  keepers: { WH1: 'KEEP' },
});

export const QUALITY_STEPS = new Set<string>([
  'save inspection plan', 'delete inspection plan', 'set item plans', 'trust supplier', 'start inspection', 'choose another plan', 'fill in row', 'finish inspection',
  'accept', 'split inspection', 'inspect goods', 'hold goods', 'decide', 'take back', 'propose return', 'block batch', 'unblock batch',
] satisfies QualityStep['do'][]);

/** One person for each set, so that a notice has somebody to go to. */
const NAMES: Record<QualityWho, string> = { inspector: 'IN1', 'quality manager': 'QM', clerk: 'CL', manager: 'KEEP', 'shop floor': 'SF', employee: 'EM' };
export function playQuality({ quality, proposeReturn }: Model, step: QualityStep): Answer {
  const by: QualityPerson = { user: NAMES[step.by], sets: [step.by] satisfies PermissionSet[] };
  switch (step.do) {
    case 'save inspection plan': return quality.savePlan(step.plan, by);
    case 'delete inspection plan': return quality.deletePlan(step.plan, by);
    case 'set item plans': return quality.setItemPlans(step.item, step.plans, by);
    case 'trust supplier': return quality.trust(step.item, step.supplier, step.trusted, by);
    case 'start inspection': return quality.start(step.inspection, by);
    case 'choose another plan': return quality.choosePlan(step.inspection, step.plan, step.note, by);
    case 'fill in row': return quality.fillRow(step.inspection, step.row, { value: step.value, result: step.result, note: step.note, picture: step.picture }, by);
    case 'finish inspection': return quality.finish(step.inspection, { rejected: step.rejected, reason: step.reason, what: step.what, pictures: step.pictures }, by);
    case 'accept': return quality.accept(step.inspections, by);
    case 'split inspection': return quality.split(step.inspection, step.quantity, by);
    case 'inspect goods': return quality.inspectGoods(step.goods, step.plan, by);
    case 'hold goods': return quality.holdGoods(step.goods, { reason: step.reason, pictures: step.pictures }, by);
    case 'decide': return quality.decide(step.hold, step.decision, step.how, by);
    case 'take back': return quality.takeBack(step.hold, step.decision, by);
    case 'propose return': return proposeReturn(step.of, step.as, [step.by]);
    case 'block batch': return quality.block(step.item, step.batch, step.reason, by);
    case 'unblock batch': return quality.unblock(step.item, step.batch, by);
  }
}

/**
 * Each with a switch. Inspections are always finished, or little would ever be there to work with; without `rejections` everything is
 * accepted. `holds` are those made by hand. `back from a hold` are returns to a supplier as rule 213 has them since 25 December 2026,
 * refusals included, and `pictures` those of rows and holds, with the refusal of what is wrong where nothing is rejected (rule 207).
 * `missing while it waits` presses *Request What Is Missing* while goods for the order wait, some of an expired or a blocked batch (rule 218);
 * it needs `requests`. `back from the workshop` are goods of *Rework* that come back and are held again (rule 214 since 26 December 2026),
 * refusals included: without it nothing comes back to an order that has goods of a hold.
 */
export const QUALITY_KINDS = ['plans', 'rejections', 'holds', 'decisions', 'blocked batches', 'back from a hold', 'pictures', 'missing while it waits', 'back from the workshop'] as const;
export type QualityKind = (typeof QUALITY_KINDS)[number];
/** Beside other switches these have to be asked for, because an app that does not have them yet does otherwise. */
export const ONLY_WHEN_ASKED: readonly QualityKind[] = ['back from a hold', 'pictures', 'missing while it waits', 'back from the workshop'];
export type QualitySwitches = boolean | Partial<Record<QualityKind, boolean>>;
export const isOn = (switches: QualitySwitches, kind: QualityKind) =>
  (typeof switches === 'boolean' ? switches : ONLY_WHEN_ASKED.includes(kind) ? switches[kind] === true : switches[kind] !== false);

type DraftMovement = Movement & { date: Day };
/** What the drafts of a decision are written, posted and deleted with. */
type DraftStep =
  | { do: 'save'; movement: DraftMovement; by: 'manager' }
  | { do: 'post'; movement: string; by: 'manager' }
  | { do: 'reverse'; movement: string; as: string; date: Day; by: 'manager' }
  | { do: 'save return'; back: Return & { date: Day }; by: 'manager' }
  | { do: 'post document' | 'delete document'; document: string; by: 'manager' }
  | { do: 'save material issue'; issue: MaterialIssue & { date: Day }; by: 'manager' }
  | { do: 'post material issue' | 'delete material issue'; issue: string; by: 'manager' }
  | { do: 'return materials'; order: string; as: string; by: 'manager' }
  | { do: 'reverse made'; document: string; as: string; date: Day; by: 'manager' };
type Lent = Pick<Tools, 'model' | 'between' | 'chance' | 'pick' | 'slip' | 'on' | 'newId' | 'today' | 'items' | 'batches' | 'decimal' | 'inSteps'>;
export interface QualityTools extends Lent {
  tell: (step: QualityStep | DraftStep | TradeStep | RequestStep) => Answer;
  does: (kind: QualityKind) => boolean;
  /** Names of suppliers. Empty without `trade`. */
  suppliers: string[];
  /** Whether there are requests. */
  requests: boolean;
  /** A movement that a decision posted, so that the story may reverse it. */
  wasPosted: (movement: string) => void;
}

export function qualityTellers(tools: QualityTools): [weight: number, teller: () => void][] {
  const { model, tell, between, chance, pick, slip, on, does, newId, today, items, batches, suppliers, requests, decimal, inSteps, wasPosted } = tools;
  const { quality, making } = model;
  type Inspection = ReturnType<typeof quality.inspection>;
  type Hold = ReturnType<typeof quality.hold>;
  const inspector = (): QualityWho => (slip(0.03) ? pick(['clerk', 'employee']) : pick(['inspector', 'inspector', 'quality manager']));
  const manager = (): QualityWho => (slip(0.03) ? pick(['inspector', 'manager']) : 'quality manager');
  const itemOf = (code: string) => items.find((item) => item.code === code)!;
  const some = (item: string, whole: number) => decimal(whole, itemOf(item).decimals);
  /** From one of its smallest quantity to all of it. */
  const partOf = (item: string, quantity: string) => some(item, slip(0.04) ? inSteps(item, quantity) + 1 : between(1, inSteps(item, quantity)));
  const unfinished = () => quality.inspections().map((id) => quality.inspection(id)).filter(({ status }) => status === 'open' || status === 'in progress');
  /** Pieces are few beside goods, so they come first more often than not. */
  const pickOne = <T extends { isGoods: boolean }>(list: T[]): T => {
    const pieces = list.filter(({ isGoods }) => !isGoods);
    return pick(pieces.length > 0 && chance(0.6) ? pieces : list);
  };
  /** Mostly what can be done: pieces wait for the release of their order. */
  const isReady = ({ isGoods, order }: Inspection | Hold) => isGoods || making.order(order!).status === 'released' || slip(0.2);

  // ---- Plans ----

  const tellPlan = () => {
    if (chance(0.2)) {
      // Nothing names a new one, so it may go again.
      const plan = newId('Q');
      tell({ do: 'save inspection plan', plan: { id: plan, responsible: 'QM', atLeast: between(0, 3) }, by: manager() });
      if (chance(0.6) && quality.plans().includes(plan)) tell({ do: 'delete inspection plan', plan, by: manager() });
      return;
    }
    const id = pick(quality.plans());
    const next = quality.plan(id);
    const measured = next.checks.find(({ kind }) => kind === 'measured');
    pick<() => void>([
      () => void Object.assign(next, { percent: decimal(between(0, 10_000), 2), atLeast: between(0, 12) }),
      () => void (measured && Object.assign(measured, { pieces: between(1, 5) })),
      () => void (next.checks = chance(0.5) ? [...next.checks, { what: 'Label', kind: 'yes or no' as const }] : next.checks.slice(0, 1)),
      () => void (slip(0.6) && Object.assign(next, pick([{ active: false }, { percent: '100.01' }, { atLeast: -1 }]))),
      () => void (slip(0.6) && measured && Object.assign(measured, pick([{ pieces: 21 }, { lowest: undefined, highest: undefined }]))),
    ])();
    tell({ do: 'save inspection plan', plan: next, by: manager() });
    if (slip(0.1)) tell({ do: 'delete inspection plan', plan: id, by: manager() });
  };
  const tellItemPlan = () => {
    if (suppliers.length > 0 && chance(0.4)) {
      return void tell({ do: 'trust supplier', item: pick(['LAMP', 'WIRE', 'SEAL']), supplier: pick(suppliers), trusted: chance(0.5), by: manager() });
    }
    const { code } = pick(items.filter(({ kind }) => kind !== 'service'));
    const plan = () => (chance(0.4) ? pick(quality.plans()) : undefined);
    const [received, returned, made] = [plan(), plan(), plan()];
    tell({ do: 'set item plans', item: code, plans: { ...(received ? { received } : {}), ...(returned ? { returned } : {}), ...(made ? { made } : {}) }, by: manager() });
  };

  // ---- Inspecting ----

  /** None where they are switched off. */
  const somePictures = (share: number) => (does('pictures') && chance(share) ? { pictures: Array.from({ length: between(1, 2) }, () => newId('F')) } : {});
  /** Fills in the rows, one of them perhaps not OK. Gives whether all are. */
  const fillIn = (id: string, isOk: boolean) => {
    const rows = quality.inspection(id).rows.filter(() => !slip(0.02));
    const bad = isOk || rows.length === 0 ? undefined : pick(rows).row;
    for (const { row, kind, lowest, highest } of rows) {
      const isBad = row === bad;
      const [low, high] = [lowest ?? highest!, highest ?? lowest!].map(Number);
      const value = isBad ? (highest === null ? low - 1 : high + 0.001) : chance(0.3) ? high : low + (high - low) / 2;
      tell({
        do: 'fill in row', inspection: id, row, ...(kind === 'measured' ? { value: slip(0.03) ? '1.234567' : value.toFixed(3) } : { result: isBad ? 'not OK' as const : pick(['OK', 'OK', 'does not apply'] as const) }),
        ...(isBad && !slip(0.1) ? { note: 'Not as it should be' } : {}), ...(does('pictures') && chance(isBad ? 0.6 : 0.2) ? { picture: newId('F') } : {}), by: inspector(),
      });
    }
  };
  const inspect = (one: Inspection, isLookedFor = false) => {
    const { id, item, quantity, status } = one;
    if (status === 'open' && inSteps(item, quantity) > 1 && chance(0.15)) return void tell({ do: 'split inspection', inspection: id, quantity: partOf(item, quantity), by: inspector() });
    if (chance(0.06)) return void tell({ do: 'choose another plan', inspection: id, plan: pick(quality.plans()), note: slip(0.2) ? '' : 'The gauge is away', by: manager() });
    const isOk = !does('rejections') || (!isLookedFor && chance(0.5));
    if (status === 'open' && chance(0.7)) tell({ do: 'start inspection', inspection: id, by: inspector() });
    if (slip(0.05)) tell({ do: 'start inspection', inspection: id, by: inspector() });
    if (quality.inspection(id).status === 'in progress') fillIn(id, isOk);
    // Some stay in progress for a while.
    if (chance(0.15)) return;
    const isBad = !isOk || quality.inspection(id).rows.some(({ result }) => result === 'not OK');
    const rejected = isBad && !slip(0.05) ? { rejected: chance(0.25) ? quantity : partOf(item, quantity), ...(slip(0.05) ? {} : { reason: pick(HOLD_REASONS) }) } : {};
    const why = !does('pictures') ? {} : 'rejected' in rejected ? { what: 'Scratched', ...somePictures(0.4) }
      : slip(0.1) ? pick([{ what: 'Scratched' }, { reason: pick(HOLD_REASONS) }, { pictures: [newId('F')] }]) : {};
    tell({ do: 'finish inspection', inspection: id, ...rejected, ...why, by: inspector() });
  };
  const tellInspection = () => {
    const known = unfinished().filter(isReady);
    if (known.length === 0) return;
    if (chance(0.2)) {
      const ticked = known.filter(({ isGoods }) => chance(isGoods ? 0.6 : 0.2)).map(({ id }) => id);
      if (ticked.length > 0) tell({ do: 'accept', inspections: ticked, by: inspector() });
      return;
    }
    inspect(pickOne(known));
    if (slip(0.03)) tell({ do: 'finish inspection', inspection: pick(quality.inspections()), by: 'inspector' });
  };

  // ---- Goods aside ----

  const tellAside = () => {
    const there = model.inStock().filter(({ usable, item }) => usable !== '0' && items.some(({ code }) => code === item));
    if (there.length === 0) return;
    const promised = there.filter(({ item, warehouse }) => model.available(item, warehouse).reserved !== '0');
    const isPromised = promised.length > 0 && chance(0.4);
    const { item, warehouse, batch, usable } = pick(isPromised ? promised : there);
    const whole = inSteps(item, usable);
    const goods = { item, warehouse, ...(batch === null ? {} : { batch }), quantity: some(item, slip(0.05) ? whole + 1 : between(1, chance(isPromised ? 0.3 : 0.8) ? Math.ceil(whole / 5) : whole)) };
    if (chance(0.3)) tell({ do: 'inspect goods', goods, plan: pick(quality.plans()), by: inspector() });
    else tell({ do: 'hold goods', goods, reason: slip(0.05) ? '' : pick(HOLD_REASONS), ...somePictures(0.3), by: slip(0.03) ? 'employee' : pick(['clerk', 'inspector', 'quality manager', 'shop floor']) });
  };

  // ---- Decisions ----

  /** Posts the draft of a decision, sometimes with less on it, or leaves it lying. */
  const goOnWith = (draft: string) => {
    const isLess = chance(0.3);
    const isSpoilt = slip(0.08);
    /** Less of it, or on purpose too much. */
    const lower = (item: string, quantity: string) => (isSpoilt ? some(item, inSteps(item, quantity) + 1) : partOf(item, quantity));
    if (model.movements().includes(draft)) {
      const { status: _, ...movement } = model.movement(draft);
      if (isLess || isSpoilt) tell({ do: 'save', movement: { ...movement, date: today(), lines: movement.lines.map((line) => ({ ...line, quantity: lower(line.item, String(line.quantity)) })) }, by: 'manager' });
      if (tell({ do: 'post', movement: draft, by: 'manager' }).ok) wasPosted(draft);
    } else if (model.documents().includes(draft)) {
      const { of, warehouse, lines } = model.document(draft);
      if (isLess || isSpoilt) {
        const fewer = lines.map(({ line, returns, item, quantity, replacement }) => ({ line, returns: returns!, quantity: lower(item, quantity), replacement }));
        tell({ do: 'save return', back: { id: draft, of: of!, warehouse, date: today(), lines: slip(0.05) ? fewer.slice(1) : fewer }, by: 'manager' });
      }
      tell({ do: 'post document', document: draft, by: 'manager' });
    } else if (making.issues().includes(draft)) {
      const { order, warehouse, lines } = making.issue(draft);
      if (isLess || isSpoilt) {
        tell({
          do: 'save material issue', by: 'manager',
          issue: { id: draft, kind: 'issue', order, warehouse, date: today(), lines: lines.map(({ line, item, batch, quantity }) => ({ line, item, batch, quantity: lower(item!, quantity) })) },
        });
      }
      if (tell({ do: 'post material issue', issue: draft, by: 'manager' }).ok && on('reversal') && chance(does('back from a hold') ? 0.6 : 0.3)) {
        tell({ do: 'reverse made', document: draft, as: newId('R'), date: today(), by: 'manager' });
      }
    }
  };
  const decide = (hold: Hold) => {
    const { id, item, isGoods, left } = hold;
    const orders = making.orders().filter((order) => making.order(order).status === 'released' && making.order(order).materials.some((one) => one.item === item));
    const fits = DECISIONS.filter((one) => (one !== 'Rework' || orders.length > 0) && (isGoods || !['Rework', 'Return to Supplier'].includes(one) || slip(0.1)));
    // An order that needs just these goods is rare, and returns take much of a story.
    const decision = does('back from a hold') && fits.includes('Rework') && chance(0.3) ? 'Rework' : pick(fits);
    const receipt = receiptOf(hold);
    // Without rule 213 more would be offered here.
    if (decision === 'Return to Supplier' && receipt !== null && !does('back from a hold') && stateOf(receipt).left < inSteps(item, left)) return;
    const isBought = hold.source !== null && (model.documents().includes(hold.source.document) || hold.partner !== null) && !slip(0.1);
    const how: Deciding = {
      ...(chance(0.6) ? { quantity: partOf(item, left) } : {}),
      ...(decision === 'Use as Is' && !slip(0.1) || chance(0.1) ? { note: 'As the customer said' } : {}),
      ...(decision === 'Inspect Again' && (hold.inspection === null || chance(0.2)) ? { plan: pick(quality.plans()) } : {}),
      ...(decision === 'Return to Supplier' ? { replacement: chance(0.5) && (receipt !== null || (does('back from a hold') && slip(0.1))), ...(isBought ? {} : { supplier: pick(suppliers.length > 0 ? suppliers : ['SU1']) }) } : {}),
      ...(decision === 'Rework' ? { order: orders.length > 0 ? pick(orders) : making.orders()[0] } : {}),
    };
    if (decision === 'Rework' && how.order === undefined) return;
    const answer = tell({ do: 'decide', hold: id, decision, how, by: manager() });
    if (!answer.ok) return;
    if (decision === 'Scrap') {
      answer.made?.forEach(wasPosted);
      if (!isGoods && chance(0.4)) tell({ do: 'take back', hold: id, decision: quality.hold(id).decisions.length, by: manager() });
      // Rule 216 refuses it as long as the scrap is in force.
      if (isGoods && hold.source !== null && model.movements().includes(hold.source.document) && slip(0.5)) {
        tell({ do: 'reverse', movement: hold.source.document, as: newId('M'), date: today(), by: 'manager' });
      }
    } else if (chance(0.75)) answer.made?.forEach(goOnWith);
  };
  const tellDecision = () => {
    const holds = quality.holds().map((id) => quality.hold(id)).filter(({ status }) => status === 'open' || slip(0.03)).filter(isReady);
    // Rather what an inspection found than what was put aside by hand.
    const found = holds.filter(({ inspection }) => inspection !== null);
    if (holds.length > 0) decide(pickOne(found.length > 0 && chance(0.7) ? found : holds));
  };

  // ---- Back to the supplier, of a receipt of which something waits or is held ----

  const receiptOf = ({ isGoods, source }: Inspection | Hold) => (
    isGoods && source !== null && model.documents().includes(source.document) && model.document(source.document).kind === 'receipt' ? { id: source.document, line: source.line } : null
  );
  /** Rule 38: only while its order is confirmed or closed. */
  const goesBack = (one: Inspection | Hold) => {
    const receipt = receiptOf(one);
    if (receipt === null) return false;
    const { order } = model.document(receipt.id).lines.find(({ line }) => line === receipt.line)!;
    return ['confirmed', 'closed'].includes(model.order(order).status) || slip(0.1);
  };
  /** In smallest quantities: what a line of a receipt has left, and how much of that waits or is held. */
  const stateOf = ({ id, line }: { id: string; line: number }) => {
    const { item, batch = null, baseQuantity } = model.document(id).lines.find((one) => one.line === line)!;
    const back = model.documents().map((one) => model.document(one)).filter(({ of, status }) => of === id && status === 'posted').flatMap(({ lines }) => lines);
    const isIts = (one: Inspection | Hold) => receiptOf(one)?.id === id && one.source!.line === line;
    const kept = [...unfinished().filter(isIts).map(({ quantity }) => quantity), ...quality.holds().map((one) => quality.hold(one)).filter(isIts).map(({ left }) => left)];
    const steps = (quantities: string[]) => quantities.reduce((sum, quantity) => sum + inSteps(item, quantity), 0);
    return { item, batch, left: inSteps(item, baseQuantity!) - steps(back.filter(({ returns }) => returns === line).map((one) => one.baseQuantity!)), kept: steps(kept) };
  };
  /** Good goods, in the place of the bad ones or not. */
  const tellGoodReturn = (receipt: { id: string; line: number }) => {
    const { item, left } = stateOf(receipt);
    const { warehouse } = model.document(receipt.id);
    const as = newId('D');
    const offered = tell({ do: 'propose return', of: receipt.id, as, by: pick(['clerk', 'manager']) });
    const isMade = offered.ok && offered.made!.length > 0;
    const own = isMade ? model.document(as).lines.find(({ returns }) => returns === receipt.line)?.line : undefined;
    if (left > 0 && (!isMade || (own !== undefined && chance(0.6)))) {
      const quantity = some(item, slip(0.5) ? left : between(1, left));
      tell({ do: 'save return', back: { id: as, of: receipt.id, warehouse, date: today(), lines: [{ line: own, returns: receipt.line, quantity }] }, by: 'manager' });
    }
    if (!model.documents().includes(as) || tell({ do: 'post document', document: as, by: 'manager' }).ok) return;
    tell({ do: 'delete document', document: as, by: 'manager' });
  };
  /** What is held and good goods of the same receipt line go back. Now and then somebody adds the good ones to the draft of the hold, which Post refuses. */
  const tellMixedReturn = (hold: Hold, receipt: { id: string; line: number }) => {
    const answer = tell({ do: 'decide', hold: hold.id, decision: 'Return to Supplier', how: { replacement: chance(0.3) }, by: manager() });
    if (!answer.ok || answer.made!.length === 0) return;
    const [draft] = answer.made!;
    const { item, left, kept } = stateOf(receipt);
    const { of, warehouse, lines } = model.document(draft);
    const good = left - kept + (slip(0.15) ? 1 : 0);
    const rest = good > 0 ? some(item, chance(0.5) ? good : between(1, good)) : undefined;
    if (rest !== undefined && chance(0.4)) {
      const own = lines.map(({ line, returns, quantity, replacement }) => ({ line, returns: returns!, quantity, replacement }));
      tell({ do: 'save return', back: { id: draft, of: of!, warehouse, date: today(), lines: [...own, { returns: receipt.line, quantity: rest }] }, by: 'manager' });
      tell({ do: 'post document', document: draft, by: 'manager' });
      tell({ do: 'save return', back: { id: draft, of: of!, warehouse, date: today(), lines: own }, by: 'manager' });
    }
    tell({ do: 'post document', document: draft, by: 'manager' });
    if (rest === undefined) return;
    const as = newId('D');
    const back = { id: as, of: of!, warehouse, date: today(), lines: [{ returns: receipt.line, quantity: rest }] };
    if (tell({ do: 'save return', back, by: 'manager' }).ok) tell({ do: 'post document', document: as, by: 'manager' });
  };
  /** A scrap that is taken back when all of the receipt line went back already: nothing of the hold can go there. */
  const tellTooLateReturn = (hold: Hold, receipt: { id: string; line: number }) => {
    const { item, warehouse } = hold;
    const lying = chance(0.7) ? tell({ do: 'decide', hold: hold.id, decision: 'Return to Supplier', how: {}, by: manager() }) : undefined;
    const answer = tell({ do: 'decide', hold: hold.id, decision: 'Scrap', how: {}, by: manager() });
    if (!answer.ok) return;
    const as = newId('D');
    const { left } = stateOf(receipt);
    const back = { id: as, of: receipt.id, warehouse: warehouse!, date: today(), lines: [{ returns: receipt.line, quantity: some(item, chance(0.8) ? left : between(1, left)) }] };
    if (left > 0 && tell({ do: 'save return', back, by: 'manager' }).ok) tell({ do: 'post document', document: as, by: 'manager' });
    if (!on('reversal')) return;
    tell({ do: 'reverse', movement: answer.made![0], as: newId('M'), date: today(), by: 'manager' });
    if (lying?.ok && lying.made!.length > 0) tell({ do: 'post document', document: lying.made![0], by: 'manager' });
    tell({ do: 'decide', hold: hold.id, decision: 'Return to Supplier', how: {}, by: manager() });
    // One of the ways on.
    if (chance(0.5)) tell({ do: 'decide', hold: hold.id, decision: 'Use as Is', how: { note: 'It went back in the place of another' }, by: manager() });
  };
  /** So many others in stock that they could go in the place of what the receipt brought. */
  const findOthers = ({ item, warehouse, batch }: Hold, quantity: number) => {
    if (quantity <= 0) return;
    const id = newId('M');
    const movement: DraftMovement = { id, type: 'receipt', reason: 'found', note: 'Behind the shelf', to: warehouse!, date: today(), lines: [{ item, ...(batch === null ? {} : { batch }), quantity: some(item, quantity) }] };
    tell({ do: 'save', movement, by: 'manager' });
    if (tell({ do: 'post', movement: id, by: 'manager' }).ok) wasPosted(id);
  };
  const tellBack = () => {
    const openHolds = () => quality.holds().map((id) => quality.hold(id)).filter((one) => one.status === 'open' && goesBack(one));
    const waiting = unfinished().filter(goesBack);
    if (waiting.length > 0 && chance(0.2)) return tellGoodReturn(receiptOf(pick(waiting))!);
    // Few goods come for an order, so those are looked at first.
    if (waiting.length > 0 && openHolds().length === 0) inspect(pick(waiting), true);
    const holds = openHolds();
    if (holds.length === 0) return;
    const hold = pick(holds);
    const receipt = receiptOf(hold)!;
    const { left, kept } = stateOf(receipt);
    if (chance(0.7)) findOthers(hold, left);
    if (left > kept && chance(0.6)) tellMixedReturn(hold, receipt);
    else if (chance(0.3)) tellGoodReturn(receipt);
    else tellTooLateReturn(hold, receipt);
  };
  // ---- To the workshop and back ----

  const issuesOf = (order: string) => making.issues().map((id) => making.issue(id)).filter((issue) => issue.order === order);
  /** The holds that gave something to an order, and the order still has some of it. */
  const outWith = (order: string) => {
    const out = new Map<string, number>();
    for (const { status, kind, lines } of issuesOf(order)) {
      if (status !== 'posted') continue;
      for (const { hold, item, baseQuantity } of lines) if (hold !== undefined) out.set(hold, (out.get(hold) ?? 0) + (kind === 'issue' ? 1 : -1) * inSteps(item!, baseQuantity!));
    }
    return [...out].filter(([, count]) => count > 0).map(([hold]) => hold);
  };
  const postMaterials = (id: string) => tell({ do: 'post material issue', issue: id, by: 'manager' }).ok;
  const reverseMaterials = (document: string) => void (on('reversal') && tell({ do: 'reverse made', document, as: newId('R'), date: today(), by: 'manager' }));
  /** What a hold has goes to the workshop, with others of the same item or without. */
  const sendToWorkshop = (orders: string[]) => {
    const holds = quality.holds().map((id) => quality.hold(id)).filter(({ isGoods, status }) => isGoods && status === 'open');
    if (holds.length === 0) return;
    const needs = (order: string, item: string) => making.order(order).materials.some((one) => one.item === item);
    const wanted = holds.filter(({ item }) => orders.some((order) => needs(order, item)));
    const { id, item, warehouse, batch } = pick(wanted.length > 0 ? wanted : holds);
    const those = orders.filter((order) => needs(order, item));
    const order = pick(those.length > 0 ? those : orders);
    for (let times = chance(0.4) ? 2 : 1; times > 0; times--) {
      const { left, status } = quality.hold(id);
      if (status !== 'open') return;
      const answer = tell({ do: 'decide', hold: id, decision: 'Rework', how: { order, quantity: partOf(item, left) }, by: manager() });
      if (answer.ok) answer.made!.forEach(postMaterials);
    }
    const there = inSteps(item, model.available(item, warehouse!).free);
    if (there <= 0 || !chance(0.5)) return;
    const issue = newId('I');
    const line = { item, ...(batch === null ? {} : { batch }), quantity: some(item, between(1, Math.min(there, 5))) };
    if (tell({ do: 'save material issue', issue: { id: issue, kind: 'issue', order, warehouse: warehouse!, date: today(), lines: [line] }, by: 'manager' }).ok) postMaterials(issue);
  };
  /** By the button, lowered or not, or by hand without a word about the hold. */
  const bringBack = (order: string): string[] => {
    if (chance(0.25)) {
      const { item, warehouse, batch } = quality.hold(pick(outWith(order)));
      const used = making.order(order).materials.filter((one) => one.item === item).reduce((all, one) => all + inSteps(item, one.used), 0);
      if (used <= 0) return [];
      const id = newId('I');
      const line = { item, ...(batch === null ? {} : { batch }), quantity: some(item, between(1, used)) };
      return tell({ do: 'save material issue', issue: { id, kind: 'return', order, warehouse: warehouse!, date: today(), lines: [line] }, by: 'manager' }).ok && postMaterials(id) ? [id] : [];
    }
    const answer = tell({ do: 'return materials', order, as: newId('I'), by: 'manager' });
    return (answer.ok ? answer.made! : []).filter((id) => {
      const { warehouse, lines } = making.issue(id);
      if (chance(0.6)) {
        const kept = lines.filter(({ hold }) => chance(hold === undefined ? 0.6 : 0.9));
        const lowered = kept.map(({ line, material, item, batch, quantity }) => ({ line, material, item, batch, quantity: partOf(item!, quantity) }));
        if (lowered.length > 0) tell({ do: 'save material issue', issue: { id, kind: 'return', order, warehouse, date: today(), lines: lowered }, by: 'manager' });
      }
      // One that is left lying holds what is on it.
      return chance(0.85) && postMaterials(id);
    });
  };
  const tellWorkshop = () => {
    const orders = making.orders().filter((order) => making.order(order).status === 'released');
    if (orders.length === 0) return;
    const busy = orders.filter((order) => outWith(order).length > 0);
    if (busy.length === 0 || chance(0.4)) return sendToWorkshop(orders);
    const order = pick(busy);
    const back = bringBack(order);
    if (back.length === 0) return;
    // Some of it is decided before the return is reversed.
    const [hold] = making.issue(pick(back)).lines.flatMap((one) => one.hold ?? []);
    let isDecided = false;
    if (hold !== undefined && chance(0.4) && quality.hold(hold).status === 'open') {
      isDecided = tell({ do: 'decide', hold, decision: 'Use as Is', how: { note: 'It is good now', ...(chance(0.5) ? { quantity: partOf(quality.hold(hold).item, quality.hold(hold).left) } : {}) }, by: manager() }).ok;
    }
    // The issues that gave it out, before the return and after it.
    const issued = () => issuesOf(order).filter(({ kind, status, lines }) => kind === 'issue' && status === 'posted' && lines.some((one) => one.hold !== undefined)).map(({ id }) => id);
    if (chance(0.3) && issued().length > 0) reverseMaterials(pick(issued()));
    if (chance(isDecided ? 0.8 : 0.4)) reverseMaterials(pick(back));
    const others = issuesOf(order).filter(({ kind, status, lines }) => kind === 'issue' && status === 'posted' && lines.every((one) => one.hold === undefined)).map(({ id }) => id);
    if (chance(0.2) && others.length > 0) reverseMaterials(pick(others));
  };
  /** A draft that was left lying, though the goods may be decided by now. */
  const tellOldDraft = () => {
    const isIts = ({ status, lines }: { status: string; lines: { hold?: string }[] }) => status === 'draft' && lines.some(({ hold }) => hold !== undefined);
    const drafts = [
      ...model.movements().filter((id) => isIts(model.movement(id))), ...model.documents().filter((id) => isIts(model.document(id))), ...making.issues().filter((id) => isIts(making.issue(id))),
    ];
    if (drafts.length === 0) return;
    const draft = pick(drafts);
    if (chance(0.7)) goOnWith(draft);
    else if (model.documents().includes(draft)) tell({ do: 'delete document', document: draft, by: 'manager' });
    else if (making.issues().includes(draft)) tell({ do: 'delete material issue', issue: draft, by: 'manager' });
  };
  const tellTakeBack = () => {
    const scrapped = quality.holds().map((id) => quality.hold(id)).filter(isReady).flatMap(({ id, isGoods, status, decisions }) => (
      decisions.flatMap((one, index) => ((one.decision === 'Scrap' && !isGoods && !one.takenBack && status !== 'cancelled') || slip(0.02) ? [{ hold: id, decision: index + 1 }] : []))
    ));
    if (scrapped.length > 0) tell({ do: 'take back', ...pick(scrapped), by: manager() });
  };

  // ---- Blocked batches ----

  const tellBlock = () => {
    const blocked = quality.blocked();
    if (blocked.length > 0 && chance(0.6)) {
      const { item, batch } = pick(blocked);
      return void tell({ do: 'unblock batch', item, batch, by: manager() });
    }
    const { item, number } = pick(batches);
    if (items.some(({ code }) => code === item)) tell({ do: 'block batch', item, batch: number, reason: slip(0.05) ? '' : 'It does not hold', by: manager() });
  };

  // ---- What is missing while goods for the order wait ----

  const tellMissing = () => {
    const [item, supplier] = ['SEAL', 'SU2'];
    const its = batches.filter((one) => one.item === item).map(({ number }) => number);
    if (its.length === 0) return;
    const [sale, purchase, receipt] = [newId('S'), newId('P'), newId('D')];
    const warehouse = pick(['WH1', 'WH2']);
    const free = inSteps(item, model.available(item, warehouse).free);
    const quantity = between(2, 12);
    const press = () => {
      const answer = tell({ do: 'request missing', order: sale, as: newId('R'), by: 'sales' });
      // Its draft counts at the next press.
      if (answer.ok && chance(0.6)) for (const request of answer.made!) tell({ do: 'delete request', request, by: 'sales' });
    };
    const head = { date: today(), lines: [{ item, quantity: some(item, Math.max(0, free) + quantity), price: 1, warehouse }] };
    if (!tell({ do: 'save order', order: { id: sale, kind: 'sales', partner: 'CU1', reserve: 'by hand', ...head }, by: 'sales' }).ok || !tell({ do: 'confirm', order: sale, by: 'sales' }).ok) return;
    const wanted = [{ ...head.lines[0], quantity: some(item, quantity), for: { order: sale, line: 1 } }];
    if (!tell({ do: 'save order', order: { id: purchase, kind: 'purchase', partner: supplier, date: today(), lines: wanted }, by: 'purchasing' }).ok) return;
    if (!tell({ do: 'confirm', order: purchase, by: 'purchasing' }).ok) return;
    const [first, second] = [pick(its), pick(its)];
    const part = between(1, quantity - 1);
    const lines = [[first, part], [second, chance(0.7) ? quantity - part : 1]].map(([batch, count]) => ({ order: purchase, orderLine: 1, quantity: some(item, Number(count)), batch: String(batch) }));
    const isSaved = tell({ do: 'save document', document: { id: receipt, kind: 'receipt', partner: supplier, warehouse, date: today(), lines }, by: 'manager' }).ok;
    if (!isSaved || !tell({ do: 'post document', document: receipt, by: 'manager' }).ok) return;
    if (chance(0.5)) press();
    if (!tell({ do: 'block batch', item, batch: first, reason: 'It does not hold', by: manager() }).ok) return press();
    press();
    if (chance(0.5) && tell({ do: 'unblock batch', item, batch: first, by: manager() }).ok) press();
  };

  return [
    [30, tellInspection],
    ...(does('plans') ? [[2, tellPlan], [2, tellItemPlan]] satisfies [number, () => void][] : []),
    ...(does('holds') ? [[7, tellAside]] satisfies [number, () => void][] : []),
    ...(does('decisions') ? [[22, tellDecision], [4, tellOldDraft], [4, tellTakeBack]] satisfies [number, () => void][] : []),
    ...(does('decisions') && does('back from a hold') ? [[18, tellBack]] satisfies [number, () => void][] : []),
    ...(does('decisions') && does('back from the workshop') ? [[12, tellWorkshop]] satisfies [number, () => void][] : []),
    ...(does('blocked batches') ? [[3, tellBlock]] satisfies [number, () => void][] : []),
    ...(requests && does('missing while it waits') ? [[5, tellMissing]] satisfies [number, () => void][] : []),
  ];
}
