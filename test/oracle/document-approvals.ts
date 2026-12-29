/**
 * Approval of documents: rules 341 to 351 of docs/stages/07/design.md, part 7C, written from the design alone. Which orders, purchase requests
 * and stock movements wait for somebody, whom they ask, and when an approval holds. The buttons themselves are in `trade.ts`, `requests.ts`
 * and `stock.ts`: each calls `press` as its last check. ⛔ A card that writes posting code does not edit it.
 *
 * Payments and bills without goods have an approval of their own, rule 95: `approvals.ts`.
 */
import { formatDecimal, PLACES } from './decimal';
import type { MoneyData } from './money-data';
import { ADMINISTRATOR, type PermissionSet } from './roles';
import { refuse, Waits, type Decimal, type Done, type NotCounted, type Shown, type Stock } from './stock';
import type { StoredLine, StoredOrder, Trade } from './trade';

/** Rule 341. *Issue* and *transfer* are stock movements of these types. */
export type ApprovalKind = 'purchase order' | 'sales order' | 'purchase request' | 'issue' | 'transfer';
export interface ApprovalRule {
  id: string;
  kind: ApprovalKind;
  /** In the company currency. */
  above: Decimal;
  approvers: string[];
  /** *Their own documents too*. Off when left out. */
  ownToo?: boolean;
  active?: boolean;
}
/** Somebody who presses, writes or decides. */
export interface Colleague {
  who: string;
  /** Holds the position *Approver*. */
  approver?: boolean;
  active?: boolean;
  /** Administers the organization, a role of the platform and not the position *HotERP Administrator*. */
  administrator?: boolean;
}
export type ApprovalAnswer = 'pending' | 'approved' | 'rejected' | 'withdrawn';

const ONE = 10n ** BigInt(PLACES);
const HUNDRED = 100n * ONE;

/** The document as rule 346 compares it. */
interface OrderVersion {
  kind: 'sales order' | 'purchase order'; partner: string; currency: string; total: bigint;
  lines: { line: number; item: string; base: bigint; /** Price × what is left after the discount, for `perUnit` of the base unit. */ price: bigint | null; perUnit: bigint }[];
}
interface RequestVersion {
  kind: 'purchase request';
  lines: { line: number; item: string | null; description: string | null; unit: string | null; quantity: bigint; base: bigint; /** Purchasing set its item. */ isSet: boolean }[];
}
interface MovementVersion { kind: 'issue' | 'transfer'; partner: string | null; reason: string | null; from: string | null; to: string | null; lines: { item: string; base: bigint }[] }
export type Version = OrderVersion | RequestVersion | MovementVersion;

interface Approved {
  version: Version; by: string; at: number;
  /** By pressing, without a request. */
  byPressing: boolean;
  /** Whether the row by which it was approved said *their own documents too* then, for whoever approved it. */
  ownToo: boolean;
  /** Who asked, and who handed the request on as administrator. */
  askedBy: string | null;
  handedOnBy: string[];
}
interface ApprovalRequest { handedOnBy: string[]; askedBy: string; askedOf: string[]; at: number; outcome: ApprovalAnswer | 'deleted'; by: string | null; words: string | null; version: Version; row: { id: string; approvers: string[] } }
interface State {
  answer: ApprovalAnswer | null;
  creator: string;
  changedBy: string[];
  approved: Approved | null;
  wentOn: Version | null;
  requests: ApprovalRequest[];
  /** Counts what has moved the document's *last changed*. */
  changes: number;
}

const sums = (lines: { item: string | null; base: bigint }[]) => {
  const found = new Map<string, bigint>();
  for (const { item, base } of lines) if (item !== null) found.set(item, (found.get(item) ?? 0n) + base);
  return found;
};
const noItemHasMore = (now: { item: string | null; base: bigint }[], was: { item: string | null; base: bigint }[]) => {
  const before = sums(was);
  return [...sums(now)].every(([item, base]) => base <= (before.get(item) ?? 0n));
};
const coversOrder = (was: OrderVersion, now: OrderVersion) => {
  if (was.partner !== now.partner || was.currency !== now.currency) return false;
  if (now.kind === 'purchase order' && now.total > was.total) return false;
  return now.lines.every((line) => {
    const old = was.lines.find((one) => one.line === line.line);
    if (!old || old.item !== line.item || line.base > old.base || (old.price === null) !== (line.price === null)) return false;
    if (old.price === null || line.price === null) return true;
    const [price, before] = [line.price * old.perUnit, old.price * line.perUnit];
    return now.kind === 'purchase order' ? price <= before : price >= before;
  });
};

/** Rule 346: whether a version covers the document as it is now. `baseUnit`: of an item. */
export function covers(was: Version, now: Version, baseUnit: (item: string) => string): boolean {
  if ('total' in was && 'total' in now) return was.kind === now.kind && coversOrder(was, now);
  if (was.kind === 'purchase request' && now.kind === 'purchase request') {
    const oldOf = (line: number) => was.lines.find((one) => one.line === line);
    const isSame = (line: RequestVersion['lines'][number], unit: string | null) => {
      const old = oldOf(line.line);
      return old !== undefined && old.item === null && (old.description ?? '') === (line.description ?? '') && (old.unit ?? unit) === line.unit && line.quantity <= old.quantity;
    };
    const gotOne = now.lines.filter((line) => line.item !== null && oldOf(line.line)?.item === null);
    return now.lines.every((line) => line.item !== null || isSame(line, null))
      && gotOne.every((line) => line.isSet && isSame(line, baseUnit(line.item!)))
      && noItemHasMore(now.lines.filter((line) => !gotOne.includes(line)), was.lines);
  }
  if ('reason' in was && 'reason' in now) {
    return was.kind === now.kind && was.partner === now.partner && was.reason === now.reason && was.from === now.from && was.to === now.to && noItemHasMore(now.lines, was.lines);
  }
  return false;
}

export function createDocumentApprovals(
  stock: Stock['inside'], trade: Trade['inside'], data: MoneyData['inside'], totalOf: (order: StoredOrder) => bigint, installed: boolean,
) {
  const { allow, known, limitDecimals, itemOf, now, dayOf } = stock;
  const { act, set, put } = stock.undo;
  const rules = new Map<string, Omit<Required<ApprovalRule>, 'above'> & { above: bigint }>();
  const colleagues = new Map<string, Colleague>();
  const states = new Map<string, State>();
  let isInstalled = installed;
  /** Confirm was pressed in a list. */
  let ticked = false;

  const colleague = (who: string): Colleague => colleagues.get(who) ?? { who };
  const isActive = (who: string) => colleague(who).active !== false;
  const isApprover = (who: string) => isActive(who) && colleague(who).approver === true;
  const administers = (who: string) => isActive(who) && colleague(who).administrator === true;
  const stateOf = (id: string) => known(states.get(id), `the approval of ${id}`);
  const openOf = ({ answer, requests }: State) => (answer === 'pending' ? requests.at(-1)! : undefined);
  const isWriter = ({ creator, changedBy }: State, who: string) => creator === who || changedBy.includes(who);

  // ---- The document as it is now ----

  const priceOf = ({ price, discount }: Pick<StoredLine, 'price' | 'discount'>) => (price === null ? null : price * (HUNDRED - discount));
  const versionOfOrder = (order: StoredOrder, base: (line: StoredLine) => bigint): OrderVersion => ({
    kind: order.kind === 'sales' ? 'sales order' : 'purchase order', partner: order.partner, currency: order.currency, total: totalOf(order),
    lines: order.lines.map((line) => ({
      line: line.line, item: line.item, base: base(line), price: priceOf(line), perUnit: line.perUnit ?? itemOf(line.item).units.get(line.unit) ?? ONE,
    })),
  });
  /** Rule 347, for an order confirmed before this part was installed: by the values that its lines keep of their last Confirm. */
  const lastConfirmed = (order: StoredOrder): Version =>
    versionOfOrder({ ...order, lines: order.lines.filter(({ agreed }) => agreed !== null).map(trade.asConfirmed) }, (line) => line.ordered);

  // ---- Rules 341, 342 and 345 ----

  const rowsOf = (kind: ApprovalKind) => [...rules.values()].filter((one) => one.active && one.kind === kind).sort((a, b) => (a.above < b.above ? 1 : -1));
  /** Rule 342: the row that counts. */
  const rowFor = (version: Version) => {
    const rows = rowsOf(version.kind);
    if (!('total' in version)) return rows[0];
    const exchange = data.exchangeOn(version.currency, dayOf(now()));
    if (!exchange || (version.kind === 'purchase order' && version.lines.some(({ base, price }) => base > 0n && price === null))) return rows[0];
    const amount = data.toCompany(version.total, exchange);
    return rows.find(({ above }) => above === 0n || above < amount);
  };
  type Row = NonNullable<ReturnType<typeof rowFor>>;
  const mayDecide = (row: Row, state: State, who: string) => row.approvers.includes(who) && isApprover(who) && (row.ownToo || !isWriter(state, who));
  /** Rule 345: why the approval that a document has does not count, or `null`. The row that it was given by said whether a writer may, and not the one that counts by now. */
  const whyNot = ({ by, ownToo, askedBy, handedOnBy }: Approved, state: State): NotCounted['why'] | null => {
    if (handedOnBy.some((one) => one === askedBy || isWriter(state, one))) return 'handed on';
    if (!isActive(by)) return 'inactive';
    if (isWriter(state, by) && !ownToo) return 'wrote it';
    return isApprover(by) || (administers(by) && !isWriter(state, by)) ? null : 'no approver';
  };

  const waitsFor = (id: string) => {
    const state = states.get(id);
    return state && openOf(state)?.askedOf;
  };
  const checkFree = (id: string) => {
    const askedOf = waitsFor(id);
    if (askedOf) refuse(344, `${id} waits for ${askedOf.join(', ')}`, { askedOf });
  };

  /** The document goes on: nobody has changed it since. */
  const goesOn = (state: State, version: Version, approved: Approved | null) => {
    if (isInstalled) set(state, { wentOn: version, changedBy: [], changes: state.changes + 1, ...(approved ? { approved } : {}) });
  };
  /** Rule 345: a press approves what the page showed. */
  const checkShown = (id: string, version: Version, { changes }: State) => {
    const { shown } = stock.approval.actor;
    if (ticked || shown === null) refuse(345, `${id} is opened to be approved`, { toRead: 'not opened' });
    if (shown && (shown.change !== changes || ('total' in version && shown.total !== version.total))) refuse(345, `${id} has just changed: read it again`, { toRead: 'just changed' });
  };
  /** Rule 343, the last check of an asking button. `before` is what went on last, where that still counts. */
  const press = (id: string, version: Version, before: Version | null, who: string) => {
    const state = stateOf(id);
    const row = isInstalled ? rowFor(version) : undefined;
    if (!row) return goesOn(state, version, null);
    const isCovered = (by: Version | null | undefined) => by != null && covers(by, version, (item) => itemOf(item).unit);
    const { approved } = state;
    const fits = approved !== null && isCovered(approved.version);
    const why = fits ? whyNot(approved, state) : null;
    if ((fits && why === null) || isCovered(before)) return goesOn(state, version, null);
    const canPress = mayDecide(row, state, who);
    const isAgent = stock.approval.actor.agent;
    if (canPress && !isAgent) {
      checkShown(id, version, state);
      return goesOn(state, version, { version, by: who, at: now(), byPressing: true, ownToo: row.ownToo, askedBy: null, handedOnBy: [] });
    }
    const saysOf = why === null ? {} : { notCounted: { who: approved!.by, why } };
    const askedOf = row.approvers.filter((one) => one !== who && mayDecide(row, state, one));
    if (askedOf.length === 0) refuse(345, canPress ? `${who} has to press it, and not an agent` : `The row of ${row.kind}s above ${formatDecimal(row.above)} needs another approver`, saysOf);
    throw new Waits(() => {
      const request: ApprovalRequest = { askedBy: who, askedOf, at: now(), outcome: 'pending', by: null, words: null, version, row: { id: row.id, approvers: row.approvers }, handedOnBy: [] };
      set(state, { changes: state.changes + 1, answer: 'pending', requests: [...state.requests, request] });
      return { asked: [...askedOf], ...saysOf };
    });
  };

  Object.assign(stock.approval, {
    checkFree,
    saved: (id, isNew, isChanged, who = stock.approval.actor.who) => {
      if (isNew) put(states, id, { answer: null, creator: who, changedBy: [], approved: null, wentOn: null, requests: [], changes: 0 });
      else {
        const state = stateOf(id);
        set(state, { changes: state.changes + 1, ...(isInstalled && isChanged && !state.changedBy.includes(who) ? { changedBy: [...state.changedBy, who] } : {}) });
      }
    },
    deleted: (id) => void states.delete(id),
    lastConfirmed: (order) => (order.firstConfirmedAt === null || !isInstalled ? null : lastConfirmed(order)),
    confirming: (id, before) => {
      const order = trade.orderOf(id);
      press(id, versionOfOrder(order, (line) => line.ordered), stateOf(id).wentOn ?? before, stock.approval.actor.who);
    },
    submitting: (id, lines, who) => press(id, { kind: 'purchase request', lines }, stateOf(id).wentOn, who),
    itemSet: (id, line, patch) => {
      const state = stateOf(id);
      const { wentOn } = state;
      const { who } = stock.approval.actor;
      if (!isInstalled) return;
      set(state, { changes: state.changes + 1, changedBy: [...new Set([...state.changedBy, who])] });
      if (wentOn?.kind === 'purchase request') set(state, { wentOn: { ...wentOn, lines: wentOn.lines.map((one) => (one.line === line ? { ...one, ...patch, isSet: true } : one)) } });
    },
    posting: ({ id, type, partner = null, reason = null, from = null, to = null }, lines) => {
      if (type !== 'receipt') press(id, { kind: type, partner, reason, from, to, lines }, null, stock.approval.actor.who);
    },
  } satisfies Partial<typeof stock.approval>);

  // ---- The rows, and what is done in the inbox ----

  const saveRule = ({ id, kind, above, approvers, ownToo = false, active = true }: ApprovalRule, by: PermissionSet[]) => {
    allow(by, 'write a row of approvals');
    const amount = limitDecimals(above, 341, 'The amount');
    if (amount < 0n) refuse(341, `The amount is below zero: ${above}`);
    if (amount !== 0n && kind !== 'purchase order' && kind !== 'sales order') refuse(341, `A row for ${kind} is above 0`);
    if (active) {
      if ([...rules.values()].some((one) => one.id !== id && one.active && one.kind === kind && one.above === amount)) refuse(341, `There is an active row for ${kind} above ${above}`);
      const other = approvers.find((who) => colleague(who).approver !== true);
      if (other !== undefined) refuse(341, `${other} does not hold *Approver*`);
      if (!approvers.some(isApprover)) refuse(341, 'An active row names somebody who is active');
    }
    put(rules, id, { id, kind, above: amount, approvers: [...new Set(approvers)], ownToo, active });
  };
  const waiting = (id: string) => {
    const state = stateOf(id);
    return { state, request: openOf(state) ?? refuse(344, `Nobody is asked about ${id}`) };
  };
  const end = (state: State, request: ApprovalRequest, outcome: ApprovalAnswer, by: string, words: string | null) => {
    set(request, { outcome, by, words });
    set(state, { answer: outcome, changes: state.changes + 1 });
  };
  const decide = (id: string, who: string, outcome: 'approved' | 'rejected', words: string | null): Done | void => {
    const { state, request } = waiting(id);
    if (who === request.askedBy) refuse(345, `${who} asked and does not decide`);
    if (!request.askedOf.includes(who) && !administers(who)) refuse(345, `${who} is not asked`);
    if (outcome === 'rejected' && !words?.trim()) refuse(345, 'A rejection says why');
    end(state, request, outcome, who, words);
    if (outcome === 'approved') set(state, { approved: { version: request.version, by: who, at: now(), byPressing: false, askedBy: request.askedBy, handedOnBy: request.handedOnBy, ownToo: request.row.approvers.includes(who) && rules.get(request.row.id)!.ownToo } });
  };

  return {
    /** Who works from here on in `work`. Everything outside it is done by *somebody*. An `agent` presses for them. `shown`: a `page` from before, or `null` for a press in a list. */
    as: <R>(who: string, work: () => R, { agent = false, shown }: { agent?: boolean; shown?: Shown | null } = {}): R => {
      const { shown: was, ...rest } = stock.approval.actor;
      const before = { ...rest, shown: was };
      Object.assign(stock.approval.actor, { who, agent, shown });
      try {
        return work();
      } finally {
        Object.assign(stock.approval.actor, before);
      }
    },
    /** The part comes to a company that has worked with the earlier stages. */
    install: () => void (isInstalled = true),
    saveColleague: (one: Colleague) => void colleagues.set(one.who, { ...one }),
    saveRule: (rule: ApprovalRule, by = ADMINISTRATOR) => act(() => saveRule(rule, by)),
    rules: () => [...rules.values()].map((one) => ({ ...one, approvers: [...one.approvers], above: formatDecimal(one.above) })),
    approve: (id: string, who: string, words: string | null = null) => act(() => decide(id, who, 'approved', words)),
    reject: (id: string, who: string, words: string) => act(() => decide(id, who, 'rejected', words)),
    stopAsking: (id: string, who: string) => act(() => {
      const { state, request } = waiting(id);
      if (who !== request.askedBy && !administers(who)) refuse(344, `${request.askedBy} asked, and takes it back`);
      end(state, request, 'withdrawn', who, null);
    }),
    /** Somebody who is asked hands the request on, or a substitute stands in for them. An administrator, `by`, hands on what others were asked. */
    handOn: (id: string, from: string, to: string, by = from) => act(() => {
      const { request } = waiting(id);
      if (!request.askedOf.includes(from)) refuse(345, `${from} is not asked`);
      if (by !== from && !administers(by)) refuse(345, `${by} is not asked`);
      set(request, { handedOnBy: by === from ? request.handedOnBy : [...request.handedOnBy, by], askedOf: [...new Set(request.askedOf.map((one) => (one === from ? to : one)))] });
    }),
    /** What the page of a document carries now, for `shown`. The total of an order is that of the page, which Confirm may set anew. */
    page: (id: string): Shown => ({ change: stateOf(id).changes, total: trade.orders.has(id) ? totalOf(trade.orderOf(id)) : null }),
    /** Several ticked orders: each by itself (rule 349), and the list shows no page of them. `confirm` says who presses. */
    confirmTicked: (ids: string[], confirm: (id: string) => ReturnType<typeof act>) => ids.map((id) => {
      ticked = true;
      try {
        return { id, ...confirm(id) };
      } finally {
        ticked = false;
      }
    }),
    /** What the page of a document says. */
    of: (id: string) => {
      const state = stateOf(id);
      const open = openOf(state);
      return {
        approval: state.answer, askedOf: open ? [...open.askedOf] : [], askedBy: open?.askedBy ?? null, writers: [...new Set([state.creator, ...state.changedBy])],
        approvedBy: state.approved?.by ?? null, byPressing: state.approved?.byPressing ?? false,
        /** Rule 345: of what was approved, its total with tax, and for a purchase order the first ten lines without a price. */
        approvedWhat: state.approved && 'total' in state.approved.version ? { total: formatDecimal(state.approved.version.total), currency: state.approved.version.currency, withoutPrice: state.approved.version.kind === 'purchase order' ? state.approved.version.lines.filter(({ price }) => price === null).slice(0, 10).map(({ line }) => line) : [] } : null,
        requests: state.requests.map(({ version: _, row: _row, handedOnBy: _by, ...request }) => ({ ...request, askedOf: [...request.askedOf] })),
      };
    },
    documents: () => [...states.keys()],
    /** The kept versions, for the checks after each step. */
    kept: (id: string) => {
      const { approved, wentOn, requests } = stateOf(id);
      return { approved: approved && { version: approved.version, by: approved.by, byPressing: approved.byPressing }, wentOn, requests: requests.map(({ version, outcome, by }) => ({ version, outcome, by })) };
    },
  };
}
