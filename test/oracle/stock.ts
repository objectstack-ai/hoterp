/**
 * The stock rules, 1 to 25, of docs/stages/01/design.md a second time, to check posting against. Written from the design alone;
 * "rule 14" below is rule 14 there. What orders change in them comes from `trade.ts`, what bills change from `bills.ts`, what work
 * orders change from `making.ts`, what inspections and holds change from `quality.ts`. ⛔ A card that writes posting code does not edit it.
 *
 * It keeps the ledger and no quantity derived from it: each one is added up from the rows when it is asked for. One call runs after
 * the other, and a refused call changes nothing.
 */
import { exactly, formatDecimal, parseDecimal, PLACES, roundHalfAway } from './decimal';
import type { Version } from './document-approvals';
import type { MakingAnswer, MakingRefusal } from './making';
import type { QualityAnswer, QualityRefusal } from './quality';
import { ADMINISTRATOR, may, type Act, type PermissionSet } from './roles';
import type { StoredOrder } from './trade';
import { createUndo } from './undo';

/** A calendar day, `2026-12-23`. */
export type Day = string;
export type Decimal = string | number;

export interface Item {
  code: string;
  unit: string;
  decimals: number;
  batches?: boolean;
  group?: string;
  active?: boolean;
  /** Stock when left out. */
  kind?: 'stock' | 'service';
  /** *May exceed the order by*, for what is received, in percent; 0 when left out. */
  mayExceed?: Decimal;
  /** *May be delivered above the order by*, in percent; 0 when left out. */
  mayBeDeliveredAbove?: Decimal;
  /** The preferred supplier. */
  supplier?: string;
  /** Stage 3: the tax rate of a new line, where the customer or supplier has none. */
  taxRate?: string;
  /** Shelf life in days, for the batches we make. */
  shelfLife?: number;
}
export interface Batch { item: string; number: string; expires?: Day; made?: Day }
export interface ReorderLevel { item: string; warehouse: string; minimum: Decimal; target: Decimal }

export interface MovementLine {
  /** Its number, which the system gives. When a draft is saved again, it says which line this is; without one the line is new. */
  line?: number;
  item: string;
  batch?: string;
  quantity: Decimal;
  unit?: string;
  unitCost?: Decimal;
  /** Rule 383: where it is taken from, on a receipt where it is put. Left out or `null`: not on a shelf. A new line that comes in then gets the usual one. */
  shelf?: string | null;
  /** On a transfer: where it is put. */
  toShelf?: string | null;
  /** Rule 214: the hold whose goods it takes. Only a decision writes it; from anybody else it is ignored. */
  hold?: string;
}
export interface Movement {
  id: string;
  type: 'receipt' | 'issue' | 'transfer';
  reason?: string;
  /** Today when left out. */
  date?: Day;
  from?: string;
  to?: string;
  /** Posting asks for one when the reason is *other*. */
  note?: string;
  /** The customer or supplier. Stage 3 bills what is sold to one or bought from one without an order. */
  partner?: string;
  lines: MovementLine[];
}
export type NumberedLine = MovementLine & { line: number };
export interface PostedLine extends NumberedLine { baseUnitsPerUnit: string; baseQuantity: string }

export interface LedgerRow {
  /** Position in the ledger, from 1. */
  row: number;
  date: Day;
  item: string;
  warehouse: string;
  batch: string | null;
  /** Only where there is one. */
  shelf?: string;
  quantity: string;
  reason: string;
  document: string;
  line: number;
  /** The row this one reverses. */
  reverses: number | null;
  postedAt: number;
}
export interface Balance { item: string; warehouse: string; batch: string | null; shelf?: string; onHand: string }
/**
 * Rule 22a: when goods were last counted, by which posted count, and since when they are to be counted again. Rule 388 also marks goods that
 * were never counted, on another shelf: `countedAt` is then 0, and `count` the one that asked for it.
 */
export interface Counting {
  item: string;
  warehouse: string;
  batch: string | null;
  shelf?: string;
  countedAt: number;
  count: string;
  againSince: number | null;
}
export interface Notice { item: string; warehouse: string; usable: string; suggested: string }

/** A rule by its number, the role table, or the design's description of the document (its warehouses, reason and cost). */
export type Broken = number | 'role' | 'document';
export interface Shortage {
  item: string; warehouse: string; batch: string | null; shelf?: string; asked: string; onHand: string;
  /** Rule 383: where else in the warehouse the item lies, where it has shelves. `null`: not on a shelf. */
  elsewhere?: { shelf: string | null; batch: string | null; usable: string }[];
}
/** Something that *Order*, *Request* or *Make* left alone, and why. */
export interface Left {
  /** Of the order that *Make What Is Missing* or *Request What Is Missing* was pressed on. */
  line?: number;
  item: string; warehouse: string;
  why: 'nothing left to order' | 'nothing left to make' | 'no supplier' | 'no active bill' | 'planned by need';
}
/** A line of a purchase request: the request's id and the line's number. */
export interface RequestRef { request: string; line: number }
/** A ticked line of a request that *Order* left alone, and why. */
export interface LeftLine extends RequestRef { why: 'not submitted' | 'no item' | 'nothing left to order' | 'inactive' | 'no warehouse' | 'no supplier' }
/** Rule 329: a line of a blanket order, what is left of it, and the draft order whose lines ask for more than that. */
export interface BeyondLeft extends LineRef { item: string; left: string; by: string }
/** Goods to count again. A movement also names the warehouse and the count that it came after. */
export interface Again { item: string; batch: string | null; shelf?: string; warehouse?: string; count?: string }
/** In the base unit: what was requested, what each other order counts for it, and what lines never confirmed ask for on others. */
export interface OrderedTwice extends RequestRef { requested: string; ordered: { order: string; quantity: string }[]; drafts: { order: string; quantity: string }[] }
export type Answer =
  | MakingAnswer & QualityAnswer & {
      ok: true;
      /** Done, but these are to be counted again: rule 22a for a movement, what Post would refuse by rule 13, 22 or 23 for a count. */
      again?: Again[];
      /** The drafts that Deliver, Receive or Order made. Empty when nothing was left. */
      made?: string[];
      /** The drafts that hold some of what Deliver or Receive was asked for, or ask for all that Order, Request or Make was. */
      drafts?: string[];
      /**
       * Rules 47, 49, 128 and 273: the drafts that ask for a part of what was ticked or missing, whatever their quantity, where something was
       * left beside them. Also where nobody could make that rest, for want of a supplier, a warehouse or a bill.
       */
      partly?: string[];
      /** What *Issue* leaves to **Send**: the numbers of the outside operations whose materials are still needed (rule 274). */
      send?: number[];
      /** How many lines for outside work **Copy** left out (rule 272). */
      leftOutLines?: number;
      left?: Left[];
      /** Rule 128: what Request What Is Missing on a work order asked for although it has an active bill. */
      canBeMade?: { line: number; item: string; warehouse: string }[];
      leftLines?: LeftLine[];
      /** Rule 329: of which blanket orders a draft asks for more than is left. Confirm will refuse it. */
      beyondLeft?: BeyondLeft[];
      /** Rule 328: the blanket orders that *Call Off* passed over or left alone, and the lines that are not on the draft. */
      passedBlankets?: { blanket: string; why: 'not confirmed' | 'does not run today' | 'inactive' }[];
      passedBlanketLines?: { blanket: string; line: number; item: string; why: 'nothing left' | 'inactive' }[];
      /** The lines that Deliver or Receive passed over because their order is not confirmed. */
      passedOver?: { order: string; line: number }[];
      /** Ticked receipts that *Bill* passed over: reversed, or a return (rule 69). */
      receiptsPassedOver?: string[];
      /** What *Pay* says of bills whose goods are not all here, in the base unit (rule 70). */
      notHere?: { bill: string; item: string; quantity: string }[];
      /** The suppliers that *Pay* passed over because payments to them are on hold (rule 95a). */
      passedSuppliers?: { supplier: string; reason: string }[];
      /** Rule 343: the button did not go on. These people were asked, and the document waits. */
      asked?: string[];
      /** Rule 345: whose approval would cover the document and does not count. */
      notCounted?: NotCounted;
      /** Rule 345: what an approver has approved by pressing: the total of an order, with the first ten lines of a purchase order that have no price, or the number of lines. */
      byPressing?: { who: string } & ({ total: string; currency: string; withoutPrice?: number[] } | { lines: number });
      /** *Approve* on a draft that needs no approval: nothing is written (rule 95). */
      needsNone?: true;
      /** Rule 366: the expiry of what went out, where an item without batches came in. */
      expiryLost?: Day;
      /** *Deliver without Deposit* on an order whose deposit is in: nothing is written (rule 61a). */
      depositIsIn?: true;
      /** What *Approve* has approved (rule 95): the amount, what is left over, and what is left to pay in advance on the order of each line that names one. `hold`: where payments to the supplier are on hold (rule 95a). */
      approved?: { amount: string; leftOver: string; orders: { line: number; order: string; left: string; above: string }[]; hold?: { supplier: string; reason: string } };
      /** Rule 402: the check that somebody asked for, or that was there already. */
      check?: number;
      /** Rule 406: differences that were ticked and left as they are, beside others that were rebuilt. */
      notRebuilt?: { difference: number; why: string }[];
      /** Rule 408: what *Correct* made. */
      corrected?: Corrected;
      /** Rule 75: the lines of a *set cost* that keep nothing any more, each with the last day on which the cost can hold: another cost or a price may come before it. */
      setUntil?: { document: string; line: number; day: Day }[];
      /** Bills with a line below zero of which *Credit* takes goods: it does not give that line back (rule 58). */
      deductions?: string[];
    }
  | MakingRefusal & QualityRefusal & {
      ok: false;
      /** What refuses it. When several rules do, the first one found: compare whether both refuse, not which rule. */
      rule: Broken;
      says: string;
      /** Rule 6: what is not there. */
      short?: Shortage[];
      /** Rule 14: the first day that would end below zero, and with how much. */
      day?: Day;
      left?: string;
      /** Rule 46: the request lines that other orders have ordered, for which *Confirm* asks for more than they left. */
      orderedTwice?: OrderedTwice[];
      /** Rules 13, 22 and 23 for a count: what to count again. */
      again?: Again[];
      /** Rule 42: the orders that hold the reservations. */
      reservedFor?: string[];
      /** Rule 52 and 57: the line of the bill or credit, what it asks for, and what is to bill or left. */
      billLine?: number;
      asked?: string;
      toBill?: string;
      /** Rule 326: the line of a blanket order of which not enough is left, and how much more the order would take. */
      blanket?: { blanket: string; line: number; item: string; agreed: string; left: string; more: string };
      /** Rule 403: what the closing goes through with only when *Close anyway* is ticked. `asked`: a check was asked for, and the closing waits for it. */
      closing?: { differences: number; corrections: string[]; noCheck: boolean; asked: boolean };
      /** Rule 406: each ticked difference that is refused. */
      notRebuilt?: { difference: number; why: string }[];
      /** Rule 408: what has left of a receipt although nothing else of it was there on its day, which is closed. */
      leftWithout?: LeftWithout[];
      /** Rule 344: who is asked about the document that waits. */
      askedOf?: string[];
      /** Rule 345: whose approval would cover the document and does not count, where nobody else is left to ask. */
      notCounted?: NotCounted;
      /** Rules 95 and 345: an approver has to read the document first, because it was changed since or because the press does not say what the page showed. */
      toRead?: 'just changed' | 'not opened';
      /** Rule 69: the document in force whose number is alike, the one posted last. */
      alike?: string;
      /** Rule 66, where several were ticked: each match or write-off that is refused. None of the others is undone either. */
      notUndone?: { match: number; rule: Broken; says: string }[];
    };
/** Rule 408. `lines`: whose price, discount or tax rate is another than on the first bill, or what its unit held. `open`: what was matched with it, is open now and is not matched again by Post. */
export interface Corrected {
  draft: string;
  date: Day;
  lines: number[];
  /** Those of `lines` in a unit that holds something else on the line that they name than the first document counted with. */
  otherUnits: { line: number; held: string; holds: string }[];
  costEntries: string[];
  open: { item: string; open: string }[];
  /** Rule 77: of a receipt, what has left since although nothing else of it was there on its day, and that day. */
  leftWithout: LeftWithout[];
  /** The date to give the draft for that, `null` where there is nothing of it or the draft has that date. */
  giveDate: Day | null;
}
export interface LeftWithout { item: string; date: Day }
/** Rule 345: whose approval does not count, and why. */
export interface NotCounted { who: string; why: 'inactive' | 'no approver' | 'wrote it' | 'handed on' }
/** Rule 345: what the page of a document showed when it was read, as the window of an asking button carries it. `changes` stands for *last changed*; an order has a total with tax. */
export interface Page { changes: number; total: bigint | null }
export type Done = Omit<Extract<Answer, { ok: true }>, 'ok'>;
/** What an action does. It gives what its answer says besides yes, or the goods to count again. */
export type Work = () => Again[] | Done | void;

export const REASONS = {
  receipt: ['purchase', 'returned by customer', 'made', 'brought back', 'opening stock', 'found', 'other'],
  issue: ['sale', 'returned to supplier', 'used in making', 'own use', 'sample', 'scrap', 'other'],
};
/** Whether a ledger row only moves goods, between warehouses or within one. */
export const isTransfer = ({ reason }: { reason: string }) => reason === 'transfer' || reason === 'moved within';
export const CORRECTIONS = ['opening stock', 'found', 'scrap', 'other'];
const MAX_LINES = 500;

export class Refusal extends Error {
  constructor(readonly rule: Broken, message: string, readonly details: Omit<Extract<Answer, { ok: false }>, 'ok' | 'rule' | 'says'> = {}) {
    super(message);
  }
}
export const refuse = (...why: ConstructorParameters<typeof Refusal>): never => {
  throw new Refusal(...why);
};

/** An asking button that does not let the document go on and writes something all the same (rules 343 and 345). All that it wrote is taken back first; `then` writes what stays and gives the answer, or what refuses it. */
export class Waits extends Error {
  constructor(readonly then: () => Done | Refusal) {
    super('The document waits');
  }
}

export interface Row extends Omit<LedgerRow, 'row' | 'quantity'> { quantity: bigint }
export type Change = Omit<Row, 'document' | 'postedAt'>;
/** So much more or less of some goods. */
export type Moved = Pick<Change, 'item' | 'warehouse' | 'batch' | 'shelf' | 'quantity'>;
type Goods3 = Pick<Change, 'item' | 'warehouse' | 'batch'>;
/** Goods on one shelf, or on none. */
type Place = Goods3 & { shelf?: string | null };
export interface StoredItem extends Item { units: Map<string, bigint> }
interface StoredMovement extends Movement {
  /** In order of their numbers. */
  lines: NumberedLine[];
  /** The highest number given so far. That of a deleted line is not given again. */
  lastLine: number;
  date: Day;
  status: 'draft' | 'posted' | 'reversed' | 'reversal';
  reverses?: string;
  postedLines?: PostedLine[];
}
/** `system` is what the last Work Out Differences or Post found. */
interface CountLine { item: string; batch: string | null; shelf?: string; counted: bigint | null; countedOn: number | null; system?: bigint }
interface StoredCount { id: string; warehouse: string; shelf?: string; group?: string; countedAt: number | null; status: 'draft' | 'posted'; lines: CountLine[] }
/** What a line of a draft asks for, in base units with `EXACT_PLACES` decimals. */
export interface Asked { exact: bigint }
export const NOTHING_ASKED: Asked = { exact: 0n };
interface StoredLevel { item: string; warehouse: string; minimum: bigint; target: bigint; usable: bigint | null; projected: bigint | null; low: boolean; suggested: bigint | null }

/** A line of an order: the order's id and the line's number. */
export interface LineRef { order: string; line: number }
/** What something is made or bought for: a sales order line or, with part 4B, a material of a work order. */
export interface ForRef extends LineRef { isMaterial?: true }
/** A sales order line or a material in the queue of rules 43 and 125. */
export interface Waiting {
  order: string;
  isSales: boolean;
  number: number;
  line: number;
  day: Day | null;
  /** When its order was first confirmed or released. */
  since: number;
  /** Takes what is free, up to what it still wants. */
  reserveFree: () => void;
}
/** One of them as rules 42 and 45 look at it. */
export interface Reserver {
  item: string;
  warehouse: string | null;
  /** Its order is confirmed or released. */
  isInForce: boolean;
  reserved: bigint;
  /** What it wants and has not reserved yet. */
  wants: bigint;
  setReserved: (quantity: bigint) => void;
}
/** What a posting has released of its own reservations, by item and warehouse, and the usable goods it takes out that came for somebody. */
export interface Releases { own: Map<string, bigint>; cameFor: { ref: ForRef; item: string; quantity: bigint }[] }

/** What orders say to stage 1's rules. Without orders: nothing is reserved, on order or named. */
export interface OrderSide {
  /** Rule 42: refuses a posting that takes what is reserved for others. */
  protect: (changes: Moved[], releases?: Releases) => void;
  /** Rules 45 and 126: reserves goods that have come in for whom they are, as far as it may have them. */
  reserveFor: (ref: ForRef, goods: { item: string; warehouse: string | undefined; batch: string | null; quantity: bigint }) => void;
  /** The item of what something is to be made for. */
  itemFor: (ref: ForRef) => string;
  /** Rule 107: purchase order and request lines that were for materials that are gone go on without the link. */
  unlink: (isGone: (ref: ForRef) => boolean) => void;
  /** Rule 48: open on live purchase orders into the warehouse and on submitted requests for it, less open on live sales orders from it. */
  coming: (item: string, warehouse: string) => bigint;
  reserved: (item: string, warehouse: string) => bigint;
  /** Rule 50. */
  names: (item: string) => boolean;
  /** Rule 11 with orders. */
  hasOpenLines: (warehouse: string) => boolean;
}

/** A line of a sales or purchase order, or of a stock movement with the reason sale or purchase: what a bill bills. */
export type Goods = { order: string; line: number } | { movement: string; line: number };
/** What bills say to the earlier stages, once stage 3 is `installed`. */
export interface BillingSide {
  installed: boolean;
  /** The base quantity on posted bills, less the quantity credited. */
  billed: (goods: Goods) => bigint;
  /** Rule 58: *to credit*. */
  toCredit: (goods: Goods) => bigint;
  /** Rule 40: the first day from `date` on with more *to credit* if this much of a delivery is taken back. */
  moreToCredit: (order: string, line: number, base: bigint, date: Day) => Day | undefined;
  /** The first day from `date` on with something of the line on bills, less what was credited. */
  billedFrom: (goods: Goods, date: Day) => Day | undefined;
  /** Whether a bill names the line. */
  names: (goods: Goods) => boolean;
  /** Rule 53: refuses a tax rate that is inactive. */
  checkTaxRate: (code: string | null | undefined) => void;
  isTaxRateActive: (code: string) => boolean;
  /** Rule 85: refuses to confirm a sales order. */
  checkCredit: (order: string) => void;
  /** After every Confirm, when nothing refuses it any more. */
  confirmed: (order: string) => void;
  onHold: (customer: string) => boolean;
  /** Of an order as it stands, goods that are billed at the price of their bill (rule 85). */
  totalToApprove: (order: string) => bigint;
  /** Rule 61: the deposit that a Confirm now asks for, `null` for none. */
  depositOf: (order: string) => bigint | null;
  /** The total of an order with tax as it stands. */
  totalOf: (order: string) => bigint | null;
  /** Rule 61a: refuses a delivery before the deposit is in. */
  checkDeposit: (order: string) => void;
}

/** And what the costs of part 3C say. */
export interface CostSide {
  /** Returns are looked at day by day (rule 38 as stage 3 has it). */
  installed: boolean;
  /** Refuses to confirm a purchase order, before anybody is asked to approve it. */
  mayConfirm: (order: string) => void;
  /** After every Confirm of a purchase order. */
  confirmed: (order: string) => void;
  /** Rule 76: whether a cost entry that is in force after that day names the line of a supplier's bill. */
  names: (bill: string, line: number, day: Day) => boolean;
  /** Rule 88: refuses to close the accounts. */
  mayClose: (through: Day) => void;
}

/** What bills and work orders say to them. */
export interface MakingSide {
  /** Rule 50: a bill or a work order names the item. */
  names: (item: string) => boolean;
  /** Rule 4: a work order names it, or a bill that has been activated. */
  holds: (item: string) => boolean;
  /** Rule 11: a live work order names the warehouse. */
  needs: (warehouse: string) => boolean;
  /** Whether a supplier is active: `trade.ts` answers it. */
  isActive: (supplier: string) => boolean;
  /** Rule 279: the live work order with an outside operation that names a supplier, work center or service. */
  uses: (what: 'supplier' | 'workCenter' | 'service', code: string) => string | undefined;
  /** Part 4B: what materials have reserved in a warehouse, whose they are, and those that the job of rule 43 serves. */
  reserved: (item: string, warehouse: string) => bigint;
  holding: (item: string, warehouse: string) => Waiting[];
  waiting: () => Waiting[];
  reservers: () => { item: string; warehouse: string | null; reserved: bigint }[];
  material: (ref: LineRef) => Reserver;
  /** Rule 127: open on live work orders into the warehouse, less what is still needed on live ones from it. */
  coming: (item: string, warehouse: string) => bigint;
  /** Rule 128: the work orders never released for an item and warehouse. */
  asking: (item: string, warehouse: string) => ({ id: string } & Asked)[];
  /** Rule 31: work orders that were for sales order lines that are gone go on without the link. */
  unlink: (isGone: (ref: ForRef) => boolean) => void;
}

/** The receipt line that brought work done outside, where to and from whom. */
export interface ReceivedBy { warehouse: string; supplier: string; receipt: string; line: number }
/** Good and scrapped pieces of work done outside that a line of a receipt brings. */
export interface ReceivedWork {
  /** The report's own name, after the receipt and its line. */
  id: string; order: string; operation: number; date: Day; good: bigint; scrapped: bigint; reason?: string; batch?: string; anyway?: boolean;
  received: ReceivedBy;
}
/** Part 5B: what purchase orders and work orders say to each other about work done outside. An operation is known by its `line`. */
export interface OutsideSide {
  /** The purchase order lines that name an operation, those of cancelled orders left out. `waiting`: on a line that was never confirmed, on an order that can still be. */
  lines: (order: string, operation: number) => { order: string; number: number; line: number; due: Day | null; open: bigint; canBeConfirmed: boolean; /** What a line that was never confirmed asks for. */ waiting: Asked }[];
  /** What the documents of a work order keep of a supplier, as it is today. */
  supplier: (code: string) => { name: string; address: string | null };
  /** The operation of a work order with this number, or this `line`. */
  operation: (order: string, by: { number: number } | { line: number }) => { line: number; number: number; service: string | null; supplier: string | null; status: string; to: string; product: string };
  /** Its number, or `null` when it was deleted, as rule 279 allows once only cancelled orders name it. */
  numberOf: (operation: { order: string; line: number }) => number | null;
  report: (work: ReceivedWork) => Pick<Done, 'again' | 'inspections'>;
  takeBack: (report: string, date: Day, as: string) => Again[];
}

/** And what part 5A of stage 5 says, once it is installed. */
export interface PlanningSide {
  /** Rule 251. */
  isPlanned: (item: string) => boolean;
  /** Rule 266: the last day whose lines are reserved by the program, `null` when every line is. */
  reserveThrough: () => Day | null;
  /** Whether anything is planned. It brings part 4B's rules 127 and 128 with it. */
  isInstalled: () => boolean;
  /** The days to get an item. */
  daysToGet: (item: string) => number;
}

/** Goods that wait for inspection or are held, and the inspection or hold that keeps them. */
export interface Kept extends Moved {
  document: string;
  /** Of the document that is posted or reversed. */
  line?: number;
}
export interface Keeper extends Kept {
  waits: boolean;
  /** Whom to ask. */
  ask: string | null;
}
/** The goods lines of a document that is being posted. */
export interface Posting {
  document: string;
  reason: string;
  /** Where they come in, or go out. */
  warehouse: string;
  partner?: string;
  lines: { line: number; item: string; batch: string | null; shelf?: string | null; base: bigint; hold?: string }[];
}
/** What a posting changes of what waits and is held: checked before its ledger rows are written, and `done` after them. */
export interface QualityStep {
  /** More of it, or less when below zero. */
  kept: Kept[];
  /** The numbers of the lines that are inspected. */
  inspected: number[];
  /** Gives the inspections that it has made. */
  done: () => string[];
}
/** What the quality half of stage 6 says to the earlier stages. Without it nothing waits, is held or is blocked. */
export interface QualitySide {
  /** What waits or is held in stock, by inspection and hold. */
  keepers: () => Keeper[];
  isBlocked: (item: string, batch: string) => boolean;
  /** Rules 202, 203 and 214. */
  posting: (posting: Posting) => QualityStep;
  /** Rules 211, 214 and 216, for the reversal of a document. */
  reversing: (document: string) => QualityStep;
  /** Rule 210: of an operation, by the `line` that names it. `scrapped`: good pieces of reports that a decision scrapped. */
  pieces: (order: string, operation: number) => { toInspect: bigint; held: bigint; scrapped: bigint; keptBy: string[] };
  /** The plan under *inspect when made*. */
  whenMade: (product: string) => string | null;
  /** Makes the inspection of a report's good pieces. `supplier`: of work done outside. */
  inspectPieces: (pieces: { report: string; order: string; operation: number; item: string; batch: string | null; quantity: bigint; plan: string; supplier: string | null }) => string;
  /** Rule 213: what decisions have scrapped of a report's good pieces, and below zero what *Take Back* gave back, each on its day. */
  scrappedOf: (report: string) => { date: Day; pieces: bigint; isPaid: boolean }[];
  /** The inspections and holds of what a line of a document brought in that are not finished or decided. */
  openFor: (document: string, line: number) => string[];
  /** Rule 218: how much of what a line of a document brought into stock waits for inspection, of batches that are neither expired nor blocked. */
  waitingFrom: (document: string, line: number) => bigint;
  /** Rule 201: refused unless it is active. */
  checkPlan: (plan: string) => void;
  /** Rule 389: the shelf that a hold names now. */
  shelfOf: (hold: string) => string | null;
  /** The hold that a line of a posted document names. */
  holdOn: (document: string, line: number) => string | undefined;
}

/** Part 7E: what `shelves.ts` says to the documents. Without it no warehouse has shelves. */
export interface ShelfSide {
  /** Rule 381: whether one of them is active. */
  has: (warehouse: string) => boolean;
  /** Refuses what is no lowest shelf of the warehouse, and an inactive one where goods come in. */
  check: (shelf: string, warehouse: string | undefined, comesIn: boolean) => void;
  /** Rule 382, inactive ones too. */
  inOrder: (warehouse: string) => string[];
  /** The place in the walking order. What is not on a shelf comes first. */
  place: (shelf: string | null | undefined) => number;
  /** It and everything under it. */
  under: (shelf: string) => string[];
  /** Rule 386: the usual one, where it is lowest and active. */
  usual: (item: string, warehouse: string) => string | undefined;
  use: (shelves: Iterable<string>) => void;
  /** What names a shelf besides the ledger: each part says it of its documents. */
  names: ((shelf: string) => boolean)[];
}

type RequestVersionLines = Extract<Version, { kind: 'purchase request' }>['lines'];
/** Part 7C: what the approval of documents says to orders, requests and movements. `document-approvals.ts` puts its own here. */
export interface ApprovalSide {
  /** Who works now, and whether an agent presses for them. `page`: what they had read when they press; left out, they have just opened it, and `null` from a list. */
  actor: { who: string; agent: boolean; page?: Page | null };
  /** Rule 344: refuses a change of a document that waits, or an asking button on it. */
  checkFree: (id: string) => void;
  /** A draft was saved: who creates it, or has changed it. */
  saved: (id: string, isNew: boolean, isChanged: boolean, who?: string) => void;
  deleted: (id: string) => void;
  /** Rule 347: an order as its lines keep it from their last Confirm. */
  lastConfirmed: (order: StoredOrder) => Version | null;
  /** The last check of Confirm, Submit and Post (rule 343). */
  confirming: (order: string, before: Version | null) => Done;
  submitting: (request: string, lines: RequestVersionLines, who: string) => Done;
  posting: (movement: Pick<Movement, 'id' | 'type' | 'partner' | 'reason' | 'from' | 'to'>, lines: { item: string; base: bigint }[]) => Done;
  /** Purchasing has set the item of a line of a submitted request. */
  itemSet: (request: string, line: number, patch: Pick<RequestVersionLines[number], 'item' | 'unit' | 'base'>) => void;
}

/** Part 7D: what conversions say to the trail of a batch. `converting.ts` puts its own here. */
export interface ConvertingSide {
  /** Rule 367: those in force, with what went out as *used* and what came in as *made*. */
  stops: () => { id: string; date: Day; used: Portion[]; made: Portion[] }[];
}
export interface Portion { item: string; batch: string | null; quantity: bigint }

/** Part 7F: what `balances.ts` says of the numbers that are kept, and what `correcting.ts` says of drafts. Without them a kept number is what its source gives. */
export interface CheckingSide {
  /** What was changed underneath of the balances that these goods have, and that no rebuilding has put right. */
  beside: () => (Moved & { of: 'on hand' | 'waiting' | 'held' })[];
  /** Rule 403: refuses a closing, or gives what writes down how it was closed. */
  closing: (what: 'stock' | 'accounts', through: Day, anyway: boolean) => () => void;
  /** Rule 408: refuses a line of a correction whose unit holds something else than when the first document was posted. */
  checkHeld: (draft: string, lines: { line: number; item: string; unit?: string }[]) => void;
  /** Rule 409: the number of the reversal that is only tried. It ends where everything has been checked. */
  trying: string | null;
}
/** A reversal that was only tried got through all checks. */
export class Tried extends Error {
  constructor() {
    super('Nothing refuses it');
  }
}

export const keyOf = (...parts: (string | null)[]) => JSON.stringify(parts);
export const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** The key of a balance: with a shelf, and without one as it was before there were shelves. */
export const placeKey = ({ item, warehouse, batch, shelf }: Place) => keyOf(item, warehouse, batch, ...(shelf ? [shelf] : []));
export const onShelf = (shelf: string | null | undefined) => (shelf ? { shelf } : {});
const samePlace = (a: Place, b: Place) => placeKey(a) === placeKey(b);
const sameGoods = (a: Goods3, b: Goods3) => a.item === b.item && a.warehouse === b.warehouse && a.batch === b.batch;
export const total = (rows: { quantity: bigint }[]) => rows.reduce((sum, row) => sum + row.quantity, 0n);

export interface ModelOptions {
  /** The organization's time zone. */
  timeZone?: string;
  /** The moment of the call, in milliseconds. */
  now?: () => number;
}
export type Stock = ReturnType<typeof createStock>;

export function createStock({ timeZone = 'UTC', now = Date.now }: ModelOptions = {}) {
  const calendar = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const dayOf = (moment: number): Day => calendar.format(moment);

  const items = new Map<string, StoredItem>();
  const highestExceed = new Map<string, { purchase: bigint; sales: bigint }>();
  const parentGroups = new Map<string, string | undefined>();
  const warehouses = new Map<string, { active: boolean }>();
  const batches = new Map<string, Batch>();
  const levels = new Map<string, StoredLevel>();
  const movements = new Map<string, StoredMovement>();
  const counts = new Map<string, StoredCount>();
  const countings = new Map<string, Counting>();
  const closings: Day[] = [];
  const ledger: Row[] = [];
  /** `trade.ts` puts its own here. */
  const orders: OrderSide = {
    protect: () => {}, coming: () => 0n, reserved: () => 0n, names: () => false, hasOpenLines: () => false, reserveFor: () => {}, itemFor: () => '',
    unlink: () => {},
  };
  /** And `bills.ts` here. */
  const billing: BillingSide = {
    installed: false, billed: () => 0n, toCredit: () => 0n, moreToCredit: () => undefined, billedFrom: () => undefined, names: () => false, checkTaxRate: () => {}, isTaxRateActive: () => true, checkCredit: () => {}, confirmed: () => {}, onHold: () => false, totalToApprove: () => 0n,
    depositOf: () => null, totalOf: () => null, checkDeposit: () => {},
  };
  const accountsClosings: Day[] = [];
  const accountsClosedThrough = () => accountsClosings.at(-1) ?? '';
  const costs: CostSide = { installed: false, mayConfirm: () => {}, confirmed: () => {}, names: () => false, mayClose: () => {} };
  /** And `making.ts` here. */
  const making: MakingSide = {
    names: () => false, holds: () => false, needs: () => false, uses: () => undefined, isActive: () => true, reserved: () => 0n, holding: () => [], waiting: () => [], reservers: () => [], coming: () => 0n, asking: () => [],
    material: () => refuse(126, 'There are no work orders'), unlink: () => {},
  };
  /** `lines` and `supplier` come from `trade.ts`, the rest from `making.ts`. */
  const outside: OutsideSide = {
    lines: () => [], supplier: (code) => ({ name: code, address: null }), operation: () => refuse(272, 'There are no work orders'), numberOf: () => null, report: () => ({}), takeBack: () => [],
  };
  /** And `document-approvals.ts` here. */
  const approval: ApprovalSide = {
    actor: { who: 'somebody', agent: false }, checkFree: () => {}, saved: () => {}, deleted: () => {}, lastConfirmed: () => null, confirming: () => ({}), submitting: () => ({}), posting: () => ({}), itemSet: () => {},
  };
  /** And `converting.ts` here. */
  const converting: ConvertingSide = { stops: () => [] };
  /** And `planner.ts` here. */
  const planning: PlanningSide = { isPlanned: () => false, reserveThrough: () => null, isInstalled: () => false, daysToGet: () => 0 };

  /** And `quality.ts` here. */
  const nothing: QualityStep = { kept: [], inspected: [], done: () => [] };
  const quality: QualitySide = {
    keepers: () => [], isBlocked: () => false, posting: () => nothing, reversing: () => nothing, whenMade: () => null, inspectPieces: () => '', scrappedOf: () => [], openFor: () => [], waitingFrom: () => 0n,
    pieces: () => ({ toInspect: 0n, held: 0n, scrapped: 0n, keptBy: [] }), checkPlan: (plan) => void known(undefined, `plan ${plan}`), shelfOf: () => null, holdOn: () => undefined,
  };
  /** And `shelves.ts` here. */
  const shelves: ShelfSide = {
    has: () => false, check: (shelf) => void known(undefined, `shelf ${shelf}`), inOrder: () => [], place: () => 0, under: () => [], usual: () => undefined, use: () => {}, names: [],
  };

  /** And `balances.ts` and `correcting.ts` here. */
  const checking: CheckingSide = { beside: () => [], closing: () => () => {}, checkHeld: () => {}, trying: null };

  // ---- Shared checks ----

  const refused = ({ rule, message, details }: Refusal): Answer => ({ ok: false, rule, says: message, ...details });
  const answer = (work: Work): Answer => {
    try {
      const done = work() ?? {};
      if (!Array.isArray(done)) return { ok: true, ...done };
      return done.length > 0 ? { ok: true, again: done } : { ok: true };
    } catch (error) {
      if (error instanceof Waits) {
        const said = error.then();
        return said instanceof Refusal ? refused(said) : { ok: true, ...said };
      }
      if (!(error instanceof Refusal)) throw error;
      return refused(error);
    }
  };
  const undo = createUndo(answer);
  /** What a posting answers. */
  const told = (again: Again[], inspections: string[]): Done => (
    { ...(again.length > 0 ? { again } : {}), ...(inspections.length > 0 ? { inspections } : {}) }
  );
  const allow = (by: PermissionSet[], act: Act) => {
    if (!may(by, act)) refuse('role', `${by.join(', ') || 'nobody'} may not ${act}`);
  };
  /** For a mistake of the test, which is not an answer of the rules. */
  const known = <T>(value: T | undefined, what: string): T => {
    if (value === undefined) throw new Error(`The model does not know ${what}`);
    return value;
  };
  const itemOf = (code: string) => known(items.get(code), `item ${code}`);
  const warehouseOf = (code: string) => known(warehouses.get(code), `warehouse ${code}`);
  const movementOf = (id: string) => known(movements.get(id), `movement ${id}`);
  const countOf = (id: string) => known(counts.get(id), `count ${id}`);

  const limitDecimals = (value: Decimal, rule: Broken, what: string): bigint =>
    parseDecimal(value) ?? refuse(rule, `${what} has more than ${PLACES} decimals: ${value}`);
  /** The smallest quantity of an item. */
  const stepOf = (item: Item) => 10n ** BigInt(PLACES - item.decimals);

  /** On every shelf of the warehouse, and on one place. */
  const rowsOf = (goods: Goods3) => ledger.filter((row) => sameGoods(row, goods));
  const rowsAt = (place: Place) => ledger.filter((row) => samePlace(row, place));
  const keepersAt = (place: Place) => quality.keepers().filter((one) => samePlace(one, place));
  /** Rules 204 and 389: on hand less what waits and is held, whether the batch is good or not, on one shelf or not on one. */
  const usableHere = (place: Place) => onHandAt(place) - keptAt(place);
  /** What the balance keeps: what the ledger and the keepers give, and what was changed underneath. */
  const besideOf = (isOne: (one: Place) => boolean, what: 'on hand' | 'kept') => total(checking.beside().filter((one) => (one.of === 'on hand') === (what === 'on hand') && isOne(one)));
  const onHandAt = (place: Place) => total(rowsAt(place)) + besideOf((one) => samePlace(one, place), 'on hand');
  const keptAt = (place: Place) => total(keepersAt(place)) + besideOf((one) => samePlace(one, place), 'kept');

  /** Rows of the ledger per item, warehouse, batch and shelf. Up to the end of a day without the shelf, which nobody promises (rule 390). */
  const sums = (through?: Day) => {
    const found = new Map<string, Moved>();
    const beside = through === undefined ? checking.beside().filter(({ of }) => of === 'on hand').map((one) => ({ ...one, date: '' })) : [];
    for (const { item, warehouse, batch, shelf, quantity, date } of [...ledger, ...beside]) {
      if (through !== undefined && date > through) continue;
      const place = { item, warehouse, batch, ...(through === undefined ? onShelf(shelf) : {}) };
      const key = placeKey(place);
      const sum = found.get(key) ?? { ...place, quantity: 0n };
      sum.quantity += quantity;
      found.set(key, sum);
    }
    return [...found.values()]
      .filter((sum) => sum.quantity !== 0n)
      .sort((a, b) => compare(a.item, b.item) || compare(a.warehouse, b.warehouse) || compare(a.batch ?? '', b.batch ?? '') || shelves.place(a.shelf) - shelves.place(b.shelf));
  };

  /** Rule 13. */
  const isClosed = (date: Day) => date <= (closings.at(-1) ?? '');
  /** Rules 12 and 13. */
  const checkDate = (date: Day) => {
    if (date > dayOf(now())) refuse(12, `${date} is later than today`);
    if (isClosed(date)) refuse(13, `${date} is closed, through ${closings.at(-1)}`);
  };
  /** Rule 10. */
  const checkLineCount = ({ length }: unknown[]) => {
    if (length < 1 || length > MAX_LINES) refuse(10, `A document is posted with 1 to ${MAX_LINES} lines, not ${length}`);
  };
  /** Rule 11. */
  const checkWarehouse = (code: string) => {
    if (!warehouseOf(code).active) refuse(11, `Warehouse ${code} is inactive`);
  };
  /** Rule 15. */
  const checkBatch = (item: Item, batch: string | null) => {
    if (item.batches && batch === null) refuse(15, `${item.code} needs a batch`);
    if (!item.batches && batch !== null) refuse(15, `${item.code} takes no batch`);
    if (batch !== null && !batches.has(keyOf(item.code, batch))) refuse(15, `${batch} is not a batch of ${item.code}`);
  };

  /** Rule 50. */
  const checkMoves = ({ code, kind }: Item) => {
    if (kind === 'service') refuse(50, `${code} is a service and never in stock`);
  };

  /** Rules 1 and 2, with what the unit holds now, or with what it `held` (rule 26). */
  const convert = (line: Pick<MovementLine, 'item' | 'quantity' | 'unit'>, held?: bigint) => {
    const item = itemOf(line.item);
    const quantity = limitDecimals(line.quantity, 1, 'The quantity');
    if (quantity <= 0n) refuse(1, `The quantity is not above zero: ${line.quantity}`);
    const step = stepOf(item);
    const one = 10n ** BigInt(PLACES);
    if (line.unit === undefined || line.unit === item.unit) {
      if (quantity % step !== 0n) refuse(2, `${line.quantity} ${item.unit} has more decimals than ${item.code}`);
      return { perUnit: one, base: quantity };
    }
    const perUnit = held ?? item.units.get(line.unit) ?? refuse(2, `${item.code} is not handled in ${line.unit}`);
    // quantity × perUnit counts in ten decimals, so the step it is rounded to does too.
    const exact = quantity * perUnit;
    if (item.decimals === 0 && exact % (step * one) !== 0n) refuse(2, `${line.quantity} ${line.unit} is not a whole number of ${item.unit}`);
    const base = roundHalfAway(exact, step * one) / one;
    if (base === 0n) refuse(2, `${line.quantity} ${line.unit} rounds to zero`);
    return { perUnit, base };
  };

  /** Rules 14 and 390: the first day that these changes of the same goods, together less than nothing, would leave below zero. Shelves do not matter. */
  const firstDayBelowZero = (changes: (Goods3 & Pick<Change, 'quantity' | 'date'>)[]) => {
    const rows = rowsOf(changes[0]);
    const first = changes.map(({ date }) => date).sort()[0];
    const days = new Set([...changes, ...rows].map(({ date }) => date).filter((day) => day >= first));
    return [...days].sort()
      .map((day) => ({ day, less: total(changes.filter(({ date }) => date <= day)), left: total([...rows, ...changes].filter(({ date }) => date <= day)) }))
      .find(({ less, left }) => less < 0n && left < 0n);
  };

  /** Rules 6 and 14: the most that can leave on this day. */
  const canLeave = ({ date, ...goods }: Goods3 & { date: Day }) => {
    const rows = rowsOf(goods);
    return [date, ...rows.map((row) => row.date).filter((day) => day > date)]
      .map((day) => total(rows.filter((row) => row.date <= day)))
      .reduce((least, left) => (left < least ? left : least));
  };

  const nameOf = ({ item, warehouse, batch, shelf }: Place) => `${item}${batch === null ? '' : ` ${batch}`} in ${warehouse}${shelf ? ` ${shelf}` : ''}`;
  /** Rule 383: where else in the warehouse an item lies. */
  const elsewhere = (place: Place) => {
    const its = sums().filter((one) => one.item === place.item && one.warehouse === place.warehouse);
    if (!place.shelf && its.every(({ shelf }) => !shelf)) return {};
    return {
      elsewhere: its.filter((one) => !samePlace(one, place)).sort((a, b) => shelves.place(a.shelf) - shelves.place(b.shelf))
        .map((one) => ({ shelf: one.shelf ?? null, batch: one.batch, usable: formatDecimal(usableHere(one)) })),
    };
  };

  /** Rule 204, once the posting has changed what waits and is held by `kept`. */
  const checkKept = (out: Change[], kept: Kept[]) => {
    const refused = out.flatMap((place) => {
      const keepers = keepersAt(place);
      const onHand = onHandAt(place);
      const stays = keptAt(place) + total(kept.filter((one) => samePlace(one, place)));
      return onHand + place.quantity < stays ? [{ place, onHand, stays, keepers: keepers.filter(({ document }) => !kept.some((one) => one.document === document)) }] : [];
    });
    if (refused.length === 0) return;
    const keepers = refused.flatMap((one) => one.keepers);
    const says = refused.map((one) => `${formatDecimal(one.onHand)} ${nameOf(one.place)}, ${formatDecimal(one.stays)} of them wait or are held`);
    refuse(204, `${says.join('; ')} (${keepers.map(({ document, ask }) => `${document}${ask === null ? '' : `, ask ${ask}`}`).join('; ')})`, keptBy(keepers));
  };
  const keptBy = (keepers: Keeper[]) => (
    { keptBy: [...new Set(keepers.map(({ document }) => document))], ask: [...new Set(keepers.flatMap(({ ask }) => ask ?? []))] }
  );

  /**
   * Rules 5, 6, 7, 14 and 204, then `lastCheck` and the ledger rows, and returns when they were posted. Everything that can refuse a
   * document comes before the first row. Changes of the same goods have the same date. `lastCheck` sees what changes of the goods that
   * neither wait nor are held.
   */
  const write = (document: string, changes: Change[], lastCheck: (changes: Moved[]) => void = () => {}, kept: Kept[] = []): number => {
    const added = (keyFor: (change: Change) => string) => {
      const totals = new Map<string, Change[]>();
      for (const change of changes) totals.set(keyFor(change), [...(totals.get(keyFor(change)) ?? []), change]);
      return [...totals.values()];
    };
    const out = added(placeKey).map((same) => ({ ...same[0], quantity: total(same) })).filter(({ quantity }) => quantity < 0n);
    const short = out.flatMap(({ item, warehouse, batch, shelf, quantity }) => {
      const place = { item, warehouse, batch, ...onShelf(shelf) };
      const onHand = onHandAt(place);
      return onHand + quantity < 0n ? [{ ...place, asked: formatDecimal(-quantity), onHand: formatDecimal(onHand), ...elsewhere(place) }] : [];
    });
    if (short.length > 0) {
      const lies = (one: Shortage) => one.elsewhere?.map(({ shelf, batch, usable: there }) => `, ${there}${batch === null ? '' : ` of ${batch}`} usable ${shelf === null ? 'not on a shelf' : `on ${shelf}`}`).join('') ?? '';
      const says = short.map((s) => `${nameOf(s)}: ${s.asked} asked, ${s.onHand} on hand${lies(s)}`);
      refuse(6, says.join('; '), { short });
    }
    for (const same of added(({ item, warehouse, batch }) => keyOf(item, warehouse, batch))) {
      const gap = firstDayBelowZero(same);
      if (!gap) continue;
      const left = formatDecimal(gap.left);
      refuse(14, `${same[0].item} in ${same[0].warehouse} would end ${gap.day} with ${left}`, { day: gap.day, left });
    }
    checkKept(out, kept);
    lastCheck([...changes, ...kept.map((one) => ({ ...one, quantity: -one.quantity }))]);
    if (checking.trying === document) throw new Tried();
    const postedAt = now();
    ledger.push(...changes.map(({ shelf, ...change }) => ({ ...change, ...onShelf(shelf), document, postedAt })));
    shelves.use(changes.flatMap(({ shelf, quantity }) => (shelf && quantity > 0n ? [shelf] : [])));
    return postedAt;
  };

  /** Rules 13 and 18: the rows that take back a document, dated `date`. */
  const mirror = (id: string, original: Day, date: Day) => {
    if (date < original) refuse(18, `${date} is before ${id}, dated ${original}`);
    checkDate(date);
    const rows = ledger.flatMap((row, index) => (row.document === id ? [{ ...row, reverses: index + 1 }] : []));
    for (const warehouse of new Set(rows.map((row) => row.warehouse))) checkWarehouse(warehouse);
    return rows.map(({ item, warehouse, batch, shelf, quantity, reason, line, reverses }): Change => {
      // Rule 391, but for a line that names a hold (rule 389).
      const hold = quality.holdOn(id, line);
      return { date, item, warehouse, batch, ...onShelf(hold === undefined ? shelf : quality.shelfOf(hold)), quantity: -quantity, reason, line, reverses };
    });
  };

  // ---- Movements ----

  /**
   * Rules 22a and 388: marks the goods whose last counting may already have seen a movement, and names them. The countings of every shelf
   * ask, and so do counted lines of draft counts where the goods were or were looked for on shelves. Marked is what the posting wrote, has stock or was counted then.
   */
  const markAgain = (changes: Change[], postedAt: number, mayHaveSeen: (countedAt: number, goods: Change[]) => boolean): Again[] =>
    [...new Map(changes.map((change) => [keyOf(change.item, change.warehouse, change.batch), change])).values()].flatMap((goods) => {
      const its = changes.filter((change) => sameGoods(change, goods));
      const counted = [...countings.values()].filter((one) => sameGoods(one, goods) && mayHaveSeen(one.countedAt, its));
      const onDrafts = [...counts.values()].filter(({ status, warehouse }) => status === 'draft' && warehouse === goods.warehouse)
        .flatMap(({ id, countedAt, lines }) => lines.flatMap(({ item, batch, shelf, counted: quantity, countedOn }) => {
          const moment = countedAt ?? countedOn;
          return item === goods.item && batch === goods.batch && quantity !== null && moment !== null && mayHaveSeen(moment, its) ? [{ ...goods, shelf, countedAt: moment, count: id }] : [];
        }));
      const isOnShelves = [...rowsOf(goods), ...[...countings.values()].filter((one) => sameGoods(one, goods)), ...onDrafts].some(({ shelf }) => shelf);
      const asking = [...counted, ...(isOnShelves ? onDrafts : [])].sort((a, b) => b.countedAt - a.countedAt);
      if (asking.length === 0) return [];
      const places = [...its, ...sums().filter((sum) => sameGoods(sum, goods)), ...asking].map(({ item, warehouse, batch, shelf }) => ({ item, warehouse, batch, ...onShelf(shelf) }));
      return [...new Map(places.map((place) => [placeKey(place), place])).values()].sort((a, b) => shelves.place(a.shelf) - shelves.place(b.shelf)).map((place) => {
        const counting = countings.get(placeKey(place)) ?? { ...place, countedAt: 0, count: asking[0].count, againSince: null };
        countings.set(placeKey(place), counting);
        counting.againSince ??= postedAt;
        const { count } = asking.find((one) => samePlace(one, place)) ?? asking[0];
        return { ...place, count };
      });
    });

  /** The same for a document that is entered late, and for one that takes back another. */
  const markLate = (changes: Change[], postedAt: number, date: Day) =>
    dayOf(postedAt) > date ? markAgain(changes, postedAt, (countedAt) => date <= dayOf(countedAt)) : [];
  // A report has a row for each time that pieces of it came into stock: the first counts.
  const markTakenBack = (changes: Change[], postedAt: number) =>
    markAgain(changes, postedAt, (countedAt, goods) => ledger[goods[0].reverses! - 1].postedAt <= countedAt);

  /**
   * The lines of a draft as they are saved: one that is no longer given is deleted, a number that is not one of the draft's own is
   * ignored, and that of a deleted line is not given again.
   */
  const numbered = <T extends { line?: number }>(given: T[], before?: { lines: { line: number }[]; lastLine: number }) => {
    const own = new Set(before?.lines.map(({ line }) => line));
    let lastLine = before?.lastLine ?? 0;
    const lines = structuredClone(given)
      .map((line) => ({ ...line, line: line.line !== undefined && own.delete(line.line) ? line.line : ++lastLine }))
      .sort((a, b) => a.line - b.line);
    return { lines, lastLine };
  };

  type HoldLine = Pick<NumberedLine, 'line' | 'item' | 'batch' | 'quantity' | 'unit' | 'hold'>;
  /**
   * Rule 214 for the lines of a draft that is saved again: one that names a hold stays as the decision made it or goes, and may ask
   * for less, never for more. `head` is what the decision gave the document.
   */
  const keepHolds = <T extends HoldLine>(lines: T[], before: T[] = [], head: { now: unknown[]; was: unknown[] }, isSame: (line: T, old: T) => boolean = () => true): T[] => {
    const holding = before.filter(({ hold, line }) => hold !== undefined && lines.some((one) => one.line === line));
    if (holding.length > 0 && JSON.stringify(head.now) !== JSON.stringify(head.was)) refuse(214, 'What a decision made keeps its type, reason and warehouse');
    for (const old of holding) {
      const line = lines.find((one) => one.line === old.line)!;
      if (line.item !== old.item || (line.batch ?? null) !== (old.batch ?? null) || !isSame(line, old)) refuse(214, `Line ${old.line} takes ${old.item} of ${old.hold}`);
      const [asked, most] = [baseOf(line), baseOf(old)];
      if (asked !== null && most !== null && asked > most) refuse(214, `Line ${old.line} takes at most ${formatDecimal(most)} of ${old.hold}`);
    }
    return lines.map(({ hold: _, ...line }) => {
      const hold = holding.find((old) => old.line === line.line)?.hold;
      return (hold === undefined ? line : { ...line, hold }) as T;
    });
  };

  type UnitOnLine = Pick<MovementLine, 'item' | 'unit' | 'line'>;
  /**
   * Refuses a unit that the item does not have, on a line as it is entered. One that the item has lost since the line was saved
   * (`before`) stays, and posting refuses it.
   */
  const checkUnits = (lines: UnitOnLine[], before: UnitOnLine[] = []) => {
    for (const { line, item: code, unit } of lines) {
      const item = itemOf(code);
      if (unit === undefined || unit === item.unit || item.units.has(unit)) continue;
      const stays = line !== undefined && before.some((old) => old.line === line && old.item === code && old.unit === unit);
      if (!stays) refuse(2, `${code} is not handled in ${unit}`);
    }
  };

  type ShelfLine = { line: number; item: string; hold?: string; shelf?: string | null; toShelf?: string | null };
  /** Where the lines of a document take goods from (`comesIn` false) or put them. `was`: the warehouse of the draft before. */
  interface Ways { field: 'shelf' | 'toShelf'; warehouse: string | undefined; was?: string; comesIn: boolean; /** Rule 386 gives no usual shelf. */ asGiven?: boolean }
  /** Rules 381, 383, 386 and 389 for the lines of a draft that is saved, and `before` as they were. */
  const placeLines = <T extends ShelfLine>(lines: T[], before: ShelfLine[] | undefined, { field, warehouse, was, comesIn, asGiven = false }: Ways): T[] => lines.map((line) => {
    const { [field]: given, ...rest } = line;
    const old = before?.find((one) => one.line === line.line);
    // Another warehouse empties the shelves of a draft.
    const isLeft = old !== undefined && was !== warehouse && (given ?? null) === (old[field] ?? null);
    const isNew = old === undefined && !given && comesIn && !asGiven && line.hold === undefined && warehouse !== undefined && itemOf(line.item).kind !== 'service';
    const shelf = isNew ? shelves.usual(line.item, warehouse) : isLeft ? undefined : given || undefined;
    if (shelf !== undefined) checkShelf(line, shelf, warehouse, comesIn);
    return { ...rest, ...(shelf === undefined ? {} : { [field]: shelf }) } as unknown as T;
  });
  const checkShelf = (line: ShelfLine, shelf: string, warehouse: string | undefined, comesIn: boolean) => {
    if (line.hold !== undefined) refuse(389, `Line ${line.line} takes the goods of ${line.hold}, which names the shelf`);
    if (itemOf(line.item).kind === 'service') refuse(276, `${line.item} is a service and lies on no shelf`);
    shelves.check(shelf, warehouse, comesIn);
  };
  /** The shelf of a line that is posted, checked again: that of its hold where it names one. */
  const shelfOf = (line: ShelfLine, field: 'shelf' | 'toShelf', warehouse: string | undefined, comesIn: boolean) => {
    const shelf = line[field] || undefined;
    if (shelf !== undefined) checkShelf(line, shelf, warehouse, comesIn);
    return line.hold === undefined ? shelf : quality.shelfOf(line.hold) ?? undefined;
  };

  /** What a draft says, however its numbers and its base unit were typed. */
  const asWritten = ({ type, reason, date, from, to, note, partner, lines }: StoredMovement) => {
    const exact = (value: Decimal) => {
      const parsed = parseDecimal(value);
      return parsed === null ? String(value) : formatDecimal(parsed);
    };
    const its = lines.map(({ line, item, batch, quantity, unit = itemOf(item).unit, unitCost, hold, shelf, toShelf }) => (
      [line, item, batch, exact(quantity), unit, unitCost === undefined ? null : exact(unitCost), hold, shelf || null, toShelf || null]
    ));
    return JSON.stringify([type, reason, date, from, to, note || null, partner, its]);
  };

  /** What a draft needs before it can be saved, and `before` is it as it was. Everything else is checked when it is posted. */
  const checkDraft = ({ type, reason, from, to, lines }: Movement, before?: StoredMovement) => {
    if (type === 'transfer' ? reason !== undefined : !REASONS[type].includes(reason ?? '')) refuse('document', `Not a reason for a ${type}: ${reason}`);
    if ((type !== 'receipt') !== (from !== undefined)) refuse('document', `The from warehouse does not fit a ${type}`);
    if ((type !== 'issue') !== (to !== undefined)) refuse('document', `The to warehouse does not fit a ${type}`);
    if (type !== 'receipt' && lines.some((line) => line.unitCost !== undefined)) refuse('document', 'Only a receipt has a unit cost');
    if (type !== 'transfer' && lines.some(({ toShelf }) => toShelf)) refuse(383, `A ${type} has no shelf to put on beside its own`);
    checkUnits(lines, before?.lines);
  };

  /** Rules 15, 16 and 215. */
  const checkBatchOn = (line: MovementLine, { type, reason, date }: Pick<StoredMovement, 'type' | 'reason' | 'date'>, by: PermissionSet[]) => {
    const item = itemOf(line.item);
    checkBatch(item, line.batch ?? null);
    const expires = line.batch === undefined ? undefined : batches.get(keyOf(item.code, line.batch))?.expires;
    const mustBeGood = type === 'issue' && reason !== 'scrap' && reason !== 'returned to supplier';
    if (mustBeGood && line.batch !== undefined && quality.isBlocked(item.code, line.batch)) refuse(215, `${item.code} ${line.batch} is blocked`);
    if (mustBeGood && expires !== undefined) {
      if (date > expires) refuse(16, `${item.code} ${line.batch} expired on ${expires}`);
      if (dayOf(now()) > expires) allow(by, 'post an issue of a batch that has expired since');
    }
  };
  const checkLine = (line: MovementLine, movement: StoredMovement, by: PermissionSet[]) => {
    const item = itemOf(line.item);
    checkMoves(item);
    if (movement.type === 'receipt' && item.active === false) refuse(11, `${item.code} is inactive`);
    checkBatchOn(line, movement, by);
    if (line.unitCost !== undefined) limitDecimals(line.unitCost, 'document', 'The unit cost');
  };

  /** `asks`: somebody presses *Post*, and not the decision about a hold (rule 349). */
  const post = (id: string, by: PermissionSet[], asks = false): Done => {
    allow(by, 'post a movement');
    const movement = movementOf(id);
    if (movement.status !== 'draft') refuse(8, `${id} is already ${movement.status}`);
    if (asks) approval.checkFree(id);
    checking.checkHeld(id, movement.lines);
    const { type, reason, date, from, to, note, lines } = movement;
    if (CORRECTIONS.includes(reason ?? '')) allow(by, 'post a correction');
    if (reason === 'other' && !note?.trim()) refuse('document', 'The reason *other* needs a note');
    const isWithin = type === 'transfer' && from === to;
    if (isWithin && lines.some(({ shelf, toShelf }) => (shelf || null) === (toShelf || null))) refuse(9, 'The two warehouses or the two shelves of a transfer must differ');
    if (type === 'issue' && reason === 'sale' && movement.partner !== undefined && billing.onHold(movement.partner)) refuse(85, `${movement.partner} is on hold`);
    checkLineCount(lines);
    checkDate(date);
    for (const warehouse of [from, to]) if (warehouse !== undefined) checkWarehouse(warehouse);

    const converted = lines.map((line) => {
      checkLine(line, movement, by);
      if (type !== 'transfer' && line.toShelf) refuse(383, `Line ${line.line} of a ${type} names a shelf to put on beside its own`);
      const [shelf, toShelf] = type === 'transfer' ? [shelfOf(line, 'shelf', from, false), shelfOf(line, 'toShelf', to, true)]
        : type === 'issue' ? [shelfOf(line, 'shelf', from, false)] : [undefined, shelfOf(line, 'shelf', to, true)];
      return { line, shelf, toShelf, ...convert(line) };
    });
    const changes = converted.flatMap(({ line, shelf, toShelf, base }) => {
      const change = { date, item: line.item, batch: line.batch ?? null, reason: isWithin ? 'moved within' : reason ?? type, line: line.line, reverses: null };
      return [
        ...(from === undefined ? [] : [{ ...change, warehouse: from, ...onShelf(shelf), quantity: -base }]),
        ...(to === undefined ? [] : [{ ...change, warehouse: to, ...onShelf(toShelf), quantity: base }]),
      ];
    });
    // Rule 42: scrap reports what is already so.
    const goods = converted.map(({ line: { line, item, batch = null, hold }, shelf, toShelf, base }) => ({ line, item, batch, shelf: shelf ?? toShelf, base, hold }));
    const step = quality.posting({ document: id, reason: reason ?? type, warehouse: (from ?? to)!, partner: movement.partner, lines: goods });
    let approved: Done = {};
    const postedAt = write(id, changes, (moved) => {
      if (reason !== 'scrap') orders.protect(moved);
      // Rule 341, as part 7E has it: one that stays in its warehouse needs nobody.
      if (asks && !isWithin) approved = approval.posting(movement, converted.map(({ line: { item }, base }) => ({ item, base })));
    }, step.kept);
    movement.status = 'posted';
    movement.postedLines = converted.map(({ line, shelf, toShelf, perUnit, base }) => ({
      ...line,
      ...onShelf(type === 'receipt' ? toShelf : shelf),
      unit: line.unit ?? itemOf(line.item).unit,
      baseUnitsPerUnit: formatDecimal(perUnit),
      baseQuantity: formatDecimal(base),
    }));
    return { ...told(markLate(changes, postedAt, date), step.done()), ...approved };
  };

  /** Rule 18. */
  const reverse = (id: string, as: string, date: Day, by: PermissionSet[]): Done => {
    allow(by, 'reverse a movement');
    const original = movementOf(id);
    if (movements.has(as)) throw new Error(`${as} is taken`);
    if (original.status === 'draft') refuse(18, `${id} is not posted`);
    if (original.status === 'reversed') refuse(8, `${id} is already reversed`);
    if (original.status === 'reversal') refuse(18, `${id} is itself a reversal`);
    // Rule 52 holds a sale to its bills by the day, also to one that has been reversed since. A supplier may bill ahead (rule 70).
    const isSale = original.reason === 'sale';
    if (isSale && original.lines.some(({ line }) => billing.billed({ movement: id, line }) > 0n)) refuse(59, `${id} is billed: reverse the bill first`);
    const billedOn = isSale ? original.lines.flatMap(({ line }) => billing.billedFrom({ movement: id, line }, date) ?? []).sort()[0] : undefined;
    if (billedOn !== undefined) refuse(59, `${id} was billed on ${billedOn}: it is reversed from the day on which the bill was`, { day: billedOn });
    const changes = mirror(id, original.date, date);
    const step = quality.reversing(id);
    const postedAt = write(as, changes, orders.protect, step.kept);
    original.status = 'reversed';
    const postedLines = known(original.postedLines, `the lines of ${id}`).map(({ line, item, batch, shelf, toShelf, baseQuantity }) => (
      { line, item, batch, ...(original.type === 'transfer' ? { ...onShelf(toShelf), ...(shelf ? { toShelf: shelf } : {}) } : onShelf(changes.find((one) => one.line === line)?.shelf)), quantity: baseQuantity, unit: itemOf(item).unit, baseUnitsPerUnit: '1', baseQuantity }
    ));
    const [from, to] = original.type === 'transfer' ? [original.to, original.from] : [original.from, original.to];
    movements.set(as, { ...original, id: as, date, from, to, status: 'reversal', reverses: id, lines: postedLines, postedLines });
    step.done();
    return told(markTakenBack(changes, postedAt), []);
  };

  /** A line of a draft in the base unit, or `null` for a quantity that posting will refuse. */
  const baseOf = (line: Pick<MovementLine, 'item' | 'quantity' | 'unit'>, held?: bigint): bigint | null => {
    try {
      return convert(line, held).base;
    } catch (error) {
      if (error instanceof Refusal) return null;
      throw error;
    }
  };

  /**
   * Rule 47: what a line of a draft asks for, where a button looks so that nothing is asked for twice. A quantity that Submit or Confirm would
   * refuse counts as it is, not rounded. One that breaks rule 1, or is in a unit that the item no longer has, says no quantity, and counts for
   * nothing.
   */
  const asks = (line: Pick<MovementLine, 'item' | 'quantity' | 'unit'>): Asked => {
    const base = baseOf(line);
    if (base !== null) return { exact: exactly(base) };
    const { unit, units } = itemOf(line.item);
    const perUnit = line.unit === undefined || line.unit === unit ? 10n ** BigInt(PLACES) : units.get(line.unit) ?? 0n;
    const exact = (parseDecimal(line.quantity) ?? 0n) * perUnit;
    return exact > 0n ? { exact } : NOTHING_ASKED;
  };
  /** What is left of `needed` after what drafts ask for, up to the decimals of the item, because nobody could order or make the other half. Zero when they ask for all of it. */
  const leftAfter = (item: string, needed: bigint, asked: Asked[]): bigint => {
    const left = asked.reduce((rest, { exact }) => rest - exact, exactly(needed));
    const step = exactly(stepOf(itemOf(item)));
    return left > 0n ? (left + step - 1n) / step * stepOf(itemOf(item)) : 0n;
  };

  /**
   * Rules 17, 215 and 385, for a draft that takes its stock from `from`: into batches, and where the warehouse has shelves each batch into
   * shelves. A line's further fields go on to its pieces.
   */
  const fillIn = <T extends NumberedLine>(movement: { date: Day; lines: T[]; lastLine: number }, from: string) => {
    const hasShelves = shelves.has(from);
    // Without shelves a batch is one place, wherever it lies.
    const placeOf = (item: string, batch: string | null, shelf?: string | null): Place => ({ item, warehouse: from, batch, ...(hasShelves ? onShelf(shelf) : {}) });
    const free = new Map<string, bigint>();
    for (const sum of sums()) {
      if (sum.warehouse !== from || (!hasShelves && sum.batch === null)) continue;
      const key = placeKey(placeOf(sum.item, sum.batch, sum.shelf));
      free.set(key, (free.get(key) ?? 0n) + usableHere(sum));
    }
    const freeAt = (place: Place) => free.get(placeKey(place)) ?? 0n;
    const take = (place: Place, quantity: bigint) => void free.set(placeKey(place), freeAt(place) - quantity);
    /** The earliest date, which need not be the first row posted. */
    const firstReceipt = (item: string, batch: string) =>
      ledger.filter((row) => row.item === item && row.batch === batch && row.quantity > 0n).map((row) => row.date).sort()[0] ?? '';
    /** Good on this day: the document's date, or today when that is later. */
    const goodOn = [movement.date, dayOf(now())].sort()[1];
    const inOrder = (item: string) =>
      [...batches.values()]
        .filter((batch) => batch.item === item && !quality.isBlocked(item, batch.number) && (batch.expires === undefined || batch.expires >= goodOn))
        .map((batch) => ({ number: batch.number, expires: batch.expires ?? '9999-12-31', received: firstReceipt(item, batch.number) }))
        .sort((a, b) => compare(a.expires, b.expires) || compare(a.received, b.received) || compare(a.number, b.number)).map(({ number }) => number);
    const walk = hasShelves ? [null, ...shelves.inOrder(from)] : [null];

    const isFixed = (line: T) => line.hold !== undefined;
    const needsBatch = (line: T) => itemOf(line.item).batches === true && line.batch === undefined;
    const isWhole = (line: T) => !isFixed(line) && !needsBatch(line) && (!hasShelves || !!line.shelf);
    for (const line of movement.lines) if (isWhole(line) && (hasShelves || line.batch !== undefined)) take(placeOf(line.item, line.batch ?? null, line.shelf), baseOf(line) ?? 0n);

    /** What lines that name a batch and no shelf still want of it: the lines without a batch leave it to them, as rule 17 has it. */
    const wanted = new Map<string, bigint>();
    const waits = (line: T) => hasShelves && !isFixed(line) && line.batch !== undefined && !line.shelf;
    const want = (line: T, sign: 1n | -1n) => void wanted.set(keyOf(line.item, line.batch!), (wanted.get(keyOf(line.item, line.batch!)) ?? 0n) + sign * (baseOf(line) ?? 0n));
    for (const line of movement.lines) if (waits(line)) want(line, 1n);

    const split = (line: T): T[] => {
      if (waits(line)) want(line, -1n);
      let open = isFixed(line) || isWhole(line) || itemOf(line.item).kind === 'service' ? null : baseOf(line);
      if (open === null) return [line];
      const own = placeOf(line.item, line.batch ?? null);
      if (!needsBatch(line) && freeAt(own) >= open) {
        take(own, open);
        return [line];
      }
      const inBase = { ...line, unit: undefined };
      const pieces: T[] = [];
      // On a transfer within the warehouse not from where it goes.
      const passed = line.toShelf;
      for (const batch of needsBatch(line) ? inOrder(line.item) : [line.batch ?? null]) {
        const places = (line.shelf ? [line.shelf] : walk).filter((shelf) => !passed || shelf !== passed).map((shelf) => placeOf(line.item, batch, shelf));
        const kept = needsBatch(line) && !line.shelf ? wanted.get(keyOf(line.item, batch)) ?? 0n : 0n;
        let most = total(places.map((place) => ({ quantity: freeAt(place) > 0n ? freeAt(place) : 0n }))) - kept;
        for (const place of places) {
          const taken = [open, most, freeAt(place)].reduce((a, b) => (a < b ? a : b));
          if (taken <= 0n) continue;
          pieces.push({ ...inBase, ...(batch === null ? {} : { batch }), ...onShelf(place.shelf), quantity: formatDecimal(taken) });
          take(place, taken);
          open -= taken;
          most -= taken;
        }
      }
      if (pieces.length === 0) return [line];
      if (open > 0n) pieces.push({ ...inBase, quantity: formatDecimal(open) });
      return pieces;
    };
    // Those that name a shelf first, then the others, each in order of their numbers.
    const pieces = new Map<T, T[]>();
    for (const line of movement.lines) if (line.shelf) pieces.set(line, split(line));
    for (const line of movement.lines) if (!line.shelf) pieces.set(line, split(line));
    const count = [...pieces.values()].reduce((sum, { length }) => sum + length, 0);
    if (count > MAX_LINES && count > movement.lines.length) refuse(10, `The draft would get ${count} lines: split it first`);
    movement.lines = movement.lines.flatMap((line) => pieces.get(line)!.map((piece, index) => ({ ...piece, line: index === 0 ? line.line : ++movement.lastLine })))
      .sort((a, b) => a.line - b.line);
  };
  const fillBatches = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a movement');
    const movement = movementOf(id);
    if (movement.status !== 'draft') refuse(8, `${id} is already ${movement.status}`);
    if (movement.type === 'receipt') refuse(17, 'Batches are filled in on an issue or a transfer');
    approval.checkFree(id);
    const before = JSON.stringify(movement.lines);
    fillIn(movement, known(movement.from, `where ${id} takes its stock`));
    approval.saved(id, false, JSON.stringify(movement.lines) !== before);
  };

  // ---- Counts ----

  const draftCount = (id: string) => {
    const count = countOf(id);
    return count.status === 'draft' ? count : refuse(8, `${id} is already posted`);
  };
  /** Rule 12: a moment that is not later than now. */
  const pastMoment = (moment: number | null) => (moment !== null && moment > now() ? refuse(12, 'Counted at is later than now') : moment);
  const inGroup = (group: string | undefined, wanted: string | undefined): boolean =>
    wanted === undefined || group === wanted || (group !== undefined && inGroup(parentGroups.get(group), wanted));

  const isCountedOn = (count: StoredCount, shelf: string | null | undefined) => count.shelf === undefined || (!!shelf && shelves.under(count.shelf).includes(shelf));
  /** Rule 19. */
  const loadStock = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a count');
    const count = draftCount(id);
    checkWarehouse(count.warehouse);
    const taken = new Set([...counts.values()]
      .filter((other) => other.status === 'draft' && other.warehouse === count.warehouse)
      .flatMap((other) => other.lines.map((line) => placeKey({ ...line, warehouse: other.warehouse }))));
    // Rule 388: of one shelf with everything under it, and in walking order.
    const missing = sums().filter((sum) =>
      sum.warehouse === count.warehouse && isCountedOn(count, sum.shelf) && inGroup(itemOf(sum.item).group, count.group) && !taken.has(placeKey(sum)))
      .sort((a, b) => shelves.place(a.shelf) - shelves.place(b.shelf));
    for (const { item, batch, shelf } of missing.slice(0, Math.max(0, MAX_LINES - count.lines.length))) {
      count.lines.push({ item, batch, ...onShelf(shelf), counted: null, countedOn: null });
    }
  };

  /** Rules 2 and 15 for a line of a count, which is in the base unit and may be 0. */
  const checkCountLine = (item: Item, batch: string | null, counted: bigint | null) => {
    checkMoves(item);
    checkBatch(item, batch);
    if (counted === null) return;
    if (counted < 0n) refuse(1, `The counted quantity is below zero: ${formatDecimal(counted)}`);
    if (counted % stepOf(item) !== 0n) refuse(2, `${formatDecimal(counted)} ${item.unit} has more decimals than ${item.code}`);
  };

  /** Saves the counted quantity of a line, and adds the line when it is not there yet. `null` empties it, with all that was known of it. */
  const enter = (id: string, itemCode: string, batch: string | null, quantity: Decimal | null, by: PermissionSet[], shelf: string | null) => {
    allow(by, 'write a count');
    const count = draftCount(id);
    const item = itemOf(itemCode);
    const counted = quantity === null ? null : limitDecimals(quantity, 1, 'The counted quantity');
    checkCountLine(item, batch, counted);
    let line = count.lines.find((other) => other.item === itemCode && other.batch === batch && (other.shelf ?? null) === (shelf || null));
    if (!line) {
      // A line that is there keeps its shelf, also when that stands elsewhere since.
      if (shelf) shelves.check(shelf, count.warehouse, false);
      if (!isCountedOn(count, shelf)) refuse(388, `${id} is for ${count.shelf} and what is under it`);
      count.lines.push((line = { item: itemCode, batch, ...onShelf(shelf), counted: null, countedOn: null }));
    }
    line.counted = counted;
    line.countedOn = counted === null ? null : (line.countedOn ?? now());
    if (counted === null) delete line.system;
  };

  /** What the system held (rule 20), after every check of Post but three: the lines that rules 13, 22 and 23 refuse are named. */
  const lookThrough = ({ warehouse, countedAt, lines }: StoredCount) => {
    checkLineCount(lines);
    checkWarehouse(warehouse);

    // The item may have changed since a line was saved: until its first ledger row, rule 4 does not hold it.
    // A line left empty was not counted and is not looked at.
    for (const line of lines) if (line.counted !== null) checkCountLine(itemOf(line.item), line.batch, line.counted);
    for (const { shelf } of lines) if (shelf) shelves.check(shelf, warehouse, false);

    // What has been posted at the counting time is in the system's quantity; the rest came since. Rule 23: the line has that day.
    const counted = lines.flatMap((line, index) => {
      if (line.counted === null) return [];
      const { item, batch } = line;
      const place = { item, warehouse, batch, ...onShelf(line.shelf) };
      const moment = countedAt ?? known(line.countedOn ?? undefined, `when ${item} was counted`);
      const rows = rowsAt(place);
      const system = total(rows.filter((row) => row.postedAt <= moment));
      const since = rows.filter((row) => row.postedAt > moment);
      const change: Change = {
        date: dayOf(moment), ...place, quantity: line.counted - system, reason: 'count', line: index + 1, reverses: null,
      };
      return [{ line, moment, since, system, change }];
    });
    if (counted.length === 0) refuse(21, 'Nothing was counted');

    // A line without a difference writes no row, so its day may be closed.
    const closed = counted.filter(({ change }) => change.quantity !== 0n && isClosed(change.date));
    const countedLater = ({ moment, change }: (typeof counted)[number]) => (countings.get(placeKey(change))?.countedAt ?? moment) > moment;
    // Rule 388: a paper that came late and a reversal are looked at on every shelf, another count only on its own.
    const touched = counted.filter((one) => countedLater(one) || one.since.some((row) => counts.has(row.document) || CORRECTIONS.includes(row.reason))
      || rowsOf(one.change).some((row) => row.postedAt > one.moment && (row.reverses !== null || (!counts.has(row.document) && dayOf(row.postedAt) > row.date && row.date <= one.change.date))));
    // With rule 14: below zero now on its shelf, or at the end of any day since the line's date in the warehouse. Every line of the goods is named.
    const isMissing = ({ change }: (typeof counted)[number]) => {
      const all = counted.filter((one) => sameGoods(one.change, change)).map((one) => one.change);
      return all.some((one) => one.quantity < 0n && total(rowsAt(one)) + one.quantity < 0n) || firstDayBelowZero(all) !== undefined;
    };
    const missing = counted.filter(isMissing);
    // Rule 217.
    const kept = counted.filter(({ change }) => change.quantity < 0n && usableHere(change) + change.quantity < 0n);
    const refused = [
      { rule: 13, why: 'The day it was counted is closed', lines: closed },
      { rule: 22, why: 'Corrected or counted since it was counted', lines: touched },
      { rule: 23, why: 'More is missing than there was', lines: missing },
      { rule: 217, why: 'Less would be left than waits and is held', lines: kept },
    ];
    return { counted, refused };
  };

  /** Rule 20: Work Out Differences. */
  const workOut = (id: string, by: PermissionSet[]): Again[] => {
    allow(by, 'post a count');
    const { counted, refused } = lookThrough(draftCount(id));
    for (const { line, system } of counted) line.system = system;
    return counted.filter((one) => refused.some(({ lines }) => lines.includes(one))).map(({ line: { item, batch, shelf } }) => ({ item, batch, ...onShelf(shelf) }));
  };

  const postCount = (id: string, by: PermissionSet[]) => {
    allow(by, 'post a count');
    const count = draftCount(id);
    const { counted, refused } = lookThrough(count);
    for (const { rule, why, lines } of refused) {
      if (lines.length === 0) continue;
      const again = lines.map(({ line: { item, batch, shelf } }) => ({ item, batch, ...onShelf(shelf) }));
      const keepers = lines.flatMap(({ change }) => (rule === 217 ? keepersAt(change) : []));
      const says = `${why}: count ${lines.map(({ change }) => nameOf(change)).join(', ')} again`;
      refuse(rule, says, { again, ...(rule === 217 ? keptBy(keepers) : {}) });
    }

    write(id, counted.map(({ change }) => change).filter(({ quantity }) => quantity !== 0n));
    shelves.use(count.lines.flatMap(({ shelf }) => shelf ?? []));
    for (const { line, moment, system, change: { item, warehouse, batch, shelf } } of counted) {
      line.system = system;
      // Rule 22a, with or without a difference. Rule 22 has seen to it that no later counting is there.
      const key = placeKey({ item, warehouse, batch, shelf });
      const againSince = countings.get(key)?.againSince ?? null;
      countings.set(key, {
        item, warehouse, batch, ...onShelf(shelf), countedAt: moment, count: id, againSince: againSince !== null && moment > againSince ? null : againSince,
      });
    }
    count.status = 'posted';
  };

  // ---- Running low ----

  /** Rules 24 and 215. */
  const isGood = (item: string, batch: string | null) => {
    if (batch !== null && quality.isBlocked(item, batch)) return false;
    const expires = batch === null ? undefined : batches.get(keyOf(item, batch))?.expires;
    return expires === undefined || expires >= dayOf(now());
  };
  const isGoodIn = (item: string, warehouse: string) => (one: Place) => one.item === item && one.warehouse === warehouse && isGood(item, one.batch);
  const usable = (item: string, warehouse: string): bigint => total(ledger.filter(isGoodIn(item, warehouse))) - total(quality.keepers().filter(isGoodIn(item, warehouse)))
    + besideOf(isGoodIn(item, warehouse), 'on hand') - besideOf(isGoodIn(item, warehouse), 'kept');
  /** The blocked batches of an item that a warehouse has. */
  const blockedIn = (item: string, warehouse: string) =>
    [...new Set(sums().flatMap((sum) => (sum.item === item && sum.warehouse === warehouse && sum.batch !== null && quality.isBlocked(item, sum.batch) ? [sum.batch] : [])))];
  /** Whether something of an item in a warehouse waits, is held or is of a blocked batch. */
  const isKeptBack = (item: string, warehouse: string) => quality.keepers().some((one) => one.item === item && one.warehouse === warehouse) || blockedIn(item, warehouse).length > 0;
  /** Rule 218: what waits is expected to pass. */
  const expected = (item: string, warehouse: string) => usable(item, warehouse) + total(quality.keepers().filter(({ waits }) => waits).filter(isGoodIn(item, warehouse)));
  /** Rules 48, 127 and 218. */
  const project = (item: string, warehouse: string) => expected(item, warehouse) + orders.coming(item, warehouse) + making.coming(item, warehouse);

  /** Rules 24 and 48: what a level is, worked out now, or `null` when its item or warehouse is inactive. */
  const lookAt = ({ item, warehouse, minimum, target }: StoredLevel) => {
    if (itemOf(item).active === false || !warehouseOf(warehouse).active || planning.isPlanned(item)) return null;
    const there = usable(item, warehouse);
    const projected = project(item, warehouse);
    const low = projected < minimum;
    return { usable: there, projected, low, suggested: low ? target - projected : null };
  };

  shelves.names.push(
    (shelf) => [...movements.values()].some(({ lines }) => lines.some((line) => line.shelf === shelf || line.toShelf === shelf)),
    (shelf) => [...counts.values()].some((count) => count.shelf === shelf || count.lines.some((line) => line.shelf === shelf)),
  );

  const calls = {
    // ---- Master data. Each call creates the record or replaces it. ----

    saveItem: (item: Item, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write master data');
      if (!Number.isInteger(item.decimals) || item.decimals < 0 || item.decimals > PLACES) refuse(2, `Not a number of decimals: ${item.decimals}`);
      const before = items.get(item.code);
      const fixed = ({ unit, decimals, batches: tracked = false }: Item) => keyOf(unit, String(decimals), String(tracked));
      if (before && fixed(before) !== fixed(item) && (ledger.some((row) => row.item === item.code) || making.holds(item.code))) {
        refuse(4, `${item.code} has moved or is being made or used: its base unit, decimals and batch tracking stay`);
      }
      // Rule 50. Batch tracking is stage 1's alone: an order line does not hold it.
      const ordered = ({ kind = 'stock', unit, decimals }: Item) => keyOf(kind, unit, String(decimals));
      const named = () => ledger.some((row) => row.item === item.code) || orders.names(item.code) || making.names(item.code);
      if (before && ordered(before) !== ordered(item) && named()) {
        refuse(50, `${item.code} is on an order or a bill, or has moved: its kind, base unit and decimals stay`);
      }
      if (item.kind === 'service' && planning.isPlanned(item.code)) refuse(50, `${item.code} is planned by need`);
      const usedBy = item.active === false ? making.uses('service', item.code) : undefined;
      if (usedBy !== undefined) refuse(279, `${usedBy} has ${item.code} done outside`);
      if (item.kind === 'service' && item.batches) refuse(50, `${item.code} is a service and has no batches`);
      const [purchase, sales] = [item.mayExceed, item.mayBeDeliveredAbove].map((value = 0) => {
        const percent = parseDecimal(value);
        if (percent === null || percent % 1000n !== 0n || percent < 0n || percent > 100n * 10n ** BigInt(PLACES)) {
          return refuse(35, `Not a percentage from 0 to 100 with at most 2 decimals: ${value}`);
        }
        return percent;
      });
      billing.checkTaxRate(item.taxRate);
      items.set(item.code, { ...item, units: before?.units ?? new Map() });
      const highest = highestExceed.get(item.code) ?? { purchase: 0n, sales: 0n };
      highestExceed.set(item.code, { purchase: purchase > highest.purchase ? purchase : highest.purchase, sales: sales > highest.sales ? sales : highest.sales });
    }),
    item: (code: string): Item => {
      const { units: _, ...item } = itemOf(code);
      return item;
    },
    /** The highest percentages by which this item was ever allowed to exceed an order: what is received, and what is delivered. */
    highestExceed: (code: string) => {
      const { purchase, sales } = known(highestExceed.get(code), `item ${code}`);
      return { mayExceed: formatDecimal(purchase), mayBeDeliveredAbove: formatDecimal(sales) };
    },
    /** Another unit of an item, and how many base units it holds. */
    saveUnit: (item: string, unit: string, holds: Decimal, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write master data');
      if (unit === itemOf(item).unit) refuse(2, `${unit} is the base unit of ${item}`);
      const size = limitDecimals(holds, 2, 'What the unit holds');
      if (size <= 0n) refuse(2, `A unit holds more than zero, not ${holds}`);
      itemOf(item).units.set(unit, size);
    }),
    deleteUnit: (item: string, unit: string, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write master data');
      itemOf(item).units.delete(unit);
    }),
    saveGroup: (group: string, parent?: string) => void parentGroups.set(group, parent),
    saveWarehouse: (code: string, active = true, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write master data');
      if (!active && sums().some((sum) => sum.warehouse === code)) refuse(11, `${code} holds stock`);
      if (!active && orders.hasOpenLines(code)) refuse(11, `${code} has open order lines`);
      if (!active && making.needs(code)) refuse(11, `A live work order names ${code}`);
      warehouses.set(code, { active });
    }),
    saveBatch: (batch: Batch, by = ADMINISTRATOR) => answer(() => {
      const key = keyOf(batch.item, batch.number);
      checkMoves(itemOf(batch.item));
      allow(by, batches.has(key) ? 'edit a batch' : 'create a batch');
      batches.set(key, { ...batch });
    }),
    batch: (item: string, number: string): Batch => ({ ...known(batches.get(keyOf(item, number)), `batch ${number} of ${item}`) }),
    saveLevel: ({ item, warehouse, minimum, target }: ReorderLevel, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write a reorder level');
      const [least, most] = [limitDecimals(minimum, 24, 'The minimum'), limitDecimals(target, 24, 'The target')];
      if (most < least) refuse(24, `The target ${target} is below the minimum ${minimum}`);
      const key = keyOf(item, warehouse);
      const before = levels.get(key);
      checkMoves(itemOf(item));
      levels.set(key, { usable: null, projected: null, low: false, suggested: null, ...before, item, warehouse, minimum: least, target: most });
    }),
    /** Rules 12 and 13: closes through a day, or reopens with an earlier one. */
    close: (through: Day, by = ADMINISTRATOR, { anyway = false }: { anyway?: boolean } = {}) => answer(() => {
      allow(by, 'add a closing');
      if (through > dayOf(now())) refuse(12, `${through} is later than today`);
      if (through < accountsClosedThrough()) refuse(87, `The accounts are closed through ${accountsClosedThrough()}`);
      const closed = checking.closing('stock', through, anyway);
      closings.push(through);
      closed();
    }),
    /** Rule 87: closes the accounts through a day, or reopens them with an earlier one. */
    closeAccounts: (through: Day, by = ADMINISTRATOR, { anyway = false }: { anyway?: boolean } = {}) => answer(() => {
      allow(by, 'close the accounts');
      if (through >= dayOf(now())) refuse(87, `${through} is not over`);
      if (!isClosed(through)) refuse(87, 'Stock is not closed through that day');
      const closed = checking.closing('accounts', through, anyway);
      costs.mayClose(through);
      accountsClosings.push(through);
      closed();
    }),

    accountsClosedThrough,

    // ---- Movements ----

    /** Creates a draft or replaces it, with all its lines: one that is no longer given is deleted. Rule 8: a posted document stays as it is. */
    save: (movement: Movement, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write a movement');
      const before = movements.get(movement.id);
      if (before && before.status !== 'draft') refuse(8, `${movement.id} is already ${before.status}`);
      if (before) approval.checkFree(movement.id);
      checkDraft(movement, before);
      for (const line of movement.lines) checkMoves(itemOf(line.item));
      if (movement.lines.some((line) => line.unitCost !== undefined)) allow(by, 'see and write unit costs');
      const { lines, lastLine } = numbered(movement.lines, before);
      const head = { now: [movement.type, movement.reason, movement.from, movement.to], was: before ? [before.type, before.reason, before.from, before.to] : [] };
      const kept = keepHolds(lines, before?.lines, head);
      // To another one, but not to nobody.
      if (before?.partner !== undefined && movement.partner === undefined && kept.some(({ hold }) => hold !== undefined)) refuse(214, 'What goes back needs a supplier');
      const takesFrom = movement.type === 'receipt' ? kept : placeLines(kept, before?.lines, { field: 'shelf', warehouse: movement.from, was: before?.from, comesIn: false });
      const placed = movement.type === 'issue' ? takesFrom : placeLines(takesFrom, before?.lines, {
        field: movement.type === 'receipt' ? 'shelf' : 'toShelf', warehouse: movement.to, was: before?.to, comesIn: true, asGiven: movement.from === movement.to,
      });
      const saved: StoredMovement = { ...movement, lines: placed, lastLine, date: movement.date ?? dayOf(now()), status: 'draft' };
      movements.set(movement.id, saved);
      approval.saved(movement.id, before === undefined, before !== undefined && asWritten(before) !== asWritten(saved));
    }),
    post: (id: string, by = ADMINISTRATOR) => answer(() => post(id, by, true)),
    /** Posts a new movement `as` that takes back `id`, dated today unless a date is given. */
    reverse: (id: string, as: string, { date, by = ADMINISTRATOR }: { date?: Day; by?: PermissionSet[] } = {}) =>
      answer(() => reverse(id, as, date ?? dayOf(now()), by)),
    /** Splits the lines of a draft that have no batch. Read them with `movement`. */
    fillBatches: (id: string, by = ADMINISTRATOR) => answer(() => fillBatches(id, by)),
    /** A movement as its reader sees it; once posted, its lines carry the conversion they were posted with. */
    movements: () => [...movements.keys()],
    movement: (id: string, by = ADMINISTRATOR) => {
      const { postedLines, lines, lastLine: _, ...head } = movementOf(id);
      const shown: (NumberedLine & Partial<PostedLine>)[] = structuredClone(postedLines ?? lines);
      if (!may(by, 'see unit costs')) for (const line of shown) delete line.unitCost;
      return { ...head, lines: shown };
    },

    // ---- Counts ----

    startCount: (
      { id, warehouse, shelf, group, countedAt = null }: { id: string; warehouse: string; shelf?: string; group?: string; countedAt?: number | null },
      by = ADMINISTRATOR,
    ) => answer(() => {
      allow(by, 'write a count');
      if (counts.has(id)) throw new Error(`${id} is taken`);
      warehouseOf(warehouse);
      if (shelf !== undefined && !shelves.inOrder(warehouse).includes(shelf)) refuse(388, `${shelf} is no shelf of ${warehouse}`);
      counts.set(id, { id, warehouse, ...onShelf(shelf), group, countedAt: pastMoment(countedAt), status: 'draft', lines: [] });
    }),
    /** For a count written on paper; `null` clears it. What Work Out Differences wrote is gone when it changes. */
    setCountedAt: (id: string, moment: number | null, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write a count');
      const count = draftCount(id);
      if (pastMoment(moment) === count.countedAt) return;
      count.countedAt = moment;
      for (const line of count.lines) delete line.system;
    }),
    loadStock: (id: string, by = ADMINISTRATOR) => answer(() => loadStock(id, by)),
    enter: (id: string, item: string, batch: string | null, quantity: Decimal | null, by = ADMINISTRATOR, shelf: string | null = null) =>
      answer(() => enter(id, item, batch, quantity, by, shelf)),
    /** Writes what the system held on every counted line of a draft, and posts nothing. */
    workOut: (id: string, by = ADMINISTRATOR) => answer(() => workOut(id, by)),
    postCount: (id: string, by = ADMINISTRATOR) => answer(() => postCount(id, by)),
    /** A count as its reader sees it: what the system held, once worked out or posted, is shown to managers only. */
    count: (id: string, by = ADMINISTRATOR) => {
      const { status, warehouse, shelf: of, lines } = countOf(id);
      return {
        status,
        warehouse,
        ...onShelf(of),
        lines: lines.map(({ item, batch, shelf, counted, system }) => ({
          item,
          batch,
          ...onShelf(shelf),
          counted: counted === null ? null : formatDecimal(counted),
          ...(counted !== null && system !== undefined && may(by, "read a count's system quantity")
            ? { system: formatDecimal(system), difference: formatDecimal(counted - system) }
            : {}),
        })),
      };
    },

    // ---- What the rules leave behind ----

    /** What is on hand now, or at the end of a day. Combinations at zero are left out. */
    balances: (through?: Day): Balance[] => sums(through).map(({ quantity, ...key }) => ({ ...key, onHand: formatDecimal(quantity) })),
    /** One quantity on hand: of one batch, or over all of them when `batch` is left out. The same for a shelf, and `null` is what is not on one. */
    onHand: (item: string, warehouse: string, batch?: string | null, shelf?: string | null) => formatDecimal(total(sums().filter((row) =>
      row.item === item && row.warehouse === warehouse && (batch === undefined || row.batch === batch) && (shelf === undefined || (row.shelf ?? null) === shelf)))),
    ledger: (): LedgerRow[] => ledger.map((row, index) => ({ ...row, row: index + 1, quantity: formatDecimal(row.quantity) })),

    /** What has ever been counted, also what is at zero now. */
    countings: (): Counting[] => [...countings.values()].map((counting) => ({ ...counting })).sort((a, b) =>
      compare(a.item, b.item) || compare(a.warehouse, b.warehouse) || compare(a.batch ?? '', b.batch ?? '') || shelves.place(a.shelf) - shelves.place(b.shelf)),

    /** The hourly check, rules 24 and 25: the notices it sends. */
    checkLevels: (): Notice[] => [...levels.values()].flatMap((level) => {
      const wasLow = level.low;
      Object.assign(level, lookAt(level) ?? { usable: null, projected: null, low: false, suggested: null });
      const { item, warehouse, usable: there, suggested } = level;
      return there !== null && suggested !== null && !wasLow
        ? [{ item, warehouse, usable: formatDecimal(there), suggested: formatDecimal(suggested) }]
        : [];
    }),
    /** Rule 204: what is on hand by warehouse and batch, how much of it waits and is held, and *usable here*. */
    inStock: () => sums().map(({ quantity, ...key }) => {
      const keepers = keepersAt(key);
      const [waiting, held] = [true, false].map((waits) => total(keepers.filter((one) => one.waits === waits))
        + total(checking.beside().filter((one) => one.of === (waits ? 'waiting' : 'held') && samePlace(one, key))));
      return { ...key, onHand: formatDecimal(quantity), waiting: formatDecimal(waiting), held: formatDecimal(held), usable: formatDecimal(quantity - waiting - held) };
    }),
    /** The reorder levels as the last check left them. The suggestion is `null` where nothing is low. */
    levels: () => [...levels.values()].map((level) => ({
      item: level.item,
      warehouse: level.warehouse,
      usable: level.usable === null ? null : formatDecimal(level.usable),
      projected: level.projected === null ? null : formatDecimal(level.projected),
      low: level.low,
      suggested: level.suggested === null ? null : formatDecimal(level.suggested),
    })),
  };
  return {
    calls,
    /** For `trade.ts`, `bills.ts`, `money.ts`, `making.ts` and `quality.ts`. */
    inside: {
      now, dayOf, answer, allow, known, limitDecimals, stepOf, items, itemOf, warehouseOf, batches, levels, movements, counts, ledger, orders, billing, costs, making, planning, converting, outside,
      quality, shelves, checking, isClosed, closedThrough: () => closings.at(-1) ?? '', placeLines, shelfOf, sums, undo, told, canLeave, firstDayBelowZero, accountsClosedThrough, approval, checkDate, checkLineCount, checkWarehouse, checkBatchOn, checkUnits, convert, baseOf, asks, leftAfter, write, mirror, markLate,
      markTakenBack, numbered, keepHolds, fillIn, isGood, usable, usableHere, blockedIn, isKeptBack, expected, project, lookAt, parentGroups, warehouseCodes: () => [...warehouses.keys()], keptBy, countings, post,
    },
  };
}
