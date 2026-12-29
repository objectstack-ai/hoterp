/**
 * Runs of the plan and what becomes of its suggestions: rules 251, 252 and 262 to 265 of docs/stages/05/design.md, written from the design
 * alone. The calculation itself is in `planning.ts`; this reads what it needs from the other files, keeps the plan that stands, and
 * accepts suggestions. ⛔ A card that writes posting code does not edit it.
 *
 * It has requests of its own, `saveRequest` and `closeRequest`, with as much of part 2B as the plan reads, and `madeFor` says what a
 * work order is made for where part 4B is not installed.
 */
import { EXACT_PLACES, formatDecimal, parseDecimal, PLACES } from './decimal';
import type { createMaking } from './making';
import { addDays } from './money-data';
import { createPlan, workOut, type HowPlanned, type OpenSuggestion, type Plan, type PlanBooks, type PlanItem, type PlanMessage, type PlanRef, type Suggestion } from './planning';
import { ADMINISTRATOR, type Act, type PermissionSet } from './roles';
import { compare, keyOf, refuse, Refusal, type Answer, type Day, type Decimal, type ForRef, type Stock } from './stock';
import type { createTrade, OrderLine } from './trade';

/** How an item is planned, the fields that stage 5 adds to it. */
export type HowItem = Omit<PlanItem, 'code' | 'decimals' | 'active' | 'planned'> & { item: string; planned?: PlanItem['planned'] };
export interface PlanSettings { main?: string | null; reserveAhead?: number | null; tooEarly?: number | null; lessNeeded?: Decimal }
export interface RequestLine { line?: number; item: string; warehouse: string; quantity: Decimal; unit?: string; neededBy?: Day; for?: PlanRef }
interface StoredRequest { id: string; number: number; status: 'draft' | 'submitted' | 'closed'; entered: Day; lines: (RequestLine & { line: number })[] }

/** A suggestion as the plan that stands holds it. `id` stays as long as item, place, kind, quantity and days do. */
export type Row = Suggestion & { id: number; status: 'open' | 'accepted'; document: string | null };
export type MessageRow = PlanMessage & { id: number; seenOn: Day | null };
export interface Run {
  id: number; by: string; status: 'waiting' | 'running' | 'done' | 'failed';
  /** How often it has begun, and when it last showed that it lives. */
  started: number; lastSign: number; ended: number | null;
}
/** One attempt at a run. Only the newest one counts. */
export interface Attempt { run: number; number: number }
export type Why = 'taken' | 'inactive' | 'no active supplier' | 'no active bill' | 'not planned by need' | 'no place any more' | 'not the earliest' | 'would be different now' | 'too many to plan again' | 'another kind';
export type Accepted = { ok: true; made: string[]; left: { id: number; why: Why }[] } | Extract<Answer, { ok: false }>;

const [MOST_TICKED, MOST_AGAIN, MOST_STARTS] = [500, 50, 3];
const TEN_MINUTES = 600_000;
const ONE = 10n ** BigInt(PLACES);
const amount = (value: Decimal) => parseDecimal(value)!;

export function createPlanner(stock: Stock['inside'], trade: ReturnType<typeof createTrade>, making: ReturnType<typeof createMaking>) {
  const { answer, allow, known, now, dayOf, itemOf, warehouseOf } = stock;
  const today = () => dayOf(now());
  /** A day that has passed counts as today. */
  const dayFrom = (day: Day) => (day < today() ? today() : day);

  const how = new Map<string, HowItem>();
  const places = new Map<string, HowPlanned>();
  const settings: Required<PlanSettings> = { main: null, reserveAhead: null, tooEarly: 7, lessNeeded: 5 };
  const requests = new Map<string, StoredRequest>();
  /** The request line that a purchase order line names, and the line that a work order is for. */
  const requestedBy = new Map<string, PlanRef>();
  const madeFor = new Map<string, PlanRef>();

  // ---- Rules 251 and 252 ----

  const isPlanned = (item: string) => how.get(item)?.planned === 'by need';
  Object.assign(stock.planning, {
    isPlanned,
    daysToGet: (item) => how.get(item)?.days ?? 0,
    reserveThrough: () => (settings.reserveAhead === null ? null : addDays(today(), settings.reserveAhead)),
    isInstalled: () => how.size > 0,
  } satisfies typeof stock.planning);

  const isWhole = (value: number | undefined, most: number) => value === undefined || (Number.isInteger(value) && value >= 0 && value <= most);
  const saveItem = (given: HowItem, by: PermissionSet[]) => {
    allow(by, 'write how an item is planned');
    const { item, planned = 'by need', by: from, days, smallest, multiples, together } = given;
    const { kind, decimals } = itemOf(item);
    if (planned === 'by need' && kind === 'service') refuse(251, `${item} is a service`);
    if (planned === 'by need' && from === undefined) refuse(251, `Whether we buy or make ${item} is not said`);
    if (!isWhole(days, 999) || !isWhole(together, 365)) refuse(251, 'Not a number of days');
    for (const value of [smallest, multiples]) {
      if (value === undefined) continue;
      const parsed = parseDecimal(value);
      if (parsed === null || parsed <= 0n || parsed % 10n ** BigInt(PLACES - decimals) !== 0n) refuse(251, `Not a quantity of ${item}: ${value}`);
    }
    how.set(item, { ...given, planned });
  };
  const saveWarehouse = (code: string, planned: HowPlanned, by: PermissionSet[]) => {
    allow(by, 'write how a warehouse is planned');
    warehouseOf(code);
    const isNamed = [...places.values()].some((one) => typeof one === 'object' && one.with === code);
    if (planned !== 'by itself' && isNamed) refuse(252, `Another warehouse is planned with ${code}`);
    if (code === settings.main && planned !== 'with the main one') refuse(252, `${code} is the main warehouse for planning`);
    if (typeof planned === 'object' && (planned.with === code || planned.with === settings.main || places.get(planned.with) !== 'by itself')) refuse(252, `${planned.with} is not planned by itself`);
    places.set(code, planned);
  };

  /** Whether something can still be planned there: the main one, or an active warehouse that is planned by itself. */
  const isPlace = (code: string) => warehouseOf(code).active && settings.main !== null && (code === settings.main || places.get(code) === 'by itself');

  const saveSettings = (given: PlanSettings, by: PermissionSet[]) => {
    allow(by, 'write how a warehouse is planned');
    if (given.reserveAhead === 0 || !isWhole(given.reserveAhead ?? undefined, 999)) refuse(266, 'Not 1 to 999 days');
    if (!isWhole(given.tooEarly ?? undefined, 999)) refuse(261, 'Not 0 to 999 days');
    const percent = parseDecimal(given.lessNeeded ?? 0);
    if (percent === null || percent < 0n || percent > 100n * ONE) refuse(261, 'Not 0 to 100 percent');
    // So nothing is planned with it by name either: only a warehouse that is planned by itself is named.
    if (given.main && (places.get(given.main) ?? 'with the main one') !== 'with the main one') refuse(252, `${given.main} is planned in another way than the main one`);
    Object.assign(settings, given);
  };

  // ---- Requests, as far as the plan reads them ----

  const lineOfRequest = ({ document, line }: PlanRef) => known(requests.get(document)?.lines.find((one) => one.line === line), `line ${line} of request ${document}`);
  const saveRequest = (id: string, lines: RequestLine[], entered: Day = today()) => {
    const before = requests.get(id);
    if (before && before.status !== 'draft') refuse(46, `${id} is ${before.status}`);
    for (const { item, warehouse } of lines) [itemOf(item), warehouseOf(warehouse)];
    requests.set(id, { id, number: before?.number ?? requests.size + 1, status: 'draft', entered: before?.entered ?? entered, lines: lines.map((line, index) => ({ ...line, line: line.line ?? index + 1 })) });
  };
  /** Rule 46: what is open on a submitted request. */
  const openOn = (request: StoredRequest, line: RequestLine & { line: number }) => {
    const ordered = [...requestedBy].filter(([, ref]) => ref.document === request.id && ref.line === line.line).reduce((sum, [key]) => {
      const [id, number] = JSON.parse(key) as [string, string];
      const order = trade.inside.orders.get(id);
      const one = order?.lines.find((other) => other.line === Number(number));
      if (!order || !one) return sum;
      if (trade.inside.isLive(order)) return sum + one.ordered;
      const { delivered, returned } = trade.inside.moved({ order: id, line: one.line });
      return order.status === 'closed' ? sum + delivered - returned : sum;
    }, 0n);
    const open = amount(line.quantity) - ordered;
    return open > 0n ? open : 0n;
  };

  // ---- What a run reads ----

  const read = (): PlanBooks => {
    const { orders, isLive, openOf } = trade.inside;
    const refOf = (ref: ForRef | null | undefined) => (ref ? { document: ref.order, line: ref.line } : undefined);
    const lines = [...orders.values()].flatMap((order) => order.lines.flatMap((line) => (line.warehouse === null || itemOf(line.item).kind === 'service' ? [] : [{ order, line, warehouse: line.warehouse }])));
    const used = new Set([...how.keys(), ...[...making.inside.orders.values()].map(({ product }) => product)]);
    const goods = new Map(stock.ledger.filter(({ item }) => isPlanned(item)).map(({ item, warehouse }) => [keyOf(item, warehouse), { item, warehouse }]));
    return {
      today: today(), main: settings.main, tooEarly: settings.tooEarly, lessNeeded: settings.lessNeeded,
      warehouses: stock.warehouseCodes().map((code) => ({ code, active: warehouseOf(code).active, planned: places.get(code) ?? 'with the main one' })),
      items: [...used].map((code) => {
        const { item: _, planned = 'by level', ...rest } = how.get(code) ?? { item: code };
        return { ...rest, code, planned, decimals: itemOf(code).decimals, active: itemOf(code).active };
      }),
      // That the base unit is still the stored one needs no look: rule 50 holds it as soon as a bill names the item.
      bills: [...used].flatMap((item) => {
        const bill = making.inside.activeBill(item);
        return bill ? [{ item, makes: formatDecimal(bill.makes), lines: bill.lines.map((line) => ({ item: line.item, quantity: formatDecimal(line.base!), waste: formatDecimal(line.waste) })) }] : [];
      }),
      levels: [...stock.levels.values()].map(({ item, warehouse, minimum }) => ({ item, warehouse, minimum: formatDecimal(minimum) })),
      // With what waits for its inspection: stage 6 has it count, and what is held not.
      stock: [...goods.values()].map(({ item, warehouse }) => ({ item, warehouse, quantity: formatDecimal(stock.expected(item, warehouse)) })),
      sales: lines.filter(({ order }) => order.kind === 'sales' && isLive(order)).map(({ order, line, warehouse }) => ({
        order: order.id, number: order.number, line: line.line, customer: order.partner, item: line.item, warehouse,
        quantity: formatDecimal(openOf(order, line)), reserved: formatDecimal(line.reserved), promised: line.due, wanted: line.wanted,
      })),
      // A line that was added to a reopened order was never confirmed, the lines beside it were.
      purchases: lines.filter(({ order }) => order.kind === 'purchase' && (isLive(order) || order.status === 'draft')).map(({ order, line, warehouse }) => ({
        order: order.id, number: order.number, line: line.line, item: line.item, warehouse, confirmed: line.confirmed,
        quantity: line.confirmed ? formatDecimal(openOf(order, line)) : formatDecimal(stock.asks(line).exact, EXACT_PLACES), expected: line.due, date: order.date, entered: line.entered,
        for: refOf(line.for), request: requestedBy.get(keyOf(order.id, String(line.line))),
      })),
      requests: [...requests.values()].filter(({ status }) => status !== 'closed').flatMap((request) => request.lines.map((line) => ({
        request: request.id, number: request.number, line: line.line, item: line.item, warehouse: line.warehouse, submitted: request.status === 'submitted',
        quantity: request.status === 'submitted' ? formatDecimal(openOn(request, line)) : formatDecimal(stock.asks(line).exact, EXACT_PLACES), neededBy: line.neededBy, entered: request.entered, for: line.for,
      }))),
      workOrders: [...making.inside.orders.values()].filter((order) => making.inside.isLive(order) || order.status === 'draft').map((order) => {
        const live = making.inside.isLive(order);
        const steps = making.inside.progress(order);
        return {
          order: order.id, number: order.number, product: order.product, to: order.to, live, start: order.start, due: order.due, entered: order.entered, for: madeFor.get(order.id) ?? refOf(order.for),
          quantity: formatDecimal(live ? making.inside.openOf(order) : order.quantity),
          materials: order.materials.map((material) => ({
            line: material.line, item: material.item, warehouse: material.warehouse ?? order.to,
            quantity: formatDecimal(live ? making.inside.showMaterial(order, material, steps).stillNeeded : material.planned), reserved: formatDecimal(material.reserved),
          })),
        };
      }),
    };
  };

  // ---- The plan that stands, and the runs ----

  let stands: { plan: Plan; at: number } | null = null;
  let rows: Row[] = [];
  let messages: MessageRow[] = [];
  let lastRow = 0;
  /** The one row of `erp_plan`: which attempt writes, and how many times something was accepted. */
  let writing: number | null = null;
  let acceptances = 0;
  let attempts = 0;
  const runs: Run[] = [];
  const reading = new Map<number, { plan: Plan; at: number; acceptances: number; reads: number }>();
  /** The attempt in force of a run. */
  const inForce = new Map<number, number>();
  const runOf = (id: number) => known(runs.find((run) => run.id === id), `run ${id}`);

  const calculate = (person: string, by: PermissionSet[]) => {
    allow(by, 'calculate the plan');
    if (runs.some(({ status }) => status === 'waiting')) refuse(262, 'A run is waiting already');
    runs.push({ id: runs.length + 1, by: person, status: 'waiting', started: 0, lastSign: now(), ended: null });
  };
  const letGo = (run: Run) => {
    if (writing !== null && writing === inForce.get(run.id)) writing = null;
    inForce.delete(run.id);
  };
  /** The next attempt starts from the beginning, unless this was the third one. */
  const giveUp = (run: Run) => {
    letGo(run);
    Object.assign(run, run.started >= MOST_STARTS ? { status: 'failed', ended: now() } : { status: 'waiting' });
  };
  /** An attempt that ends with an error is given up at once. */
  const fail = (attempt: Attempt) => {
    if (isInForce(attempt)) giveUp(runOf(attempt.run));
  };
  /** What the job does every minute: gives up a run without a sign of life for ten minutes, and begins one if none is worked at. */
  const begin = (): Attempt | null => {
    const running = runs.find(({ status }) => status === 'running');
    if (running && now() - running.lastSign < TEN_MINUTES) return null;
    if (running) giveUp(running);
    const run = (running?.status === 'waiting' ? running : undefined) ?? runs.find(({ status }) => status === 'waiting');
    if (!run) return null;
    Object.assign(run, { status: 'running', started: run.started + 1, lastSign: now() });
    inForce.set(run.id, ++attempts);
    return { run: run.id, number: attempts };
  };
  const isInForce = ({ run, number }: Attempt) => inForce.get(run) === number;
  /** Reads and calculates. `false` from an attempt that was given up. */
  const readAndCalculate = (attempt: Attempt): boolean => {
    if (!isInForce(attempt)) return false;
    runOf(attempt.run).lastSign = now();
    reading.set(attempt.number, { plan: workOut(read()), at: now(), acceptances, reads: (reading.get(attempt.number)?.reads ?? 0) + 1 });
    return true;
  };
  /** Before it writes: takes the plan, unless something was accepted since it began to read. The third time it takes the plan first and reads then. */
  const take = (attempt: Attempt): 'writing' | 'read again' | 'given up' => {
    if (!isInForce(attempt)) return 'given up';
    const found = known(reading.get(attempt.number), 'what the run has read');
    if (found.acceptances !== acceptances) {
      if (found.reads < 2) return 'read again';
      writing = attempt.number;
      readAndCalculate(attempt);
      return 'writing';
    }
    writing = attempt.number;
    return 'writing';
  };
  const sameRow = ({ item, place, kind, quantity, neededOn, on }: Suggestion) => keyOf(item, place, kind, quantity, neededOn, on);
  /** A day that is only counted from today is another one every night, and is no change. */
  const sameMessage = ({ kind, document, line, item, place, quantity, restsOn }: PlanMessage) =>
    keyOf(kind, document, String(line), item, place, quantity, restsOn.day ?? 'today', restsOn.would ?? 'today');
  /** Writes in one go what differs, and ends the run. An attempt that was given up writes nothing. */
  const write = (attempt: Attempt): boolean => {
    if (!isInForce(attempt) || writing !== attempt.number) return false;
    const { plan, at } = reading.get(attempt.number)!;
    const open = new Map(rows.filter(({ status }) => status === 'open').map((row) => [sameRow(row), row.id]));
    rows = plan.suggestions.map((suggestion) => ({ ...suggestion, id: open.get(sameRow(suggestion)) ?? ++lastRow, status: 'open', document: null }));
    const old = new Map(messages.map((message) => [sameMessage(message), message]));
    messages = plan.messages.map((message) => ({ ...message, id: old.get(sameMessage(message))?.id ?? ++lastRow, seenOn: old.get(sameMessage(message))?.seenOn ?? null }));
    stands = { plan, at };
    writing = null;
    inForce.delete(attempt.run);
    Object.assign(runOf(attempt.run), { status: 'done', ended: now() });
    return true;
  };
  /** The job from its beginning to its end. */
  const work = () => {
    const attempt = begin();
    if (!attempt) return false;
    do readAndCalculate(attempt); while (take(attempt) === 'read again');
    return write(attempt);
  };

  // ---- Rules 263 and 264: accepting ----

  const ACTS = { order: 'order suggestions', request: 'request suggestions', make: 'make suggestions' } as const satisfies Record<string, Act>;
  const openRows = () => rows.filter(({ status }) => status === 'open');
  const coverLeft = ({ item, place }: Row) => parseDecimal(stands!.plan.cover.find((one) => one.item === item && one.place === place)?.exact ?? 0, EXACT_PLACES)!;

  const accept = (way: keyof typeof ACTS, ids: number[], as: string, chosen: string | undefined, by: PermissionSet[]) => {
    allow(by, ACTS[way]);
    if (writing !== null) refuse(264, 'A new plan is being written: try again');
    if (ids.length > MOST_TICKED) refuse(263, `At most ${MOST_TICKED} suggestions at once, not ${ids.length}`);
    const left: { id: number; why: Why }[] = [];
    const there = [...new Set(ids)].map((id) => rows.find((one) => one.id === id));
    // A run has taken it away, and with it one that was accepted before that run.
    const gone = there.filter((row) => row === undefined).length;
    if (gone > 0) refuse(263, `${gone} of ${there.length} suggestions are not there any more`);
    // Rule 263: said only when all that was ticked is there.
    trade.inside.checkChosen(chosen);
    const ticked = there.flatMap((row) => {
      if (row!.status === 'open') return [row!];
      left.push({ id: row!.id, why: 'taken' });
      return [];
    }).sort((a, b) => compare(a.item, b.item) || compare(a.neededOn, b.neededOn));

    const supplierOf = ({ item }: Row) => chosen ?? itemOf(item).supplier;
    /** Why nobody can accept it, whatever they press. */
    const whyNever = (row: Row): Why | null => {
      if (itemOf(row.item).active === false) return 'inactive';
      if (!isPlanned(row.item)) return 'not planned by need';
      return isPlace(row.place) ? null : 'no place any more';
    };
    const whyNot = (row: Row): Why | null => {
      const never = whyNever(row);
      if (never) return never;
      if ((row.kind === 'make') !== (way === 'make')) return 'another kind';
      if (way === 'make' && !making.inside.activeBill(row.item)) return 'no active bill';
      const supplier = supplierOf(row);
      if (way === 'order' && (supplier === undefined || trade.inside.partnerOf('purchase', supplier).active === false)) return 'no active supplier';
      return null;
    };
    /** What this press has accepted so far counts as on order. */
    const accepted: { row: Row; on: Day; ready: Day }[] = [];
    const booksWithThem = (): PlanBooks => {
      const books = read();
      for (const { row, on, ready } of accepted) {
        const { item, place: warehouse, quantity } = row;
        const last = { order: `this press ${row.id}`, number: Number.MAX_SAFE_INTEGER, line: row.id, entered: books.today };
        if (way !== 'make') books.purchases.push({ ...last, item, warehouse, quantity, confirmed: false, expected: ready, date: books.today });
        else {
          const materials = createPlan(books).materialsFor(item, quantity);
          books.workOrders.push({ ...last, product: item, to: warehouse, quantity, live: false, start: on, due: ready, materials: materials.map((one, index) => ({ line: index + 1, item: one.item, warehouse, quantity: one.quantity })) });
        }
      }
      return books;
    };
    const againFor = new Set<string>();
    /** The ticked ones that come out of a plan made again. From the first one that answers for none of them on, the rest has to wait. */
    const answered = (found: Suggestion[], those: Row[]) => {
      const left = new Set(those);
      for (const one of found) {
        const row = [...left].find((other) => other.quantity === one.quantity && (dayFrom(other.neededOn) === one.neededOn || (other.openedByMinimum && one.openedByMinimum)));
        if (!row) break;
        left.delete(row);
      }
      return new Set(those.filter((row) => !left.has(row)));
    };
    /** By item and place, as things were before this press took anything of that item. */
    const stillSame = new Map<string, Set<Row>>();
    const isAccepted = (row: Row) => accepted.some((other) => other.row === row);
    const isAsBefore = (row: Row): boolean | null => {
      // The next run drops one that nobody can accept, so it asks for nothing.
      const open: OpenSuggestion[] = openRows().filter((one) => !isAccepted(one) && whyNever(one) === null);
      const { cover, plan } = createPlan(booksWithThem()).alone(row.item, row.place, open);
      if (cover <= coverLeft(row)) return true;
      againFor.add(row.item);
      if (againFor.size > MOST_AGAIN) return null;
      const key = keyOf(row.item, row.place);
      if (!stillSame.has(key)) stillSame.set(key, answered(plan(), ticked.filter((one) => one.item === row.item && one.place === row.place)));
      return stillSame.get(key)!.has(row);
    };
    for (const row of ticked) {
      const earlier = openRows().some((one) => one.item === row.item && one.place === row.place && one.neededOn < row.neededOn && !ticked.includes(one));
      const why = whyNot(row) ?? (earlier ? 'not the earliest' : null);
      const same = why ?? isAsBefore(row);
      if (typeof same === 'string') left.push({ id: row.id, why: same });
      else if (!same) left.push({ id: row.id, why: same === null ? 'too many to plan again' : 'would be different now' });
      else {
        const on = dayFrom(row.on);
        accepted.push({ row, on, ready: addDays(on, how.get(row.item)!.days ?? 0) });
      }
    }
    if (accepted.length === 0) return { made: [], left };
    const made = way === 'make' ? makeDrafts(accepted, as) : way === 'request' ? [requestDraft(accepted, as)] : orderDrafts(accepted, as, supplierOf);
    acceptances++;
    return { made, left, ...(way === 'order' ? trade.inside.saysBeyondLeft(made) : {}) };
  };
  type Taken = { row: Row; on: Day; ready: Day };
  const done = (result: Answer, ones: Taken[], document: string) => {
    if (!result.ok) throw new Refusal(result.rule, result.says);
    for (const { row } of ones) Object.assign(row, { status: 'accepted', document });
    return document;
  };
  const makeDrafts = (taken: Taken[], as: string) => taken.map((one, index) => {
    const { row: { item, place, quantity }, on, ready } = one;
    return done(making.calls.save({ id: `${as}-${index + 1}`, product: item, quantity, from: place, to: place, start: on, due: ready }), [one], `${as}-${index + 1}`);
  });
  const requestDraft = (taken: Taken[], as: string) => {
    saveRequest(as, taken.map(({ row: { item, place, quantity }, ready }) => ({ item, warehouse: place, quantity, neededBy: ready })));
    return done({ ok: true }, taken, as);
  };
  /** The quantity in the unit of the supplier's price if it comes out exactly there, else in the base unit. */
  const written = (item: string, supplier: string, quantity: string): Pick<OrderLine, 'quantity' | 'unit'> => {
    const offer = trade.inside.supplierItems.get(keyOf(item, supplier));
    const perUnit = offer?.price === undefined ? undefined : itemOf(item).units.get(offer.unit);
    if (perUnit === undefined || (amount(quantity) * ONE) % perUnit !== 0n) return { quantity };
    return { quantity: formatDecimal((amount(quantity) * ONE) / perUnit), unit: offer!.unit };
  };
  const orderDrafts = (taken: Taken[], as: string, supplierOf: (row: Row) => string | undefined) => {
    const drafts = new Map<string, { partner: string; ones: Taken[] }>();
    for (const one of taken) {
      const partner = supplierOf(one.row)!;
      const key = keyOf(partner, one.row.place);
      drafts.set(key, { partner, ones: [...(drafts.get(key)?.ones ?? []), one] });
    }
    return [...drafts.values()].map(({ partner, ones }, index) => {
      const lines = ones.map(({ row: { item, place, quantity }, ready }): OrderLine => ({ item, warehouse: place, due: ready, ...written(item, partner, quantity) }));
      return done(trade.calls.saveOrder({ id: `${as}-${index + 1}`, kind: 'purchase', partner, lines }), ones, `${as}-${index + 1}`);
    });
  };

  /** Rule 261: *still a draft* is hidden for seven days at most. */
  const isHidden = ({ kind, seenOn }: MessageRow) => seenOn !== null && (kind !== 'still a draft' || today() < addDays(seenOn, 7));

  return {
    // ---- How things are planned ----

    saveSettings: (given: PlanSettings, by = ADMINISTRATOR) => answer(() => saveSettings(given, by)),
    /** Planned by need unless it says otherwise. The answer to the first one names the warehouses of each place and those left out. */
    saveItem: (item: HowItem, by = ADMINISTRATOR) => answer(() => saveItem(item, by)),
    saveWarehouse: (code: string, planned: HowPlanned, by = ADMINISTRATOR) => answer(() => saveWarehouse(code, planned, by)),
    places: () => {
      const { places: found, leftOut } = workOut({ ...read(), items: [], bills: [], sales: [], purchases: [], requests: [], workOrders: [], stock: [], levels: [] });
      return { places: found, leftOut };
    },

    // ---- As much of parts 2B and 4B as the plan reads ----

    saveRequest: (id: string, lines: RequestLine[], entered?: Day) => answer(() => saveRequest(id, lines, entered)),
    submitRequest: (id: string) => void (known(requests.get(id), `request ${id}`).status = 'submitted'),
    closeRequest: (id: string) => void (known(requests.get(id), `request ${id}`).status = 'closed'),
    deleteRequest: (id: string) => void requests.delete(id),
    request: (id: string) => structuredClone(known(requests.get(id), `request ${id}`)),
    /** A purchase order line names a request line. */
    ordersFrom: (order: string, line: number, request: PlanRef) => {
      lineOfRequest(request);
      requestedBy.set(keyOf(order, String(line)), request);
    },
    /** A work order names a sales order line or a material of a work order. */
    madeFor: (order: string, ref: PlanRef) => void madeFor.set(making.inside.orderOf(order).id, ref),

    // ---- Runs ----

    /** Everything a run would read now. */
    read,
    calculate: (person: string, by = ADMINISTRATOR) => answer(() => calculate(person, by)),
    work,
    /** Presses *Calculate* and lets the job do it. */
    run: (by = ADMINISTRATOR) => {
      const result = answer(() => calculate('', by));
      if (result.ok) work();
      return result;
    },
    /** The steps of the job one by one, for what happens beside them. */
    begin, readAndCalculate, take, write, fail,
    runs: () => runs.map((run) => ({ ...run })),

    // ---- The plan ----

    plan: () => stands && { ...stands.plan, at: stands.at },
    suggestions: () => rows.map((row) => ({ ...row })),
    /** Those that nobody has marked as seen. */
    messages: () => messages.filter((message) => !isHidden(message)).map((message) => ({ ...message })),
    seen: (id: number, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'calculate the plan');
      known(messages.find((message) => message.id === id), `message ${id}`).seenOn = today();
    }),
    /** *Order*, *Request* and *Make*. The drafts are named `as-1`, `as-2` and so on, a request `as`. */
    accept: (way: keyof typeof ACTS, ids: number[], as: string, { supplier, by = ADMINISTRATOR }: { supplier?: string; by?: PermissionSet[] } = {}): Accepted => {
      let result: { made: string[]; left: { id: number; why: Why }[] } = { made: [], left: [] };
      const answered = answer(() => void (result = accept(way, ids, as, supplier, by)));
      return answered.ok ? { ok: true, ...result } : answered;
    },
  };
}
