/**
 * Approval of documents: rules 341 to 351 of docs/stages/07/design.md, part 7C, written from the design alone. Which orders, purchase requests
 * and stock movements wait for somebody, whom they ask, and when an approval holds. The buttons themselves are in `trade.ts`, `requests.ts`
 * and `stock.ts`: each calls `press` as its last check. ⛔ A card that writes posting code does not edit it.
 *
 * Payments and bills without goods have an approval of their own, rule 95: `approvals.ts`.
 */
import { formatDecimal, PLACES } from './decimal';
import type { MoneyData } from './money-data';
import { ADMINISTRATOR, may, type Act, type PermissionSet } from './roles';
import { Refusal, refuse, Waits, type Decimal, type Done, type NotCounted, type Page, type Stock } from './stock';
import type { StoredLine, StoredOrder, Trade } from './trade';

/** Rule 341. *Issue* and *transfer* are stock movements of these types. */
export type ApprovalKind = 'purchase order' | 'sales order' | 'purchase request' | 'issue' | 'transfer';
export interface ApprovalRule {
  id: string;
  kind: ApprovalKind;
  /** In the company currency. */
  above: Decimal;
  approvers: string[];
  active?: boolean;
}
/** What this part adds to Settings. */
export interface ApprovalSettings {
  /** *Their own documents too*, for all kinds (rule 345). Off at first. */
  ownToo: boolean;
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
  /** Whether *their own documents too* was on, and whoever approved it was in the row that counted and held *Approver*, when the button approved it or asked for it. */
  ownToo: boolean;
  /** The document has gone on since it was given. */
  hasGoneOn?: boolean;
  /** It did not count at a press after that. It never counts again, and stays as the history of the document. */
  isSpent?: boolean;
  /** Of the request that was approved. */
  request?: Pick<ApprovalRequest, 'askedBy' | 'handedOnBy'>;
}
interface ApprovalRequest {
  askedBy: string; askedOf: string[];
  /** Administrators who moved the place of somebody else. */
  handedOnBy: string[];
  at: number; outcome: ApprovalAnswer | 'deleted'; by: string | null; words: string | null; version: Version;
  /** Those of the row that counted who were active and held *Approver* when it was asked, and whether *their own documents too* was on then. */
  approvers: string[]; ownToo: boolean;
}
interface State {
  /** How often the document has been written, for *last changed*. */
  changes: number;
  /** Of an order: the total with tax that its page shows, as of its last save or press. */
  total: bigint | null;
  answer: ApprovalAnswer | null;
  creator: string;
  changedBy: string[];
  approved: Approved | null;
  /** Rule 345: the approval it had did not count at a press that went through, and is gone with the name: the press asked, or the document had never gone on by it. */
  isGone: boolean;
  wentOn: Version | null;
  requests: ApprovalRequest[];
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
  const settings: ApprovalSettings = { ownToo: false };
  let isInstalled = installed;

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
  const mayDecide = (row: Row, state: State, who: string) => row.approvers.includes(who) && isApprover(who) && (settings.ownToo || !isWriter(state, who));
  /** Rule 345: why the approval that a document has does not count, or `null`. Whether a writer may is kept with it, and not read from the settings and the rows of now. */
  const whyNot = ({ by, ownToo, request }: Approved, state: State): NotCounted['why'] | null => {
    if (!isActive(by)) return 'inactive';
    if (isWriter(state, by) && !ownToo) return 'wrote it';
    if (!isApprover(by) && !(administers(by) && !isWriter(state, by))) return 'no approver';
    return request?.handedOnBy.some((who) => who === request.askedBy || isWriter(state, who)) ? 'handed on' : null;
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
    if (isInstalled) set(state, { wentOn: version, changedBy: [], changes: state.changes + 1, total: 'total' in version ? version.total : null, ...(approved ? { approved, isGone: false } : {}) });
    if (state.approved) set(state, { approved: { ...state.approved, hasGoneOn: true } });
  };
  /** What the page of a document shows now. */
  const pageOf = (id: string): Page => {
    const { changes, total } = stateOf(id);
    return { changes, total };
  };
  /** Rule 345: a press approves what the page showed, and nothing where it does not say what that was. */
  const checkRead = (id: string, state: State, version: Version) => {
    const { page = pageOf(id) } = stock.approval.actor;
    if (page === null) return refuse(345, `${id} is to be opened and approved there`, { toRead: 'not opened' });
    const total = 'total' in version ? version.total : null;
    if (page.changes === state.changes && page.total === total) return;
    throw new Waits(() => {
      if (state.total !== total) {
        // The draft keeps what Confirm has worked out, and nobody has written it for that.
        const order = trade.orderOf(id);
        if (order.isBeforeTax) for (const line of order.lines) set(line, { taxRate: line.taxRate ?? trade.findTaxRate(order.kind, order.partner, line.item) });
        set(state, { total, changes: state.changes + 1 });
      }
      return new Refusal(345, `${id} was just changed: read it again`, { toRead: 'just changed' });
    });
  };
  const approvedNow = (version: Version, who: string): Done => {
    if (!('total' in version)) return { byPressing: { who, lines: version.lines.length } };
    const withoutPrice = version.kind === 'purchase order' ? version.lines.filter(({ price }) => price === null).map(({ line }) => line).slice(0, 10) : [];
    return { byPressing: { who, total: formatDecimal(version.total), currency: version.currency, ...(withoutPrice.length > 0 ? { withoutPrice } : {}) } };
  };
  /** Rule 343, the last check of an asking button. `before` is what went on last, where that still counts. */
  const press = (id: string, version: Version, before: Version | null, who: string): Done => {
    const state = stateOf(id);
    const row = isInstalled ? rowFor(version) : undefined;
    const { approved } = state;
    const doesNotCount = approved && (approved.isSpent || whyNot(approved, state));
    /** Once the press goes through, such an approval never counts again. Name and answer stay only where the document has gone on since, and nobody is asked now. */
    const dropIt = (asks: boolean) => {
      if (doesNotCount && approved.hasGoneOn && !asks) set(state, { approved: { ...approved, isSpent: true } });
      else if (doesNotCount) set(state, { approved: null, isGone: true, ...(state.answer === 'approved' ? { answer: null } : {}) });
    };
    const goOn = (approved: Approved | null): Done => {
      dropIt(false);
      goesOn(state, version, approved);
      return approved ? approvedNow(version, who) : {};
    };
    if (!row) return goOn(null);
    const isCovered = (by: Version | null | undefined) => by != null && covers(by, version, (item) => itemOf(item).unit);
    const fits = approved !== null && !approved.isSpent && isCovered(approved.version);
    const why = fits ? whyNot(approved, state) : null;
    if ((fits && why === null) || isCovered(before)) return goOn(null);
    const canPress = mayDecide(row, state, who);
    const isAgent = stock.approval.actor.agent;
    if (canPress && !isAgent) {
      checkRead(id, state, version);
      return goOn({ version, by: who, at: now(), byPressing: true, ownToo: settings.ownToo });
    }
    const saysOf = why === null ? {} : { notCounted: { who: approved!.by, why } };
    const askedOf = row.approvers.filter((one) => one !== who && mayDecide(row, state, one));
    if (askedOf.length === 0) refuse(345, canPress ? `${who} has to press it, and not an agent` : `The row of ${row.kind}s above ${formatDecimal(row.above)} needs another approver`, saysOf);
    throw new Waits(() => {
      const request: ApprovalRequest = { askedBy: who, askedOf, handedOnBy: [], at: now(), outcome: 'pending', by: null, words: null, version, approvers: row.approvers.filter(isApprover), ownToo: settings.ownToo };
      dropIt(true);
      set(state, { answer: 'pending', changes: state.changes + 1, requests: [...state.requests, request] });
      return { asked: [...askedOf], ...saysOf };
    });
  };

  Object.assign(stock.approval, {
    checkFree,
    saved: (id, isNew, isChanged, who = stock.approval.actor.who) => {
      if (isNew) put(states, id, { answer: null, creator: who, changedBy: [], approved: null, isGone: false, wentOn: null, requests: [], changes: 0, total: null });
      const state = stateOf(id);
      if (!isNew && isInstalled && isChanged && !state.changedBy.includes(who)) set(state, { changedBy: [...state.changedBy, who] });
      // A save that changes nothing works the total out too.
      const total = trade.orders.has(id) ? totalOf(trade.orderOf(id)) : null;
      if (isChanged || total !== state.total) set(state, { total, changes: state.changes + 1 });
    },
    deleted: (id) => void states.delete(id),
    lastConfirmed: (order) => (order.firstConfirmedAt === null || !isInstalled ? null : lastConfirmed(order)),
    confirming: (id, before) => {
      const order = trade.orderOf(id);
      return press(id, versionOfOrder(order, (line) => line.ordered), stateOf(id).wentOn ?? before, stock.approval.actor.who);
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
    posting: ({ id, type, partner = null, reason = null, from = null, to = null }, lines) =>
      (type === 'receipt' ? {} : press(id, { kind: type, partner, reason, from, to, lines }, null, stock.approval.actor.who)),
  } satisfies Partial<typeof stock.approval>);

  // ---- The rows, and what is done in the inbox ----

  const saveRule = ({ id, kind, above, approvers, active = true }: ApprovalRule, by: PermissionSet[]) => {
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
    put(rules, id, { id, kind, above: amount, approvers: [...new Set(approvers)], active });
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
    if (outcome === 'approved') set(state, { isGone: false, approved: { version: request.version, by: who, at: now(), byPressing: false, ownToo: request.ownToo && request.approvers.includes(who), request } });
  };

  /** Rule 344: whoever may change a document of this kind, by the role tables of stages 1 and 2. A purchase request is changed only by whoever wrote it. */
  const TO_CHANGE = { 'sales order': 'write a sales order', 'purchase order': 'write a purchase order', 'purchase request': 'write a request', issue: 'write a movement', transfer: 'write a movement' } satisfies Record<ApprovalKind, Act>;
  const mayChange = ({ kind }: Version, { creator }: State, who: string, by: PermissionSet[]) => may(by, TO_CHANGE[kind]) && (kind !== 'purchase request' || creator === who);
  const stopAsking = (id: string, who: string, by: PermissionSet[]) => {
    const { state, request } = waiting(id);
    if (who !== request.askedBy) {
      if (stock.approval.actor.agent) refuse(344, `${request.askedBy} asked, and an agent does not take that back`);
      if (!administers(who) && !mayChange(request.version, state, who, by)) refuse(344, `${request.askedBy} asked, and ${who} may not change ${id}`);
    }
    end(state, request, 'withdrawn', who, null);
  };

  return {
    /**
     * Who works from here on in `work`. Everything outside it is done by *somebody*. An `agent` presses for them. `page`: what `page` gave when they
     * read the document; left out, they have just opened it, and with `null` they press in a list or over the API (rule 345).
     */
    as: <R>(who: string, work: () => R, { agent = false, page }: { agent?: boolean; page?: Page | null } = {}): R => {
      const before = { page: undefined, ...stock.approval.actor };
      Object.assign(stock.approval.actor, { who, agent, page });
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
    saveSettings: ({ ownToo }: ApprovalSettings, by = ADMINISTRATOR) => act(() => {
      allow(by, 'let approvers approve their own documents');
      set(settings, { ownToo });
    }),
    settings: (): ApprovalSettings => ({ ...settings }),
    rules: () => [...rules.values()].map((one) => ({ ...one, approvers: [...one.approvers], above: formatDecimal(one.above) })),
    approve: (id: string, who: string, words: string | null = null) => act(() => decide(id, who, 'approved', words)),
    reject: (id: string, who: string, words: string) => act(() => decide(id, who, 'rejected', words)),
    /** `by`: the sets of `who`, because whoever may change the document takes the request back too. */
    stopAsking: (id: string, who: string, by = ADMINISTRATOR) => act(() => stopAsking(id, who, by)),
    /** What the page of a document shows, for whoever presses later. */
    page: pageOf,
    /** Somebody who is asked hands the request on, or a substitute stands in for them. An administrator moves the place of `of`, also beside one of their own. Left out, it is their own place or, when they have none, that of the first who is asked. */
    handOn: (id: string, from: string, to: string, of?: string) => act(() => {
      const { request } = waiting(id);
      const whose = of ?? (request.askedOf.includes(from) ? from : request.askedOf[0]);
      const isOwn = whose === from;
      if (!isOwn && !administers(from)) refuse(345, `${from} hands on no place but their own`);
      if (!request.askedOf.includes(whose)) refuse(345, `${whose} is not asked`);
      // The platform does not stop one who wrote it or asked: then no answer counts.
      set(request, { askedOf: [...new Set(request.askedOf.map((one) => (one === whose ? to : one)))], ...(isOwn ? {} : { handedOnBy: [...request.handedOnBy, from] }) });
    }),
    /** Several ticked orders: each by itself (rule 349). */
    confirmTicked: (ids: string[], confirm: (id: string) => ReturnType<typeof act>) => ids.map((id) => ({ id, ...confirm(id) })),
    /** What the page of a document says. */
    of: (id: string) => {
      const state = stateOf(id);
      const open = openOf(state);
      return {
        approval: state.answer, askedOf: open ? [...open.askedOf] : [], askedBy: open?.askedBy ?? null, writers: [...new Set([state.creator, ...state.changedBy])],
        approvedBy: state.approved?.by ?? null, byPressing: state.approved?.byPressing ?? false,
        requests: state.requests.map(({ version: _, approvers: _approvers, ownToo: _ownToo, ...request }) => ({ ...request, askedOf: [...request.askedOf] })),
      };
    },
    documents: () => [...states.keys()],
    /** The kept versions, for the checks after each step. */
    kept: (id: string) => {
      const { approved, isGone, wentOn, requests } = stateOf(id);
      return { approved: approved && { version: approved.version, by: approved.by, byPressing: approved.byPressing, ownToo: approved.ownToo, isSpent: approved.isSpent ?? false }, isGone, wentOn, requests: requests.map(({ version, outcome, by, approvers, ownToo }) => ({ version, outcome, by, approvers, ownToo })) };
    },
  };
}
