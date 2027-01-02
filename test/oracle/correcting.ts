/**
 * *Correct*: rules 408 to 410 of docs/stages/07/design.md, part 7F, written from the design alone. It is the Reverse that each part has, and a
 * draft with what a person had entered. ⛔ A card that writes posting code does not edit it.
 */
import type { Approvals } from './approvals';
import type { Bills } from './bills';
import type { Converting } from './converting';
import type { Costs } from './cost';
import { formatDecimal, parseDecimal } from './decimal';
import type { Making } from './making';
import type { Owed } from './money';
import { ADMINISTRATOR, type Act, type PermissionSet } from './roles';
import { keyOf, Refusal, refuse, Tried, type Answer, type Corrected, type Day, type LeftWithout, type Row, type Stock } from './stock';
import type { Trade } from './trade';

interface Correction { document: string; draft: string; reversal: string; date: Day; isMoney: boolean }
/** What *Correct* needs to know of a kind of document. */
interface Kind {
  date: Day;
  status: string;
  isMoney: boolean;
  partner?: string | null;
  /** The items and warehouses of rule 408's word about counts. */
  places: { item: string; warehouse: string }[];
  /** The number of its draft lines and what the unit of each held when it was posted. A bill asks rule 51 instead. */
  held: { line: number; perUnit: bigint }[];
  rights: Act[];
  /** What only *Correct* refuses. */
  check: () => void;
  reverse: (as: string, date: Day, by: PermissionSet[]) => Answer;
  attempt: (date: Day, by: PermissionSet[]) => Answer;
  /** Writes the draft, and says which lines of a bill differ. */
  draft: (id: string, date: Day) => Pick<Corrected, 'lines' | 'otherUnits'> | void;
  delete: (id: string) => void;
  /** The lines of the draft as they stand. */
  lines: () => { line: number }[];
}
interface Parts {
  stock: Stock; trade: Trade; bills: Bills; owed: Owed; making: Making; converting: Converting; costs: Costs['inside']; approvals: Approvals['inside'];
  isExported: (document: string) => boolean;
}

export type Correcting = ReturnType<typeof createCorrecting>;

export function createCorrecting({ stock: { calls: stockCalls, inside: stock }, trade: { calls: tradeCalls, inside: trade }, bills, owed, making, converting, costs, approvals, isExported }: Parts) {
  const { allow, answer, dayOf, now, known, movements, itemOf, checking } = stock;
  const { documents, orderOf, lineOf } = trade;
  const { conversions } = converting.inside;
  const { issues } = making.inside;
  const corrections: Correction[] = [];
  /** By draft and line: the line as *Correct* wrote it, and what its unit held. */
  const held = new Map<string, Map<number, { wrote: string; perUnit: bigint }>>();
  const today = () => dayOf(now());
  const written = (line: { line: number }) => JSON.stringify(line, (_, value: unknown) => (typeof value === 'bigint' ? formatDecimal(value) : value));
  const refuseHolds = (id: string, lines: { line: number; hold?: string }[]) => {
    const line = lines.find(({ hold }) => hold !== undefined);
    if (line) refuse(408, `Line ${line.line} of ${id} names ${line.hold}: reverse it, and decide about the hold anew`);
  };
  /** Of a posting of goods: what is entered as a receipt of its own when some are gone. */
  const attemptOf = (reverse: Kind['reverse']): Kind['attempt'] => (date, by) => {
    const marks = structuredClone([...stock.countings]);
    checking.trying = 'only tried';
    try {
      return reverse('only tried', date, by);
    } catch (error) {
      if (!(error instanceof Tried)) throw error;
      return { ok: true };
    } finally {
      checking.trying = null;
      stock.countings.clear();
      for (const [key, counting] of marks) stock.countings.set(key, counting);
    }
  };
  const attemptMoney = (tried: (id: string, date: Day, by: PermissionSet[]) => Answer, id: string): Kind['attempt'] => (date, by) => {
    try {
      return tried(id, date, by);
    } catch (error) {
      if (!(error instanceof Tried)) throw error;
      return { ok: true };
    }
  };
  const goods = <K extends Pick<Kind, 'reverse'>>(kind: K) => ({ ...kind, isMoney: false, attempt: attemptOf(kind.reverse) });

  const ofMovement = (id: string): Kind => {
    const movement = movements.get(id)!;
    const { date, status, partner, from, to, lines, postedLines = [] } = movement;
    return goods({
      date, status, partner, places: lines.flatMap(({ item }) => [from, to].flatMap((warehouse) => (warehouse === undefined ? [] : [{ item, warehouse }]))),
      held: postedLines.map(({ line, baseUnitsPerUnit }) => ({ line, perUnit: parseDecimal(baseUnitsPerUnit)! })),
      rights: ['reverse a movement', 'write a movement'] as Act[],
      check: () => {
        refuseHolds(id, lines);
        const billed = movement.reason === 'purchase' ? lines.find(({ line }) => stock.billing.billed({ movement: id, line }) > 0n) : undefined;
        if (billed) refuse(408, `Line ${billed.line} of ${id} is billed: reverse the bill first, and enter it again for the new movement`);
      },
      reverse: (as: string, day: Day, by: PermissionSet[]) => stockCalls.reverse(id, as, { date: day, by }),
      draft: (as: string, day: Day) => {
        const { postedLines: _, reverses: _none, ...entered } = movement;
        movements.set(as, { ...structuredClone(entered), id: as, date: day, status: 'draft' });
        stock.approval.saved(as, true, false);
      },
      delete: (as: string) => {
        movements.delete(as);
        stock.approval.deleted(as);
      },
      lines: () => lines,
    });
  };

  /** Rule 408: what is reserved again for the lines of a delivery, as far as the reversal made it open and free. */
  const reserveAgain = (id: string) => {
    const { side, kind, lines } = documents.get(id)!;
    if (side !== 'sales' || kind !== 'delivery') return () => {};
    const refs = [...new Map(lines.map(({ order, orderLine }) => [keyOf(order, String(orderLine)), { order, line: orderLine }])).values()]
      .filter((ref) => itemOf(lineOf(ref).item).kind !== 'service' && lineOf(ref).warehouse !== null);
    const freeFor = ({ item, warehouse }: { item: string; warehouse: string | null }) => trade.free(item, warehouse!);
    const before = new Map(refs.map((ref) => [keyOf(ref.order, String(ref.line)), { open: trade.openOf(orderOf(ref.order), lineOf(ref)) }]));
    const free = new Map(refs.map((ref) => [keyOf(lineOf(ref).item, lineOf(ref).warehouse), freeFor(lineOf(ref))]));
    return () => {
      const made = new Map(refs.map((ref) => {
        const key = keyOf(lineOf(ref).item, lineOf(ref).warehouse);
        return [key, freeFor(lineOf(ref)) - free.get(key)!];
      }));
      for (const ref of refs) {
        const [order, line] = [orderOf(ref.order), lineOf(ref)];
        const key = keyOf(line.item, line.warehouse);
        const asked = lines.reduce((sum, one) => (one.order === ref.order && one.orderLine === ref.line ? sum + (stock.baseOf(one) ?? 0n) : sum), 0n);
        const open = trade.openOf(order, line);
        const most = [asked, open - before.get(keyOf(ref.order, String(ref.line)))!.open, open - line.reserved, made.get(key)!, freeFor(line)].reduce((a, b) => (a < b ? a : b));
        if (most <= 0n) continue;
        line.reserved += most;
        made.set(key, made.get(key)! - most);
      }
    };
  };
  const ofDocument = (id: string): Kind => {
    const document = documents.get(id)!;
    const { side, kind, date, status, partner, warehouse, lines, posted } = document;
    return goods({
      date, status, partner, places: warehouse === undefined ? [] : lines.map(({ item }) => ({ item, warehouse })),
      held: posted.flatMap(({ line, perUnit }) => (perUnit === undefined ? [] : [{ line, perUnit }])),
      rights: ['reverse a receipt or delivery', side === 'sales' ? 'write a delivery' : 'write a receipt'] as Act[],
      check: () => {
        refuseHolds(id, lines);
        const closed = kind === 'return' ? undefined : lines.find(({ order }) => orderOf(order).status === 'closed');
        if (closed) refuse(408, `${closed.order} is closed: reopen and confirm it first`);
      },
      reverse: (as: string, day: Day, by: PermissionSet[]) => tradeCalls.reverseDocument(id, as, { date: day, by }),
      draft: (as: string, day: Day) => {
        const { reverses: _, ...entered } = document;
        // Rule 214: its lines count as made by *Return*.
        documents.set(as, { ...entered, id: as, date: day, status: 'draft', posted: [], lines: structuredClone(lines) });
      },
      delete: (as: string) => void tradeCalls.deleteDocument(as),
      lines: () => lines,
    });
  };

  const ofIssue = (id: string): Kind => {
    const issue = issues.get(id)!;
    const { date, status, warehouse, lines, posted } = issue;
    return goods({
      date, status, places: lines.map(({ item }) => ({ item, warehouse })), held: posted.map(({ line, perUnit }) => ({ line, perUnit: perUnit! })),
      rights: ['reverse a material issue', 'write a material issue'] as Act[], check: () => refuseHolds(id, lines),
      reverse: (as: string, day: Day, by: PermissionSet[]) => making.calls.reverse(id, as, { date: day, by }),
      draft: (as: string, day: Day) => {
        const { reverses: _, at: _at, ...entered } = issue;
        // The material that each line was posted on, also where nobody had named it: what is used stays on that line of the order.
        const named = structuredClone(lines).map((line) => ({ ...line, material: posted.find((one) => one.line === line.line)!.material }));
        issues.set(as, { ...entered, id: as, date: day, status: 'draft', posted: [], lines: named });
      },
      delete: (as: string) => void making.calls.deleteIssue(as),
      lines: () => lines,
    });
  };
  const ofConversion = (id: string): Kind => {
    const conversion = conversions.get(id)!;
    const { date, status, warehouse, lines, posted = [] } = conversion;
    return goods({
      date, status, places: lines.map(({ item }) => ({ item, warehouse })), held: posted.map(({ line, perUnit }) => ({ line, perUnit })),
      rights: ['reverse a conversion', 'write a conversion'] as Act[], check: () => {},
      reverse: (as: string, day: Day, by: PermissionSet[]) => converting.calls.reverse(id, as, { date: day, by }),
      draft: (as: string, day: Day) => {
        const { reverses: _, posted: _posted, figures: _figures, ...entered } = conversion;
        conversions.set(as, { ...entered, id: as, date: day, status: 'draft', lines: structuredClone(lines) });
      },
      delete: (as: string) => void conversions.delete(as),
      lines: () => lines,
    });
  };

  const ofBill = (id: string): Kind => {
    const bill = bills.inside.billOf(id);
    const { side, kind, date, status, partner, due } = bill;
    return {
      date, status, partner, isMoney: true, places: [], held: [],
      rights: ['reverse a bill or payment', side === 'sales' ? 'write a sales bill' : 'write a purchase bill'], check: () => {},
      reverse: (as, day, by) => bills.calls.reverseBill(id, as, { date: day, by }), attempt: attemptMoney(bills.inside.tryReverse, id),
      draft: (as, day) => {
        const different: number[] = [];
        const otherUnits: Corrected['otherUnits'] = [];
        const lines = bill.lines.map((line) => {
          const { goods: named, unit } = line;
          // Rule 51: what the unit held then stays with the line until it is saved anew. In that of the line it names nobody asks.
          const first = bill.posted.find((one) => one.line === line.line);
          const heldThen = first?.perUnit ?? line.held;
          // The first document was posted with another number for the unit than the line it names has: so much more or less is billed now.
          const asNamed = bills.inside.holdsAsNamed(line, unit, true);
          const isOther = first !== undefined && asNamed !== undefined && stock.baseOf({ item: line.item!, quantity: line.quantity!, unit: unit! }, asNamed) !== first.base;
          if (isOther) {
            different.push(line.line);
            otherUnits.push({ line: line.line, held: formatDecimal(heldThen!), holds: formatDecimal(asNamed!) });
          }
          const perUnit = asNamed ?? heldThen;
          if (side !== 'sales' || kind !== 'bill' || named === null || !('order' in named)) return { ...line, held: line.held === null ? null : perUnit };
          const anew = { price: bills.inside.priceFrom(named, unit!, { ...bill, corrects: true }), discount: bills.inside.agreedOn(named).discount, taxRate: bills.inside.taxRateFrom(named, side, partner) };
          if (!isOther && (anew.price !== line.price || anew.discount !== line.discount || anew.taxRate !== line.taxRate)) different.push(line.line);
          return { ...line, held: perUnit, item: bills.inside.itemOn(named), ...anew };
        });
        // Rule 409: a due date stays with its date, and that of a supplier's bill also with a later one.
        const isDue = due !== null && (day === date || (side === 'purchase' && due >= day));
        const draft = {
          ...bill, id: as, date: day, lines, due: due === null || isDue ? due : side === 'purchase' || kind === 'opening' ? day : bills.inside.dueBy(day, bill.terms),
          status: 'draft' as const, reverses: null, corrects: true, accepted: null, approval: null, posted: [], taxes: [], net: 0n, total: 0n, company: 0n, exchange: null, turn: 0,
        };
        bills.inside.put({ ...draft, approvalState: approvals.stateOf(null, bills.inside.askedOf(draft)) });
        return { lines: different, otherUnits };
      },
      delete: (as) => void bills.calls.deleteBill(as),
      lines: () => bill.lines,
    };
  };
  const ofPayment = (id: string): Kind => {
    const payment = owed.inside.paymentOf(id);
    const { date, status, partner } = payment;
    return {
      date, status, partner, isMoney: true, places: [], held: [], rights: ['reverse a bill or payment', 'write a payment'], check: () => {},
      reverse: (as, day, by) => owed.calls.reversePayment(id, as, { date: day, by }), attempt: attemptMoney(owed.inside.tryReverse, id),
      draft: (as, day) => {
        const draft = { ...payment, id: as, date: day, lines: structuredClone(payment.lines), status: 'draft' as const, reverses: null, approval: null };
        const { books } = owed.inside;
        books.payments = new Map(books.payments).set(as, { ...draft, approvalState: approvals.stateOf(null, owed.inside.askedOf(draft)) });
      },
      delete: (as) => void owed.calls.deletePayment(as),
      lines: () => payment.lines,
    };
  };
  const find = (id: string): Kind | undefined => {
    if (movements.has(id)) return ofMovement(id);
    if (documents.has(id)) return ofDocument(id);
    if (bills.inside.books.bills.has(id)) return ofBill(id);
    if (owed.inside.books.payments.has(id)) return ofPayment(id);
    if (issues.has(id)) return ofIssue(id);
    return conversions.has(id) ? ofConversion(id) : undefined;
  };
  const kindOf = (id: string): Kind => {
    if (stock.counts.has(id)) refuse(410, `${id} is a count: count again`);
    if (making.inside.reports.has(id)) refuse(410, `${id} is a report: reverse it and enter it again`);
    if (trade.orders.has(id) || making.inside.orders.has(id)) refuse(410, `${id} is an order: reopen it`);
    return known(find(id), `the document ${id}`);
  };

  /** Whether that day or a later one would be short of stock with the document taken back on its own day (rule 14), whatever else refuses it. */
  const isShort = (id: string) => {
    const back = new Map<string, Row[]>();
    // The product that a receipt for outside work brings is on the rows of its reports (rule 276).
    const isIts = (document: string) => document === id || (document.startsWith(`${id}/`) && making.inside.reports.get(document)?.received !== undefined);
    for (const row of stock.ledger) {
      if (!isIts(row.document)) continue;
      const key = keyOf(row.item, row.warehouse, row.batch);
      back.set(key, [...(back.get(key) ?? []), { ...row, quantity: -row.quantity }]);
    }
    return [...back.values()].some((same) => stock.firstDayBelowZero(same) !== undefined);
  };
  /** Rule 409: the day that the window proposes for the reversal. */
  const proposed = (id: string, kind: Kind, by: PermissionSet[]): Day => {
    const isClosed = kind.isMoney ? kind.date <= stock.accountsClosedThrough() : stock.isClosed(kind.date);
    if (isClosed || (kind.isMoney && isExported(id))) return today();
    if (kind.attempt(kind.date, by).ok) return kind.date;
    return isShort(id) || kind.attempt(today(), by).ok ? today() : kind.date;
  };

  const isReceipt = (id: string) => documents.get(id)?.kind === 'receipt' || movements.get(id)?.type === 'receipt';
  /**
   * Rule 408: what has left of a receipt would have no cost where its draft cannot get the day of the receipt, because that day is closed for stock
   * or for accounts. What Reverse refuses itself is for Reverse to say.
   */
  const checkLeft = (id: string, { date: itsDay, attempt }: Kind, date: Day, by: PermissionSet[], left: LeftWithout[]) => {
    if (left.length === 0 || date === itsDay || !(stock.isClosed(itsDay) || itsDay <= stock.accountsClosedThrough()) || !attempt(date, by).ok) return;
    refuse(408, `${left.map(({ item }) => item).join(', ')} of ${id} left, nothing else of it was there on ${itsDay}, and that day is closed. `
      + 'Put a wrong cost right by the price of the order, confirmed anew, by Set cost, or with the supplier\'s bill, and a wrong quantity by a receipt or an issue of its own', { leftWithout: left });
  };

  /** Rule 408: what was matched with the document, is open now, and is not matched again when the draft is posted. */
  const whatIsOpen = (id: string, matches: number[]) => {
    const { books, itemOf: itemOn, open } = owed.inside;
    const bill = books.payments.has(id) ? undefined : bills.inside.billOf(id);
    const isOwn = (item: string) => itemOn(item).document === id;
    const orders = new Set(bill?.lines.flatMap(({ goods: named }) => (named && 'order' in named ? [named.order] : [])));
    const credited = new Set(bill?.lines.flatMap(({ credits }) => (credits ? [credits.bill] : [])));
    const isMadeAgain = (item: string) => {
      const { kind, order } = itemOn(item);
      return (bill?.kind === 'bill' && bill.useDeposits && kind === 'deposit' && orders.has(order!)) || (bill?.kind === 'credit' && credited.has(item));
    };
    const others = matches.map((number) => books.matches[number - 1]).filter(({ undone, by }) => undone !== null && by !== id)
      .flatMap(({ items }) => items.filter((item) => !isOwn(item) && !isMadeAgain(item)));
    return [...new Set(others)].filter((item) => open(item) !== 0n && !itemOn(item).reversed).map((item) => ({ item, open: formatDecimal(open(item)) }));
  };

  const correct = (id: string, as: string, given: Day | undefined, by: PermissionSet[]): Answer => {
    const kind = kindOf(id);
    if (find(as)) throw new Error(`${as} is taken`);
    for (const right of kind.rights) allow(by, right);
    if (kind.status === 'posted') kind.check();
    const date = given ?? proposed(id, kind, by);
    const leftWithout = kind.status === 'posted' && isReceipt(id) ? costs.leftWithout(id) : [];
    checkLeft(id, kind, date, by, leftWithout);
    const reserve = documents.has(id) ? reserveAgain(id) : issues.has(id) ? making.inside.reserveAgain(id) : () => {};
    const matches = kind.isMoney ? owed.inside.books.matches.filter(({ undone, items }) => undone === null && items.some((item) => owed.inside.itemOf(item).document === id)).map(({ number }) => number) : [];
    const costEntries = kind.isMoney ? [] : costs.entriesOn(id);
    const reversal = `${id}, reversed for ${as}`;
    const done = kind.reverse(reversal, date, by);
    if (!done.ok) {
      const isGone = (done.rule === 6 || done.rule === 14) && isReceipt(id);
      return isGone ? { ...done, says: `${done.says}. Enter the difference as a receipt or an issue of its own` } : done;
    }
    const differing = kind.draft(as, date) ?? { lines: [], otherUnits: [] };
    reserve(as);
    if (kind.held.length > 0) {
      const wrote = new Map(find(as)!.lines().map((line) => [line.line, written(line)]));
      held.set(as, new Map(kind.held.map(({ line, perUnit }) => [line, { wrote: wrote.get(line)!, perUnit }])));
    }
    corrections.push({ document: id, draft: as, reversal, date, isMoney: kind.isMoney });
    const corrected: Corrected = {
      draft: as, date, ...differing, costEntries, open: kind.isMoney ? whatIsOpen(id, matches) : [], leftWithout, giveDate: leftWithout.length > 0 && date !== kind.date ? kind.date : null,
    };
    return { ...done, corrected };
  };

  checking.checkHeld = (draft, lines) => {
    for (const line of lines) {
      const old = held.get(draft)?.get(line.line);
      const { unit: base, units } = itemOf(line.item);
      if (!old || old.wrote !== written(line) || line.unit === undefined || line.unit === base) continue;
      const holds = units.get(line.unit);
      if (holds !== undefined && holds !== old.perUnit) {
        refuse(408, `Line ${line.line} is in ${line.unit}, which held ${formatDecimal(old.perUnit)} ${base} when the first document was posted and holds ${formatDecimal(holds)} now: save it anew`);
      }
    }
  };

  /** Those whose draft was not deleted (rule 410). */
  const standing = () => corrections.filter(({ draft }) => find(draft) !== undefined);
  const waiting = (one: Correction) => find(one.draft)!.status === 'draft';
  return {
    calls: {
      /**
       * Reverses a posted document and makes the draft `as`. The reversal is called `<id>, reversed for <as>`. Without a date it has the one that
       * the window proposes.
       */
      correct: (id: string, as: string, { date, by = ADMINISTRATOR }: { date?: Day; by?: PermissionSet[] } = {}): Answer => {
        try {
          return correct(id, as, date, by);
        } catch (error) {
          if (!(error instanceof Refusal)) throw error;
          return answer(() => { throw error; });
        }
      },
      /** What the window shows: the date that it proposes, and which items were counted in a warehouse of the document on its date or later. */
      window: (id: string, by = ADMINISTRATOR) => {
        const kind = kindOf(id);
        const counted = kind.places.filter(({ item, warehouse }) => [...stock.countings.values()].some((one) => one.item === item && one.warehouse === warehouse && dayOf(one.countedAt) >= kind.date));
        return { date: proposed(id, kind, by), counted: [...new Map(counted.map((one) => [keyOf(one.item, one.warehouse), one])).values()] };
      },
      /** Whoever corrects saves a line anew although nothing on it is another (rule 408). */
      saveAnew: (draft: string, line: number) => void held.get(draft)?.delete(line),
      deleteDraft: (draft: string) => answer(() => {
        const kind = known(find(draft), `the document ${draft}`);
        if (kind.status !== 'draft') refuse(8, `${draft} is already ${kind.status}`);
        kind.delete(draft);
      }),
      /** Rule 410. `replaces`: what a print of the new document names. */
      links: (id: string) => {
        const [corrects, correctedBy] = [standing().find(({ draft }) => draft === id)?.document ?? null, standing().find(({ document }) => document === id)?.draft ?? null];
        const partner = find(id)?.partner;
        return { corrects, correctedBy, replaces: corrects !== null && partner != null && find(corrects)?.partner === partner ? corrects : null };
      },
      /** *Corrections Not Posted*. */
      notPosted: () => standing().filter(waiting).map(({ draft }) => draft),
    },
    /** For `balances.ts` (rule 403). */
    waitingFor: (what: 'stock' | 'accounts', through: Day) => standing().filter((one) => waiting(one) && one.date <= through && (what === 'accounts' || !one.isMoney)).map(({ draft }) => draft),
  };
}
