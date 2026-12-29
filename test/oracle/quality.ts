/**
 * Inspection and goods that are not OK: rules 201 to 220 of docs/stages/06-quality/design.md, written from the design alone. It goes
 * on from the stock rules in `stock.ts`, buying and selling in `trade.ts` and making in `making.ts`. ⛔ A card that writes posting
 * code does not edit it.
 *
 * It keeps inspections, holds and decisions. What waits, what is held and what is left of a hold are added up from them when they are
 * asked for.
 */
import { formatDecimal, parseDecimal, PLACES, roundHalfAway } from './decimal';
import type { Making } from './making';
import { ADMINISTRATOR, may, type Act, type PermissionSet } from './roles';
import { compare, keyOf, onShelf, refuse, type Day, type Decimal, type Keeper, type Kept, type Movement, type Posting, type QualityStep, type Stock } from './stock';
import type { Trade } from './trade';

/** Who does something: the sets decide whether they may, the name whom a notice reaches. */
export interface QualityPerson { user: string; sets: PermissionSet[] }

export interface PlanCheck {
  what: string;
  kind: 'yes or no' | 'measured';
  /** Of a measured one: a text. */
  unit?: string;
  lowest?: Decimal;
  highest?: Decimal;
  /** On how many it is measured; 1 when left out. */
  pieces?: number;
  /** *Calibrated device needed*. */
  device?: boolean;
}
export interface InspectionPlan {
  /** Its name. */
  id: string;
  /** How much to look at; 100 when left out. */
  percent?: Decimal;
  /** In base units. */
  atLeast?: number;
  responsible: string;
  checks?: PlanCheck[];
  active?: boolean;
}
/** The plans of an item. One that is left out is not there. */
export interface ItemPlans { received?: string; made?: string; returned?: string }

export type RowResult = 'OK' | 'not OK' | 'does not apply';
export const HOLD_REASONS = ['material', 'machine', 'work', 'damaged on the way', 'wrong goods', 'used up in testing', 'other'];
export const DECISIONS = ['Good after All', 'Use as Is', 'Inspect Again', 'Scrap', 'Return to Supplier', 'Rework'] as const;
export type Decision = (typeof DECISIONS)[number];
export type InspectionKind = 'received' | 'returned by a customer' | 'made' | 'in stock';

export interface GoodsHere { item: string; warehouse: string; batch?: string | null; shelf?: string | null; quantity: Decimal }
export interface Deciding {
  /** What is left when left out; for the two that make a draft, less what earlier drafts for the hold have on them. */
  quantity?: Decimal;
  note?: string;
  /** For *Inspect Again*. That of the first inspection when left out. */
  plan?: string;
  /** For *Return to Supplier*: whether a replacement is wanted, and to whom when no order says so. */
  replacement?: boolean;
  supplier?: string;
  /** For *Rework*: the work order. */
  order?: string;
}

/** What an answer of this half may say besides `made` and `drafts`. */
export interface QualityAnswer {
  /** The inspections that a posting made (rule 203), or an action. */
  inspections?: string[];
  /** The hold that Finish or Hold Goods made. */
  hold?: string;
  /** Rule 218: the inspections and holds that keep goods from *Deliver* or *Issue*. */
  keptBy?: string[];
  /** Rule 218: the blocked batches that they leave where they are. */
  blocked?: { item: string; batch: string }[];
  /** Rule 218: lines on a new bill of which something waits or is held. */
  notSettled?: ({ order: string; line: number } | { movement: string; line: number })[];
  /** Rule 212: less is usable now than is reserved. */
  reservedBeyond?: true;
  /** Rule 215: how much of a blocked batch is on hand. */
  onHand?: { warehouse: string; quantity: string }[];
  /** *Accept*: what it finished, what it left alone and why, and how many it did not look at. */
  accepted?: string[];
  leftAlone?: { inspection: string; says: string }[];
  more?: number;
}
export interface QualityRefusal {
  /** Rules 204, 211 and 217: the inspections and holds in the way, and whom to ask. */
  keptBy?: string[];
  ask?: string[];
  /** Rule 216: the document that took goods from a hold. */
  tookFromHold?: string;
  /** Rule 216: with it, where what that document took came back and was decided since: a return to the supplier is the way that is left. */
  onlyReturn?: true;
  /** Rule 213: the drafts of the hold that have all of it already. */
  drafts?: string[];
  /** Rule 213: the returns that left nothing of a receipt line to send back from its hold. */
  broughtBack?: string[];
  /** Rule 214: the holds of which a work order still has goods that this would bring back as if they were others. */
  outFrom?: string[];
  /** Rule 214: the returns that are reversed before the issue of a *Rework* whose goods they brought back. */
  returnedBy?: string[];
  /** Rule 213: with rule 204, for a return that names no hold and asks for more than what neither waits nor is held of its receipt line. */
  fromItsHold?: true;
}
export interface HoldNotice { to: string; hold: string }

/** Rule 206: why nothing may be measured with a machine today, or `null`. */
export type CheckDevice = (device: string) => string | null;

interface StoredPlan extends Required<Omit<InspectionPlan, 'percent' | 'checks'>> { percent: bigint; checks: PlanCheck[] }
interface Row {
  row: number; what: string; piece: number | null; kind: PlanCheck['kind']; unit: string | null; lowest: bigint | null; highest: bigint | null; deviceNeeded: boolean;
  value: bigint | null; result: RowResult | null; device: string | null; note: string | null; picture: string | null;
}
/** The posted document and line that goods or pieces came from. The line of a report is 0. */
interface Source { document: string; line: number }
interface Subject {
  /** Goods in stock, or pieces at an operation. */
  isGoods: boolean;
  source: Source | null; item: string; warehouse: string | null; batch: string | null; quantity: bigint;
  /** Rule 389: where the goods are. Of a hold of which nothing is left: none. */
  shelf?: string;
  /** The supplier or the customer. */
  partner: string | null;
  order: string | null;
  /** The `line` of an operation. */
  operation: number | null;
}
interface StoredInspection extends Subject {
  id: string; number: number; kind: InspectionKind;
  /** The hold that sent it back. */
  hold: string | null;
  plan: string; planNote: string | null; toLookAt: bigint | null; status: 'open' | 'in progress' | 'done' | 'cancelled'; inspector: string | null;
  startedAt: number | null; finishedAt: number | null; accepted: bigint | null; rejected: bigint | null; sourceReversed: boolean; rows: Row[];
  /** The ledger rows with which its pieces came into stock. */
  ledgerRow: number | null;
}
interface StoredDecision {
  /** Of a *Rework*: less what returns have brought back of it (rule 214). */
  decision: Decision; quantity: bigint;
  /** Those returns, and what each took off it. */
  broughtBack: { document: string; quantity: bigint }[];
  note: string | null; date: Day;
  /** The document or the inspection that it made. */
  document: string | null;
  takenBack: boolean;
  ledgerRow: number | null;
  /** Of a *Scrap* of pieces that were done outside: whether the supplier is paid for them, and the day of *Take Back*. */
  isPaid?: boolean;
  takenBackOn?: Day;
}
interface StoredHold extends Subject {
  id: string; number: number; inspection: string | null; reason: string; what: string; responsible: string | null; madeAt: number; cancelled: boolean; decisions: StoredDecision[];
  /** Their names. */
  pictures: string[];
}

const ONE = 10n ** BigInt(PLACES);
const HUNDRED = 100n * ONE;
const MAX_CHECKS = 50;
const MAX_ROWS = 200;
const MAX_ACCEPTED = 100;
const ADMIN: QualityPerson = { user: 'admin', sets: ADMINISTRATOR };
const smaller = (a: bigint, b: bigint) => (a < b ? a : b);
const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);
const isUnfinished = ({ status }: StoredInspection) => status === 'open' || status === 'in progress';

export function createQuality(stock: Stock['inside'], trade: Trade['inside'], making: Making['inside'], checkDevice: CheckDevice) {
  const { now, dayOf, known, itemOf, stepOf, limitDecimals, quality } = stock;
  const { set, put, act } = stock.undo;
  const today = () => dayOf(now());

  const plans = new Map<string, StoredPlan>();
  const itemPlans = new Map<string, ItemPlans>();
  /** *Received without inspection*, by item and supplier. */
  const trusted = new Set<string>();
  const inspections = new Map<string, StoredInspection>();
  const holds = new Map<string, StoredHold>();
  const blocks = new Map<string, { since: number; reason: string; by: string }>();
  const keepers = new Map<string, string>();
  const notices: HoldNotice[] = [];

  // ---- Looking things up ----

  const allow = ({ user, sets }: QualityPerson, wanted: Act) => {
    if (!may(sets, wanted)) refuse('role', `${user} (${sets.join(', ')}) may not ${wanted}`);
  };
  const planOf = (id: string) => known(plans.get(id), `plan ${id}`);
  const activePlan = (id: string) => (planOf(id).active ? planOf(id) : refuse(201, `The plan ${id} is not active`));
  const inspectionOf = (id: string) => known(inspections.get(id), `inspection ${id}`);
  const holdOf = (id: string) => known(holds.get(id), `hold ${id}`);

  // ---- The words of the design ----

  const inForce = ({ decisions }: StoredHold) => decisions.filter(({ takenBack }) => !takenBack);
  const leftOf = (hold: StoredHold) => (hold.cancelled ? 0n : hold.quantity - sum(inForce(hold).map(({ quantity }) => quantity)));
  const statusOf = (hold: StoredHold) => (hold.cancelled ? 'cancelled' : leftOf(hold) === 0n ? 'decided' : 'open');
  /** Good after all and the like, of one kind. */
  const decidedAs = (hold: StoredHold, decision: Decision) => sum(inForce(hold).filter((one) => one.decision === decision).map(({ quantity }) => quantity));

  /** What waits and what is held in stock. */
  const keepersInStock = (): Keeper[] => {
    const of = (one: Subject & { id: string }, quantity: bigint, waits: boolean, ask: string | null) => (
      { document: one.id, item: one.item, warehouse: one.warehouse!, batch: one.batch, ...onShelf(one.shelf), quantity, waits, ask }
    );
    return [
      ...[...inspections.values()].filter((one) => one.isGoods && isUnfinished(one)).map((one) => of(one, one.quantity, true, planOf(one.plan).responsible)),
      ...[...holds.values()].filter((one) => one.isGoods && leftOf(one) > 0n).map((one) => of(one, leftOf(one), false, one.responsible)),
    ];
  };
  /** Pieces count while the report that made them is in force. */
  const isReported = ({ isGoods, source }: Subject) => !isGoods && making.reportOf(source!.document).status === 'posted';
  /** The receipt line that brought pieces of work done outside. */
  const receivedBy = ({ isGoods, source }: Subject) => (isGoods ? undefined : making.reportOf(source!.document).received);
  const piecesAt = (order: string, operation: number) => {
    const isHere = (one: Subject) => isReported(one) && one.order === order && one.operation === operation;
    const waiting = [...inspections.values()].filter((one) => isHere(one) && isUnfinished(one));
    const here = [...holds.values()].filter(isHere);
    const held = here.filter((one) => leftOf(one) > 0n);
    return {
      toInspect: sum(waiting.map(({ quantity }) => quantity)), held: sum(held.map(leftOf)), scrapped: sum(here.map((one) => decidedAs(one, 'Scrap'))),
      keptBy: [...waiting, ...held].map(({ id }) => id),
    };
  };

  /** Every quantity that an action asks for. */
  const quantityFor = (item: string, asked: Decimal, rule: number, least: 0n | 1n = 1n) => {
    const quantity = limitDecimals(asked, rule, 'The quantity');
    if (quantity < least || quantity % stepOf(itemOf(item)) !== 0n) refuse(rule, `Not a quantity of ${item}: ${asked}`);
    return quantity;
  };

  // ---- Plans ----

  /** Rule 201. */
  const rowsOf = ({ checks }: Pick<StoredPlan, 'checks'>) => checks.reduce((rows, { kind, pieces = 1 }) => rows + (kind === 'measured' ? pieces : 1), 0);
  const checkOfPlan = ({ what, kind, lowest, highest, pieces = 1 }: PlanCheck) => {
    if (kind === 'yes or no') return;
    if (lowest === undefined && highest === undefined) refuse(201, `*${what}* has neither a lowest nor a highest value`);
    const [least, most] = [lowest, highest].map((limit) => (limit === undefined ? null : limitDecimals(limit, 201, 'A limit')));
    if (least !== null && most !== null && least > most) refuse(201, `The lowest value of *${what}* is above the highest`);
    if (!Number.isInteger(pieces) || pieces < 1 || pieces > 20) refuse(201, `*${what}* is measured on 1 to 20 pieces, not ${pieces}`);
  };
  /** What holds a plan: an item, a bill or a work order. */
  const namedBy = (plan: string, wantedBill: (status: string) => boolean, wantedOrder: (order: { status: string; revision: number }) => boolean) => {
    const item = [...itemPlans].find(([, own]) => Object.values(own).includes(plan));
    const onOperation = ({ operations }: { operations: { plan: string | null }[] }) => operations.some((one) => one.plan === plan);
    const bill = [...making.bills.values()].find((one) => wantedBill(one.status) && onOperation(one));
    const order = [...making.orders.values()].find((one) => wantedOrder(one) && onOperation(one));
    return item?.[0] ?? bill?.id ?? order?.id;
  };
  const savePlan = ({ id, percent = 100, atLeast = 0, responsible, checks = [], active = true }: InspectionPlan, by: QualityPerson) => {
    allow(by, 'write an inspection plan');
    if (checks.length > MAX_CHECKS) refuse(201, `A plan has at most ${MAX_CHECKS} checks, not ${checks.length}`);
    checks.forEach(checkOfPlan);
    if (rowsOf({ checks }) > MAX_ROWS) refuse(201, `The checks make more than ${MAX_ROWS} rows: ${rowsOf({ checks })}`);
    const share = limitDecimals(percent, 201, 'The percentage');
    if (share < 0n || share > HUNDRED || share % 1000n !== 0n) refuse(201, `Not a percentage with at most 2 decimals: ${percent}`);
    if (!Number.isInteger(atLeast) || atLeast < 0) refuse(201, `*At least* is a whole number from 0, not ${atLeast}`);
    if (!responsible) refuse(201, 'A plan has a responsible person');
    const isLive = ({ status, revision }: { status: string; revision: number }) => status === 'released' || (status === 'draft' && revision > 0);
    const name = active ? undefined : namedBy(id, (status) => status !== 'retired', isLive);
    if (name !== undefined) refuse(201, `${name} names the plan ${id}`);
    put(plans, id, { id, percent: share, atLeast, responsible, active, checks: structuredClone(checks) });
  };
  const deletePlan = (id: string, by: QualityPerson) => {
    allow(by, 'write an inspection plan');
    planOf(id);
    const name = namedBy(id, () => true, () => true) ?? [...inspections.values()].find((one) => one.plan === id)?.id;
    if (name !== undefined) refuse(201, `${name} names the plan ${id}`);
    plans.delete(id);
  };
  /** Rule 201: how much to look at. */
  const lookAt = ({ percent, atLeast }: Pick<StoredPlan, 'percent' | 'atLeast'>, quantity: bigint) => {
    const share = ((quantity * percent + HUNDRED * ONE - 1n) / (HUNDRED * ONE)) * ONE;
    const least = BigInt(atLeast) * ONE;
    return smaller(share > least ? share : least, quantity);
  };

  // ---- Inspections and holds are made ----

  const newInspection = (subject: Subject & Pick<StoredInspection, 'kind' | 'plan'>, hold: string | null = null) => {
    const number = inspections.size + 1;
    const id = `IN-${String(number).padStart(6, '0')}`;
    put(inspections, id, {
      ...subject, id, number, hold, planNote: null, toLookAt: null, status: 'open', inspector: null, startedAt: null, finishedAt: null, accepted: null, rejected: null,
      sourceReversed: false, rows: [], ledgerRow: null,
    });
    return id;
  };
  const newHold = (subject: Subject & Pick<StoredHold, 'inspection' | 'reason' | 'what' | 'responsible' | 'pictures'>, maker: string) => {
    const number = holds.size + 1;
    const id = `HG-${String(number).padStart(6, '0')}`;
    put(holds, id, { ...subject, id, number, madeAt: now(), cancelled: false, decisions: [] });
    // Rule 220.
    if (subject.responsible !== null && subject.responsible !== maker) notices.push({ to: subject.responsible, hold: id });
    return id;
  };
  const subjectOf = ({ isGoods, source, item, warehouse, batch, shelf, partner, order, operation }: Subject, quantity: bigint): Subject => (
    { isGoods, source, item, warehouse, batch, ...onShelf(shelf), partner, order, operation, quantity }
  );
  /** Rule 389: a hold of which nothing is left names no shelf. */
  const leaveShelf = (hold: StoredHold) => {
    if (hold.shelf && leftOf(hold) === 0n) set(hold, { shelf: undefined });
  };

  // ---- What happens to accepted goods and pieces ----

  /** Rule 211: an inspection or a hold of pieces needs its order released. */
  const mustBeReleased = ({ isGoods, order }: Subject) => {
    const { id, status } = isGoods ? { id: '', status: 'released' } : making.orderOf(order!);
    if (status !== 'released') refuse(211, `${id} is ${status}`);
  };
  /**
   * What was accepted, or decided to be good: rule 207 for goods, rule 211 for pieces, of which those of the last operation come into
   * stock. Gives the ledger row that did it. Nothing may refuse after it.
   */
  const letGo = ({ isGoods, source, item, warehouse, batch, order, operation }: Subject, quantity: bigint): number | null => {
    if (quantity === 0n) return null;
    if (isGoods) {
      const receipt = source && trade.documents.get(source.document);
      if (receipt?.kind !== 'receipt') return null;
      const line = receipt.posted.find((one) => one.line === source!.line)!;
      trade.reserveReceived(warehouse!, [{ ...line, base: quantity }]);
      return null;
    }
    const its = making.orderOf(order!);
    if (making.reportedOf(its.operations).at(-1)!.line !== operation) return null;
    stock.checkDate(today());
    // Rule 276: work done outside comes in where it was received.
    const into = making.reportOf(source!.document).received?.warehouse ?? its.to;
    stock.checkWarehouse(into);
    const made = { date: today(), item, warehouse: into, batch, ...onShelf(stock.shelves.usual(item, into)), quantity, reason: 'made', line: 0, reverses: null };
    stock.write(source!.document, [made]);
    making.reserveMade(its, [made]);
    return stock.ledger.length;
  };

  // ---- Inspecting ----

  /** Rule 205. */
  const begin = (one: StoredInspection, by: QualityPerson) => {
    const plan = planOf(one.plan);
    const pieces = (wanted: number) => (itemOf(one.item).decimals === 0 ? Math.min(wanted, Number(one.quantity / ONE)) : wanted);
    const limit = (value: Decimal | undefined) => (value === undefined ? null : parseDecimal(value));
    const rows = plan.checks.flatMap(({ what, kind, unit, lowest, highest, pieces: wanted = 1, device = false }) =>
      Array.from({ length: kind === 'measured' ? pieces(wanted) : 1 }, (_, index) => ({
        what, piece: kind === 'measured' ? index + 1 : null, kind, unit: unit ?? null, lowest: limit(lowest), highest: limit(highest), deviceNeeded: device,
        value: null, result: null, device: null, note: null, picture: null,
      }))).map((row, index): Row => ({ row: index + 1, ...row }));
    set(one, { status: 'in progress', inspector: by.user, startedAt: now(), toLookAt: lookAt(plan, one.quantity), rows });
  };
  const start = (id: string, by: QualityPerson) => {
    allow(by, 'inspect goods');
    const one = inspectionOf(id);
    if (one.status === 'in progress') refuse(205, `${id} is started already, by ${one.inspector}`);
    if (one.status !== 'open') refuse(205, `${id} is ${one.status}`);
    begin(one, by);
  };
  const choosePlan = (id: string, plan: string, note: string, by: QualityPerson) => {
    allow(by, 'choose another plan');
    const one = inspectionOf(id);
    if (!isUnfinished(one)) refuse(205, `${id} is ${one.status}`);
    if (!note.trim()) refuse(205, 'Another plan needs a note');
    activePlan(plan);
    set(one, { plan, planNote: note, status: 'open', rows: [], toLookAt: null, inspector: null, startedAt: null });
  };
  /** Rule 206. What is left out stays as it is. */
  const fillRow = (id: string, number: number, given: { value?: Decimal | null; result?: RowResult | null; device?: string | null; note?: string | null; picture?: string | null }, by: QualityPerson) => {
    allow(by, 'inspect goods');
    const one = inspectionOf(id);
    if (one.status !== 'in progress') refuse(205, `${id} is ${one.status}`);
    const row = known(one.rows.find((other) => other.row === number), `row ${number} of ${id}`);
    const after = {
      ...row, note: given.note === undefined ? row.note : given.note, device: given.device === undefined ? row.device : given.device,
      picture: given.picture === undefined ? row.picture : given.picture,
    };
    if (row.kind === 'measured') {
      if (given.result !== undefined) refuse(206, 'The program says whether a measured value is OK');
      if (given.value !== undefined) after.value = given.value === null ? null : limitDecimals(given.value, 206, 'The value');
      const { value, lowest, highest } = after;
      after.result = value === null ? null : (lowest !== null && value < lowest) || (highest !== null && value > highest) ? 'not OK' : 'OK';
    } else {
      if (given.value !== undefined) refuse(206, `Row ${number} is not measured`);
      if (given.result !== undefined) after.result = given.result;
    }
    // Looked at when a value or a device is saved, and not again later.
    const isSaved = given.device !== undefined || given.value !== undefined || given.result !== undefined;
    if (row.deviceNeeded && isSaved && (after.result !== null || after.device !== null)) {
      const why = after.device === null ? 'A calibrated device is needed' : checkDevice(after.device);
      if (why !== null) refuse(206, why);
    }
    set(row, after);
  };

  /** Rule 207. */
  const finish = (id: string, { rejected: asked = 0, reason, what = '', pictures = [] }: { rejected?: Decimal; reason?: string; what?: string; pictures?: string[] }, by: QualityPerson) => {
    allow(by, 'inspect goods');
    const one = inspectionOf(id);
    if (!isUnfinished(one)) refuse(207, `${id} is ${one.status} already`);
    mustBeReleased(one);
    if (one.status === 'open') begin(one, by);
    const rejected = quantityFor(one.item, asked, 207, 0n);
    if (rejected > one.quantity) refuse(207, `${asked} rejected of ${formatDecimal(one.quantity)}`);
    if (rejected < one.quantity && one.rows.some(({ result }) => result === null)) refuse(207, 'A row has no result');
    if (one.rows.some(({ result, note }) => result === 'not OK' && !note?.trim())) refuse(207, 'A row that is not OK needs a note');
    if (rejected === 0n && one.rows.some(({ result }) => result === 'not OK')) refuse(207, 'Something is not OK and nothing is rejected');
    if (rejected > 0n && !HOLD_REASONS.includes(reason ?? '')) refuse(207, 'What is rejected needs a reason');
    if (rejected === 0n && (reason || what.trim() || pictures.length > 0)) refuse(207, 'It says what is wrong, and nothing is rejected');

    const accepted = one.quantity - rejected;
    set(one, { status: 'done', finishedAt: now(), accepted, rejected });
    const { responsible } = planOf(one.plan);
    const taken = one.rows.flatMap(({ result, picture }) => (result === 'not OK' && picture !== null ? [picture] : []));
    const hold = rejected > 0n ? { hold: newHold({ ...subjectOf(one, rejected), inspection: id, reason: reason!, what, responsible, pictures: [...taken, ...pictures] }, by.user) } : {};
    set(one, { ledgerRow: letGo(one, accepted) });
    return hold;
  };
  /** Each in a transaction of its own. */
  const accept = (ids: string[], by: QualityPerson) => {
    const accepted: string[] = [];
    const leftAlone: { inspection: string; says: string }[] = [];
    for (const id of ids.slice(0, MAX_ACCEPTED)) {
      const answer = act(() => {
        const { status, plan } = inspectionOf(id);
        if (status !== 'open') refuse(207, `${id} is ${status}`);
        if (planOf(plan).checks.length > 0) refuse(207, `The plan ${plan} has checks`);
        finish(id, {}, by);
      });
      if (answer.ok) accepted.push(id);
      else leftAlone.push({ inspection: id, says: answer.says });
    }
    const more = ids.length - MAX_ACCEPTED;
    return { accepted, ...(leftAlone.length > 0 ? { leftAlone } : {}), ...(more > 0 ? { more } : {}) };
  };

  /** Rule 208. */
  const split = (id: string, asked: Decimal, by: QualityPerson) => {
    allow(by, 'inspect goods');
    const one = inspectionOf(id);
    if (one.status !== 'open') refuse(208, `${id} is ${one.status}`);
    const quantity = quantityFor(one.item, asked, 208);
    if (quantity >= one.quantity) refuse(208, `${asked} is not below ${formatDecimal(one.quantity)}`);
    set(one, { quantity: one.quantity - quantity });
    const { kind, plan, planNote, hold } = one;
    const part = newInspection({ ...subjectOf(one, quantity), kind, plan }, hold);
    set(inspectionOf(part), { planNote });
    return { inspections: [part] };
  };

  // ---- By hand ----

  /** Rules 209 and 212: goods in stock, at most what is *usable here*. */
  const goodsHere = ({ item, warehouse, batch = null, shelf, quantity: asked }: GoodsHere, rule: number): Subject => {
    if (shelf) stock.shelves.check(shelf, warehouse, false);
    const quantity = quantityFor(item, asked, rule);
    const there = stock.usableHere({ item, warehouse, batch, shelf });
    if (quantity > there) refuse(rule, `${formatDecimal(there)} ${item} in ${warehouse}${shelf ? ` ${shelf}` : ''} neither wait nor are held, not ${asked}`);
    return { isGoods: true, source: null, item, warehouse, batch, ...onShelf(shelf), quantity, partner: null, order: null, operation: null };
  };
  const isBeyond = ({ item, warehouse }: GoodsHere) =>
    (stock.usable(item, warehouse) < stock.orders.reserved(item, warehouse) ? { reservedBeyond: true as const } : {});
  const inspectGoods = (goods: GoodsHere, plan: string, by: QualityPerson) => {
    allow(by, 'inspect goods');
    const inspection = newInspection({ ...goodsHere(goods, 209), kind: 'in stock', plan: activePlan(plan).id });
    return { inspections: [inspection], ...isBeyond(goods) };
  };
  const holdGoods = (goods: GoodsHere, { reason, what = '', pictures = [] }: { reason?: string; what?: string; pictures?: string[] }, by: QualityPerson) => {
    allow(by, 'hold goods');
    if (!HOLD_REASONS.includes(reason ?? '')) refuse(212, 'Holding goods needs a reason');
    const { received, made } = itemPlans.get(goods.item) ?? {};
    const plan = received ?? made;
    const responsible = plan === undefined ? keepers.get(goods.warehouse) ?? null : planOf(plan).responsible;
    const hold = newHold({ ...goodsHere(goods, 212), inspection: null, reason: reason!, what, responsible, pictures }, by.user);
    return { hold, ...isBeyond(goods) };
  };

  /** Rule 389: puts all that waits on an inspection, or is left on a hold, on another shelf, or with `null` on none. */
  const move = (id: string, to: string | null, by: QualityPerson) => {
    allow(by, 'move what waits or is held');
    const one = inspections.get(id) ?? holdOf(id);
    const isInspection = 'rows' in one;
    if (!one.isGoods) refuse(389, `${id} is of pieces at an operation`);
    if (isInspection ? !isUnfinished(one) : statusOf(one) !== 'open') refuse(389, `${id} is ${isInspection ? one.status : statusOf(one)}`);
    if (to !== null) stock.shelves.check(to, one.warehouse!, true);
    if ((one.shelf ?? null) === to) refuse(389, `${id} is there already`);
    stock.checkDate(today());
    stock.checkWarehouse(one.warehouse!);
    const quantity = isInspection ? one.quantity : leftOf(one);
    const both = [{ shelf: one.shelf, quantity: -quantity }, { shelf: to, quantity }].map(({ shelf, ...change }) => (
      { ...change, item: one.item, warehouse: one.warehouse!, batch: one.batch, ...onShelf(shelf) }
    ));
    stock.write(id, both.map((change, line) => ({ ...change, date: today(), reason: 'moved within', line, reverses: null })), undefined, both.map((change) => ({ ...change, document: id })));
    set(one, { shelf: to ?? undefined });
  };

  // ---- Decisions ----

  /** The drafts whose lines take goods of a hold, and how much. A return of materials brings some back to it, and takes nothing. */
  const draftsFor = (hold: string) => [
    ...[...stock.movements.values()].filter(({ status }) => status === 'draft'), ...[...trade.documents.values()].filter(({ status }) => status === 'draft'),
    ...[...making.issues.values()].filter(({ status, kind }) => status === 'draft' && kind === 'issue'),
  ].flatMap(({ id, lines }) => lines.filter((line) => line.hold === hold).map((line) => ({ id, base: stock.baseOf(line) ?? 0n })));
  const documentFor = (hold: string) => {
    let count = 1;
    while ([stock.movements, trade.documents, making.issues].some((taken) => taken.has(`${hold}-${count}`))) count++;
    return `${hold}-${count}`;
  };

  /** Rule 213. */
  const decide = (id: string, decision: Decision, { quantity: asked, note, plan, replacement = false, supplier, order }: Deciding, by: QualityPerson) => {
    allow(by, 'decide on held goods');
    const hold = holdOf(id);
    if (statusOf(hold) !== 'open') refuse(213, `${id} is ${statusOf(hold)}`);
    mustBeReleased(hold);
    const makesDraft = decision === 'Return to Supplier' || decision === 'Rework';
    if (makesDraft && !hold.isGoods) refuse(213, `${decision} is for goods in stock`);
    if (decision === 'Use as Is' && !note?.trim()) refuse(213, 'Use as is needs a note');
    const drafts = makesDraft ? draftsFor(id) : [];
    const { item, batch, warehouse, source } = hold;
    const from = decision === 'Return to Supplier' && source !== null ? trade.documents.get(source.document) : undefined;
    const receipt = from?.kind === 'receipt' ? from : undefined;
    if (decision === 'Return to Supplier' && replacement && !receipt) refuse(213, `${id} did not come for an order that could ask for a replacement`);
    let offered = leftOf(hold) - sum(drafts.map(({ base }) => base));
    if (receipt) {
      const { left, broughtBack } = trade.leftToReturn(receipt, source!.line);
      if (left === 0n) trade.refuseNothingLeft(id, receipt.id, source!.line, broughtBack);
      // A rework takes nothing off the receipt line.
      offered = smaller(offered, left - sum(drafts.filter((one) => trade.documents.has(one.id)).map(({ base }) => base)));
    }
    if (asked === undefined && offered <= 0n) refuse(213, `Nothing of ${id} is left to draft: ${drafts.map((one) => one.id).join(', ')}`, { drafts: drafts.map((one) => one.id) });
    const quantity = asked === undefined ? offered : quantityFor(hold.item, asked, 213);
    if (quantity > offered) refuse(213, `${formatDecimal(offered > 0n ? offered : 0n)} of ${id} are left, not ${formatDecimal(quantity)}`);

    const write = (document: string | null, ledgerRow: number | null = null) => {
      set(hold, { decisions: [...hold.decisions, { decision, quantity, note: note ?? null, date: today(), document, takenBack: false, ledgerRow, broughtBack: [] }] });
      leaveShelf(hold);
    };
    const line = { line: 1, item, ...(batch === null ? {} : { batch }), quantity: formatDecimal(quantity), hold: id };
    const issue = (reason: string, partner?: string) => {
      const movement: Movement = { id: documentFor(id), type: 'issue', reason, from: warehouse!, ...(note === undefined ? {} : { note }), ...(partner === undefined ? {} : { partner }), lines: [] };
      put(stock.movements, movement.id, { ...movement, lines: [line], lastLine: 1, date: today(), status: 'draft' });
      stock.approval.saved(movement.id, true, true);
      return movement.id;
    };
    switch (decision) {
      case 'Good after All':
      case 'Use as Is':
        write(null);
        // Its ledger row is only known once it is written.
        set(hold.decisions.at(-1)!, { ledgerRow: letGo(hold, quantity) });
        return {};
      case 'Inspect Again': {
        const first = hold.inspection === null ? undefined : inspectionOf(hold.inspection);
        const chosen = plan ?? first?.plan ?? refuse(213, 'A hold made by hand has no plan: choose one');
        const again = newInspection({ ...subjectOf(hold, quantity), kind: first?.kind ?? 'in stock', plan: activePlan(chosen).id }, id);
        write(again);
        return { inspections: [again] };
      }
      case 'Scrap': {
        if (!hold.isGoods) {
          const received = receivedBy(hold);
          const isPaid = received && trade.paysScrapOn(received.receipt, received.line);
          // What the receipt line keeps goes down as of today (rule 13).
          if (isPaid === false) stock.checkDate(today());
          write(null);
          return isPaid === undefined ? {} : set(hold.decisions.at(-1)!, { isPaid });
        }
        const document = issue('scrap');
        // The decision is the right to it. Posting writes the decision (rule 214).
        return { made: [document], ...stock.post(document, ADMINISTRATOR) };
      }
      case 'Return to Supplier': {
        if (receipt) {
          const document = documentFor(id);
          trade.saveReturn({ id: document, of: receipt.id, warehouse: warehouse!, lines: [{ returns: source!.line, quantity: formatDecimal(quantity), replacement }] }, ADMINISTRATOR, id);
          return { made: [document] };
        }
        const bought = [...stock.movements.values()].some((one) => one.id === source?.document && one.reason === 'purchase');
        const to = supplier ?? (bought ? hold.partner ?? undefined : undefined);
        return to === undefined ? refuse(213, 'To which supplier?') : { made: [issue('returned to supplier', to)] };
      }
      case 'Rework': {
        const document = documentFor(id);
        making.saveIssue({ id: document, kind: 'issue', order: making.releasedOrder(known(order, 'the work order')).id, warehouse: warehouse!, lines: [{ ...line, line: undefined }] }, ADMINISTRATOR, [id]);
        return { made: [document] };
      }
    }
  };
  /** Rule 213: scrapped pieces are held again. `number` counts the decisions of the hold from 1. */
  const takeBack = (id: string, number: number, by: QualityPerson) => {
    allow(by, 'decide on held goods');
    const hold = holdOf(id);
    const decision = known(hold.decisions[number - 1], `decision ${number} of ${id}`);
    if (hold.cancelled) refuse(213, `${id} is cancelled`);
    if (hold.isGoods || decision.decision !== 'Scrap') refuse(213, 'Only pieces that were scrapped are taken back');
    if (decision.takenBack) refuse(213, 'It is taken back already');
    mustBeReleased(hold);
    const received = receivedBy(hold);
    if (received) trade.paysScrapOn(received.receipt, received.line);
    set(decision, { takenBack: true, takenBackOn: today() });
    // What is not paid counts as delivered again, as of today (rules 13 and 35).
    if (received && !decision.isPaid) {
      stock.checkDate(today());
      trade.checkFits(trade.documents.get(received.receipt)!.posted.filter(({ line }) => line === received.line), 35);
    }
    // What earlier operations have made again meanwhile stays, as after the reversal of a report.
    const order = making.orderOf(hold.order!);
    making.checkWanted(order, making.progress(order).find(({ operation }) => operation.line === hold.operation)!);
    making.settle(order);
  };

  // ---- Blocked batches ----

  /** Rule 215. */
  const block = (item: string, batch: string, reason: string, by: QualityPerson) => {
    allow(by, 'block a batch');
    const key = keyOf(item, batch);
    known(stock.batches.get(key), `batch ${batch} of ${item}`);
    if (!reason.trim()) refuse(215, 'Blocking a batch needs a reason');
    if (blocks.has(key)) refuse(215, `${batch} is blocked already`);
    put(blocks, key, { since: now(), reason, by: by.user });
    const there = new Map<string, bigint>();
    for (const row of stock.ledger) if (row.item === item && row.batch === batch) there.set(row.warehouse, (there.get(row.warehouse) ?? 0n) + row.quantity);
    return { onHand: [...there].filter(([, quantity]) => quantity !== 0n).sort(([a], [b]) => compare(a, b)).map(([warehouse, quantity]) => ({ warehouse, quantity: formatDecimal(quantity) })) };
  };
  const unblock = (item: string, batch: string, by: QualityPerson) => {
    allow(by, 'block a batch');
    if (!blocks.delete(keyOf(item, batch))) refuse(215, `${batch} is not blocked`);
  };

  // ---- What the earlier stages ask ----

  /** Rule 202, for a line of goods that comes in. */
  const planFor = (reason: string, item: string, partner: string | undefined) => {
    const own = itemPlans.get(item) ?? {};
    if (reason === 'purchase') return partner !== undefined && trusted.has(keyOf(item, partner)) ? undefined : own.received;
    return reason === 'returned by customer' ? own.returned : undefined;
  };
  const DECISION_OF: Record<string, Decision> = { scrap: 'Scrap', 'returned to supplier': 'Return to Supplier', 'used in making': 'Rework' };
  /** Rule 214: a return takes what it brings off the decisions *Rework* of the hold whose issues stand on the same material, the one posted last first. */
  const bringBack = (hold: StoredHold, quantity: bigint, document: string, line: number) => {
    const issueOf = (id: string) => making.issues.get(id)!;
    const { material } = issueOf(document).posted.find((one) => one.line === line)!;
    const isOnIt = (id: string) => issueOf(id).order === issueOf(document).order && issueOf(id).posted.some((one) => one.hold === hold.id && one.material === material);
    let rest = quantity;
    for (const decision of [...hold.decisions].reverse()) {
      if (decision.decision !== 'Rework' || decision.takenBack || !isOnIt(decision.document!)) continue;
      const off = smaller(rest, decision.quantity);
      if (off === 0n) break;
      rest -= off;
      set(decision, { quantity: decision.quantity - off, takenBack: decision.quantity === off, broughtBack: [...decision.broughtBack, { document, quantity: off }] });
    }
    if (rest !== 0n) throw new Error(`${document} brings ${formatDecimal(rest)} more back to ${hold.id} than its decisions gave out`);
  };
  const shelfOf = (hold: string) => holdOf(hold).shelf ?? null;
  const lineOf = (document: string, isIt: (line: { line: number; hold?: string }) => boolean) =>
    (trade.documents.get(document) ?? stock.movements.get(document) ?? making.issues.get(document))?.lines.find(isIt);
  const posting = ({ document, reason, warehouse, partner, lines }: Posting): QualityStep => {
    const kept: Kept[] = [];
    const taken: { hold: StoredHold; quantity: bigint }[] = [];
    /** Rule 214: what the workshop brings back of a *Rework*. */
    const back: { hold: StoredHold; quantity: bigint; line: number }[] = [];
    const wanted: (Posting['lines'][number] & { plan: string })[] = [];
    for (const one of lines) {
      const { line, item, batch, base, hold: id } = one;
      const plan = planFor(reason, item, partner);
      if (plan !== undefined) {
        kept.push({ document, line, item, warehouse, batch, ...onShelf(one.shelf), quantity: base });
        wanted.push({ ...one, plan });
      }
      if (id === undefined) continue;
      // Rule 214.
      const hold = holdOf(id);
      if (reason === 'brought back') {
        // Also when it was decided. How much is out from it, the order has checked.
        if (hold.cancelled) refuse(214, `${id} is cancelled`);
        if (hold.item !== item || hold.batch !== batch || hold.warehouse !== warehouse) refuse(214, `Line ${line} does not bring back the goods of ${id}`);
        back.push({ hold, quantity: base, line });
        kept.push({ document: id, line, item, warehouse, batch, ...onShelf(shelfOf(id)), quantity: base });
        continue;
      }
      if (statusOf(hold) !== 'open') refuse(214, `${id} is ${statusOf(hold)}`);
      if (hold.item !== item || hold.batch !== batch || hold.warehouse !== warehouse || !DECISION_OF[reason]) refuse(214, `Line ${line} does not take the goods of ${id}`);
      const left = leftOf(hold) - sum(taken.filter((other) => other.hold === hold).map(({ quantity }) => quantity));
      if (base > left) refuse(214, `${formatDecimal(left)} are left of ${id}, not ${formatDecimal(base)}`);
      taken.push({ hold, quantity: base });
      kept.push({ document: id, line, item, warehouse, batch, ...onShelf(shelfOf(id)), quantity: -base });
    }
    const note = () => stock.movements.get(document)?.note ?? null;
    return {
      kept,
      inspected: wanted.map(({ line }) => line),
      done: () => {
        for (const { hold, quantity } of taken) {
          const decision: StoredDecision = { decision: DECISION_OF[reason], quantity, note: note(), date: today(), document, takenBack: false, ledgerRow: null, broughtBack: [] };
          set(hold, { decisions: [...hold.decisions, decision] });
          leaveShelf(hold);
        }
        for (const { hold, quantity, line } of back) bringBack(hold, quantity, document, line);
        return wanted.map(({ line, item, batch, shelf, base, plan }) => newInspection({
          isGoods: true, kind: reason === 'purchase' ? 'received' : 'returned by a customer', source: { document, line }, item, warehouse, batch, ...onShelf(shelf), quantity: base,
          partner: partner ?? null, order: null, operation: null, plan,
        }));
      },
    };
  };
  const reversing = (document: string): QualityStep => {
    const itsInspections = [...inspections.values()].filter(({ source }) => source?.document === document);
    const itsHolds = [...holds.values()].filter(({ source }) => source?.document === document);
    // Rule 216.
    const isPosted = (id: string | null) => id !== null && !inspections.has(id);
    // A *Rework* also when its goods are back: its issue is still posted.
    const took = itsHolds.flatMap(({ decisions }) => decisions).find((one) => (!one.takenBack || one.broughtBack.length > 0) && isPosted(one.document))?.document;
    if (took) {
      // What came back and was decided since cannot leave the hold again, so neither the return nor the issue before it is reversed.
      const isDecided = itsHolds.some((hold) => {
        const returns = [...new Set(hold.decisions.filter((one) => one.document === took).flatMap(({ broughtBack }) => broughtBack.map((one) => one.document)))];
        return returns.some((back) => sum(hold.decisions.flatMap(({ broughtBack }) => broughtBack).filter((one) => one.document === back).map(({ quantity }) => quantity)) > leftOf(hold));
      });
      const { kind, side } = trade.documents.get(document) ?? {};
      const isStuck = isDecided && kind === 'receipt' && side === 'purchase';
      refuse(216, `${took} has taken goods from a hold of ${document}: ${isStuck ? 'they came back and were decided since. Return them to the supplier' : 'reverse it first'}`, { tookFromHold: took, ...(isStuck ? { onlyReturn: true } : {}) });
    }
    // Rule 214.
    const decided = [...holds.values()].flatMap((hold) => hold.decisions.map((decision) => ({ hold, decision })));
    const returnedBy = [...new Set(decided.filter(({ decision }) => decision.document === document).flatMap(({ decision }) => decision.broughtBack.map((one) => one.document)))];
    if (returnedBy.length > 0) refuse(214, `${returnedBy.join(', ')} brought back what ${document} gave out: reverse it first`, { returnedBy });
    /** What a return brought, by hold. */
    const broughtBy = new Map<StoredHold, bigint>();
    for (const { hold, decision } of decided) {
      for (const one of decision.broughtBack) if (one.document === document) broughtBy.set(hold, (broughtBy.get(hold) ?? 0n) + one.quantity);
    }
    for (const [hold, quantity] of broughtBy) if (quantity > leftOf(hold)) refuse(214, `${formatDecimal(leftOf(hold))} are left of ${hold.id}, and ${document} brought ${formatDecimal(quantity)}`);
    const givenBack = [...holds.values()].flatMap((hold) => inForce(hold).filter((one) => one.document === document).map((decision) => ({ hold, decision })));
    const lineFor = (hold: string) => lineOf(document, (line) => line.hold === hold)?.line;
    // Rule 389: what was moved is moved back first.
    const open = [...itsInspections.filter(isUnfinished), ...itsHolds.filter((one) => leftOf(one) > 0n)].filter(({ isGoods }) => isGoods);
    const moved = open.find(({ shelf, source }) => (shelf ?? null) !== (stock.ledger.find((row) => row.document === document && row.line === source!.line)?.shelf ?? null));
    if (moved) refuse(389, `The goods of ${moved.id} are ${moved.shelf ? `on ${moved.shelf}` : 'not on a shelf'} now: move them back first`, { keptBy: [moved.id] });
    const no = (one: Subject & { id: string }, quantity: bigint) => (
      { document: one.id, line: one.source!.line, item: one.item, warehouse: one.warehouse!, batch: one.batch, ...onShelf(one.shelf), quantity: -quantity }
    );
    return {
      kept: [
        ...itsInspections.filter((one) => one.isGoods && isUnfinished(one)).map((one) => no(one, one.quantity)),
        ...itsHolds.filter((one) => one.isGoods && leftOf(one) > 0n).map((one) => no(one, leftOf(one))),
        ...givenBack.map(({ hold, decision: { quantity } }) => (
          { document: hold.id, line: lineFor(hold.id), item: hold.item, warehouse: hold.warehouse!, batch: hold.batch, ...onShelf(hold.shelf), quantity }
        )),
        ...[...broughtBy].map(([hold, quantity]) => (
          { document: hold.id, line: lineFor(hold.id), item: hold.item, warehouse: hold.warehouse!, batch: hold.batch, ...onShelf(hold.shelf), quantity: -quantity }
        )),
      ],
      inspected: [],
      done: () => {
        for (const one of itsInspections) set(one, { sourceReversed: true, ...(isUnfinished(one) ? { status: 'cancelled' as const } : {}) });
        for (const one of itsHolds) set(one, { cancelled: true });
        for (const one of [...itsHolds, ...broughtBy.keys()]) leaveShelf(one);
        for (const { decision } of givenBack) set(decision, { takenBack: true });
        for (const { decision } of decided) {
          const its = decision.broughtBack.filter((one) => one.document === document);
          if (its.length === 0) continue;
          set(decision, { quantity: decision.quantity + sum(its.map(({ quantity }) => quantity)), takenBack: false, broughtBack: decision.broughtBack.filter((one) => one.document !== document) });
        }
        return [];
      },
    };
  };
  Object.assign(quality, {
    keepers: keepersInStock,
    isBlocked: (item, batch) => blocks.has(keyOf(item, batch)),
    posting,
    reversing,
    pieces: piecesAt,
    whenMade: (product) => itemPlans.get(product)?.made ?? null,
    inspectPieces: ({ report, order, operation, item, batch, quantity, plan, supplier }) => newInspection({
      isGoods: false, kind: 'made', source: { document: report, line: 0 }, item, warehouse: null, batch, quantity, partner: supplier, order, operation, plan,
    }),
    // Also of a report that was reversed later: they were scrapped until then.
    scrappedOf: (report) => [...holds.values()].filter(({ isGoods, source }) => !isGoods && source!.document === report).flatMap(({ decisions }) => decisions).flatMap((one) => (
      one.decision !== 'Scrap' ? [] : [
        { date: one.date, pieces: one.quantity, isPaid: one.isPaid ?? false },
        ...(one.takenBackOn === undefined ? [] : [{ date: one.takenBackOn, pieces: -one.quantity, isPaid: one.isPaid ?? false }]),
      ]
    )),
    openFor: (document, line) => {
      // Those of work done outside name the report that the line has made.
      const isIts = ({ source }: Subject) => (source?.document === document && source.line === line) || source?.document === `${document}/${line}`;
      return [...[...inspections.values()].filter((one) => isIts(one) && isUnfinished(one)), ...[...holds.values()].filter((one) => isIts(one) && leftOf(one) > 0n)].map(({ id }) => id);
    },
    waitingFrom: (document, line) => sum([...inspections.values()]
      .filter((one) => one.isGoods && isUnfinished(one) && one.source?.document === document && one.source.line === line && stock.isGood(one.item, one.batch)).map(({ quantity }) => quantity)),
    checkPlan: (plan) => void activePlan(plan),
    shelfOf,
    holdOn: (document, number) => lineOf(document, ({ line }) => line === number)?.hold,
  } satisfies typeof quality);

  // ---- Reports ----

  const monthOf = (moment: number) => dayOf(moment).slice(0, 7);
  /** Rule 219, *not OK in the end* of a hold: less *good after all*, and nothing else changes it. */
  const notOkOf = (hold: StoredHold) => hold.quantity - decidedAs(hold, 'Good after All');
  /** Rule 219: rejected less *good after all* on the hold that this inspection made. */
  const notOkInTheEnd = ({ id }: StoredInspection) =>
    sum([...holds.values()].filter(({ inspection }) => inspection === id).map(notOkOf));
  const isCounted = ({ status, hold, sourceReversed }: StoredInspection) => status === 'done' && hold === null && !sourceReversed;
  const summed = <K extends object>(rows: { key: K; quantities: bigint[] }[]) => {
    const found = new Map<string, { key: K; quantities: bigint[] }>();
    for (const { key, quantities } of rows) {
      const name = JSON.stringify(Object.values(key));
      const one = found.get(name) ?? { key, quantities: quantities.map(() => 0n) };
      found.set(name, { key, quantities: one.quantities.map((quantity, index) => quantity + quantities[index]) });
    }
    return [...found].sort(([a], [b]) => compare(a, b)).map(([, one]) => one);
  };
  const howGood = <K extends object>(belongs: (one: StoredInspection) => boolean, keyFor: (one: StoredInspection) => K) =>
    summed([...inspections.values()].filter((one) => belongs(one) && isCounted(one)).map((one) => (
      { key: { ...keyFor(one), month: monthOf(one.finishedAt!) }, quantities: [one.quantity, notOkInTheEnd(one)] }
    ))).map(({ key, quantities: [inspected, notOk] }) => ({
      ...key, inspected: formatDecimal(inspected), notOk: formatDecimal(notOk), percent: formatDecimal((roundHalfAway(notOk * 1000n, inspected) / inspected) * (ONE / 10n)),
    }));

  const format = (value: bigint | null) => (value === null ? null : formatDecimal(value));
  const operationNumber = ({ order, operation }: Pick<Subject, 'order' | 'operation'>) => (order === null ? null : making.orderOf(order).operations.find(({ line }) => line === operation)!.number);
  return {
    // ---- Master data ----

    /** Creates the plan or replaces it. */
    savePlan: (plan: InspectionPlan, by = ADMIN) => act(() => savePlan(plan, by)),
    deletePlan: (id: string, by = ADMIN) => act(() => deletePlan(id, by)),
    plans: () => [...plans.keys()],
    /** A plan as it would be saved again. */
    plan: (id: string) => ({ ...structuredClone(planOf(id)), percent: formatDecimal(planOf(id).percent) }),
    /** How much of a quantity to look at. */
    toLookAt: (plan: string, quantity: Decimal) => formatDecimal(lookAt(planOf(plan), parseDecimal(quantity)!)),
    /** Replaces the plans of an item. */
    setItemPlans: (item: string, given: ItemPlans, by = ADMIN) => act(() => {
      allow(by, 'set the plans of an item and trust a supplier');
      itemOf(item);
      for (const plan of Object.values(given)) if (plan !== undefined) activePlan(plan);
      put(itemPlans, item, { ...given });
    }),
    /** *Received without inspection* of a supplier's item. */
    trust: (item: string, supplier: string, isTrusted = true, by = ADMIN) => act(() => {
      allow(by, 'set the plans of an item and trust a supplier');
      if (isTrusted) trusted.add(keyOf(item, supplier));
      else trusted.delete(keyOf(item, supplier));
    }),
    saveKeeper: (warehouse: string, user: string) => void keepers.set(warehouse, user),

    // ---- Inspections ----

    start: (id: string, by = ADMIN) => act(() => start(id, by)),
    choosePlan: (id: string, plan: string, note = '', by = ADMIN) => act(() => choosePlan(id, plan, note, by)),
    /** Rows are counted from 1, in the order of the checks and pieces. */
    fillRow: (id: string, row: number, given: Parameters<typeof fillRow>[2], by = ADMIN) => act(() => fillRow(id, row, given, by)),
    finish: (id: string, how: Parameters<typeof finish>[1] = {}, by = ADMIN) => act(() => finish(id, how, by)),
    /** On ticked inspections, in their order. */
    accept: (ids: string[], by = ADMIN) => stock.answer(() => {
      allow(by, 'inspect goods');
      return accept(ids, by);
    }),
    split: (id: string, quantity: Decimal, by = ADMIN) => act(() => split(id, quantity, by)),
    inspectGoods: (goods: GoodsHere, plan: string, by = ADMIN) => act(() => inspectGoods(goods, plan, by)),

    // ---- Holds ----

    holdGoods: (goods: GoodsHere, why: Parameters<typeof holdGoods>[1], by = ADMIN) => act(() => holdGoods(goods, why, by)),
    /** The documents that the decisions of a hold make are called `<hold>-1`, `<hold>-2` and so on. */
    decide: (hold: string, decision: Decision, how: Deciding = {}, by = ADMIN) => act(() => decide(hold, decision, how, by)),
    takeBack: (hold: string, decision: number, by = ADMIN) => act(() => takeBack(hold, decision, by)),

    /** Rule 389, on an inspection or a hold. `null`: off its shelf. */
    move: (id: string, shelf: string | null, by = ADMIN) => act(() => move(id, shelf, by)),

    // ---- Batches ----

    block: (item: string, batch: string, reason: string, by = ADMIN) => act(() => block(item, batch, reason, by)),
    unblock: (item: string, batch: string, by = ADMIN) => act(() => unblock(item, batch, by)),
    blocked: () => [...blocks].map(([key, one]) => {
      const [item, batch] = JSON.parse(key) as [string, string];
      return { item, batch, ...one };
    }),

    // ---- What the rules leave behind ----

    inspections: () => [...inspections.keys()],
    inspection: (id: string) => {
      const { quantity, toLookAt, accepted, rejected, rows, ...one } = inspectionOf(id);
      return {
        ...one, operation: operationNumber(one), quantity: formatDecimal(quantity), toLookAt: format(toLookAt), accepted: format(accepted), rejected: format(rejected),
        notOk: one.status === 'done' ? formatDecimal(notOkInTheEnd(inspectionOf(id))) : null,
        rows: rows.map((row) => ({ ...row, lowest: format(row.lowest), highest: format(row.highest), value: format(row.value) })),
      };
    },
    holds: () => [...holds.keys()],
    hold: (id: string) => {
      const { quantity, decisions, cancelled: _, ...one } = holdOf(id);
      return {
        ...one, operation: operationNumber(one), status: statusOf(holdOf(id)), quantity: formatDecimal(quantity), left: formatDecimal(leftOf(holdOf(id))),
        notOk: formatDecimal(notOkOf(holdOf(id))),
        decisions: decisions.map(({ broughtBack, ...decision }) => ({
          ...decision, quantity: formatDecimal(decision.quantity),
          ...(broughtBack.length > 0 ? { broughtBack: broughtBack.map((one) => ({ ...one, quantity: formatDecimal(one.quantity) })) } : {}),
        })),
      };
    },
    /** Rule 219: by supplier, item and month, pieces that were done outside under their product. Without a supplier it is `null`. */
    bySupplier: () => howGood(({ kind, partner }) => kind === 'received' || (kind === 'made' && partner !== null), ({ partner, item }) => ({ supplier: partner, item })),
    /** The same for what was made, by item and operation. */
    byOperation: () => howGood(({ kind }) => kind === 'made', (one) => ({ item: one.item, operation: operationNumber(one) })),
    /** What was held, by reason, month and unit, goods and pieces apart. */
    reasons: () => summed([...holds.values()].filter(({ cancelled, inspection }) => !cancelled && (inspection === null || inspectionOf(inspection).hold === null)).map((hold) => ({
      key: { kind: hold.isGoods ? 'goods' : 'pieces', reason: hold.reason, month: monthOf(hold.madeAt), unit: itemOf(hold.item).unit },
      quantities: [notOkOf(hold)],
    }))).map(({ key, quantities: [quantity] }) => ({ ...key, quantity: formatDecimal(quantity) })),
    /** Rule 220, in the order in which they were sent. That a missing person is replaced is left out. */
    notices: () => structuredClone(notices),
  };
}
