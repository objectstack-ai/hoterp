/**
 * Random books for the plan, the same for the same seed, and what must hold for the plan that comes out: rules 251 to 261 of
 * docs/stages/05/design.md. Like `holds.ts`, `brokenInPlan` looks at plain data, so a test of the app can give it the app's own plan.
 */
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import { addDays } from './money-data';
import type { HowPlanned, Plan, PlanBooks, PlanItem, Suggestion } from './planning';
import { keyOf, type Day, type Decimal } from './stock';
import { dice } from './story';

const ONE = 10n ** BigInt(PLACES);
/** Those that are made, and those that are bought, of which SCREW may be planned by level. */
const MADE = ['CHAIR', 'DESK', 'FRAME', 'TOP'];
const BOUGHT = ['BOARD', 'GLUE', 'LEG', 'SCREW'];

/** What a company may have in its books. `circles`: a frame may be made from a desk. `rework`: some work orders make an item out of itself. `places`: more of them do, between places that are planned by themselves. `halves`: some drafts ask for a part of a piece, which nobody could submit or confirm (rule 255); the rest stays as it is without. */
export function randomBooks({ seed, today, circles = false, rework = false, places = false, halves = false }: { seed: number; today: Day; circles?: boolean; rework?: boolean; places?: boolean; halves?: boolean }): PlanBooks {
  const { between, chance, pick } = dice(seed);
  const day = (from = -5, to = 40) => addDays(today, between(from, to));
  const maybeDay = () => (chance(0.75) ? day() : null);
  const warehouse = () => pick(['MAIN', 'MAIN', 'MAIN', 'SHOP', 'YARD', 'BACK']);
  const times = <T>(most: number, make: (index: number) => T) => Array.from({ length: between(0, most) }, (_, index) => make(index));
  const rarely = <T>(value: () => T): T | undefined => (chance(0.3) ? value() : undefined);
  /** GLUE has two decimals. */
  const quantity = (item: string, most = 60) => (item === 'GLUE' ? formatDecimal(BigInt(between(1, most * 100)) * (ONE / 100n)) : String(between(1, most)));

  const items: PlanItem[] = [...MADE, ...BOUGHT].map((code) => ({
    code, decimals: code === 'GLUE' ? 2 : 0, planned: code === 'SCREW' && chance(0.5) ? 'by level' : 'by need', by: MADE.includes(code) ? 'making' : 'buying',
    ...(chance(0.15) ? {} : { days: between(0, 12) }), smallest: rarely(() => between(2, 40)), multiples: rarely(() => (code === 'GLUE' ? '2.5' : between(2, 50))), together: rarely(() => between(1, 14)),
    ...(chance(0.04) ? { active: false } : {}),
  }));
  const parts: Record<string, string[]> = { CHAIR: ['FRAME', 'GLUE', 'SCREW', 'LEG'], DESK: ['FRAME', 'TOP', 'LEG', 'GLUE'], FRAME: ['BOARD', 'SCREW', ...(circles ? ['DESK'] : [])], TOP: ['BOARD', 'GLUE'] };
  const line = (item: string) => ({ item, quantity: item === 'GLUE' ? '0.25' : String(between(1, 4)), waste: rarely(() => between(1, 10)) });
  const bills = MADE.filter(() => chance(0.95)).map((item) => ({ item, makes: pick([1, 1, 1, 10]) as Decimal, lines: parts[item].filter(() => chance(0.8)).map(line) }));
  // One that is bought although it could be made.
  if (chance(0.3)) bills.push({ item: 'LEG', makes: 1, lines: [line('BOARD')] });
  const sales = times(8, (index) => {
    const item = pick([...MADE, 'LEG']);
    const wanted = chance(0.1) ? '0' : quantity(item, 40);
    return { order: `S${index + 1}`, number: index + 1, line: between(1, 3), customer: 'NORTH', item, warehouse: warehouse(), quantity: wanted, reserved: chance(0.3) && wanted !== '0' ? quantity(item, Number(wanted)) : 0, promised: maybeDay(), wanted: maybeDay() };
  });
  const workOrders = times(4, (index) => {
    const product = pick(MADE);
    const live = chance(0.6);
    return {
      order: `W${index + 1}`, number: index + 1, product, to: warehouse(), quantity: quantity(product, 30), live, start: maybeDay(), due: maybeDay(), entered: day(-20, 0),
      ...(chance(0.3) && sales.length > 0 ? { for: { document: sales[0].order, line: sales[0].line } } : {}),
      materials: parts[product].map((item, at) => ({ line: at + 1, item, warehouse: warehouse(), quantity: quantity(item) })),
    };
  });
  const requests = times(3, (index) => {
    const item = pick(BOUGHT);
    return { request: `R${index + 1}`, number: index + 1, line: 1, item, warehouse: warehouse(), quantity: chance(0.1) ? '0' : quantity(item), submitted: chance(0.6), neededBy: maybeDay(), entered: day(-20, 0) };
  });
  /** Of the lines that ask for a bought item the first one is bought for. */
  const boughtFor = (item: string) => {
    const line = sales.find((one) => one.item === item) ?? workOrders.flatMap(({ order, materials }) => materials.map((one) => ({ ...one, order }))).find((one) => one.item === item);
    return line && { document: line.order, line: line.line };
  };
  const purchases = times(6, (index) => {
    const named = chance(0.4) && requests.length > 0 ? pick(requests) : undefined;
    // The last one may bring something else than the request asked for.
    const item = (index < 5 ? named?.item : undefined) ?? pick(BOUGHT);
    const link = chance(0.4) ? boughtFor(item) : undefined;
    return {
      order: `P${index + 1}`, number: index + 1, line: between(1, 3), item, warehouse: warehouse(), quantity: quantity(item), confirmed: chance(0.6), expected: maybeDay(), date: day(-10, 10), entered: day(-20, 0),
      ...(named ? { request: { document: named.request, line: named.line } } : {}), ...(link ? { for: link } : {}),
    };
  });
  if (rework) {
    // One or two work orders that make an item out of itself, beside purchase orders for all of it, for a part or for none.
    const item = pick([...MADE, 'LEG']);
    const pieces = between(2, 30);
    for (let more = between(1, 2); more > 0; more -= 1) {
      const number = workOrders.length + 1;
      workOrders.push({
        order: `W${number}`, number, product: item, to: warehouse(), quantity: String(pieces), live: chance(0.8), start: maybeDay(), due: maybeDay(), entered: day(-20, 0),
        materials: [{ line: 1, item, warehouse: warehouse(), quantity: chance(0.1) ? '0' : String(pieces) }],
      });
    }
    for (let more = between(0, 2); more > 0; more -= 1) {
      const number = purchases.length + 1;
      purchases.push({ order: `P${number}`, number, line: 1, item, warehouse: warehouse(), quantity: String(chance(0.5) ? pieces : between(1, pieces)), confirmed: chance(0.6), expected: maybeDay(), date: day(-10, 10), entered: day(-20, 0) });
    }
  }
  if (places) {
    // Two to five work orders that make one item out of itself, mostly from one place into another, beside what is on order there.
    const item = pick([...MADE, 'LEG']);
    const pieces = between(2, 30);
    const place = () => pick(['MAIN', 'SHOP', 'YARD', 'BACK']);
    for (let more = between(2, 5); more > 0; more -= 1) {
      const number = workOrders.length + 1;
      const parts = [{ line: 1, item, warehouse: place(), quantity: chance(0.1) ? '0' : String(pieces), reserved: 0 }];
      if (chance(0.15)) parts.push({ line: 2, item, warehouse: place(), quantity: String(between(1, 10)), reserved: 0 });
      for (const part of parts) if (chance(0.2)) part.reserved = Number(part.quantity);
      workOrders.push({
        order: `W${number}`, number, product: item, to: place(), quantity: chance(0.1) ? '0' : String(pieces), live: chance(0.8), start: maybeDay(), due: maybeDay(), entered: day(-20, 0), materials: parts,
      });
    }
    for (let more = between(0, 3); more > 0; more -= 1) {
      const number = purchases.length + 1;
      purchases.push({ order: `P${number}`, number, line: 1, item, warehouse: place(), quantity: String(chance(0.5) ? pieces : between(1, pieces)), confirmed: chance(0.6), expected: maybeDay(), date: day(-10, 10), entered: day(-20, 0) });
    }
  }
  if (halves) {
    const other = dice(seed + 1_000_000);
    for (const line of [...requests.filter(({ submitted }) => !submitted), ...purchases.filter(({ confirmed }) => !confirmed), ...workOrders.filter(({ live }) => !live)]) {
      if (other.chance(0.7) && line.quantity !== '0') line.quantity = formatDecimal(parseDecimal(line.quantity)! - BigInt(other.pick([1, 5, 9])) * (ONE / ('item' in line && line.item === 'GLUE' ? 1000n : 10n)));
    }
  }
  const planned = (): HowPlanned => pick<HowPlanned>(['with the main one', 'with the main one', 'by itself', 'not at all']);
  const shop = places ? 'by itself' : planned();
  return {
    today, main: chance(0.97) ? 'MAIN' : null, tooEarly: chance(0.9) ? 7 : null, lessNeeded: 5, items, bills, sales, workOrders, requests, purchases,
    warehouses: [
      { code: 'MAIN', active: true, planned: 'with the main one' }, { code: 'SHOP', active: true, planned: shop },
      { code: 'YARD', active: places || chance(0.7), planned: places ? 'by itself' : planned() }, { code: 'BACK', active: true, planned: shop === 'by itself' && chance(0.5) ? { with: 'SHOP' } : planned() },
    ],
    levels: [...MADE, ...BOUGHT].flatMap((item) => ['MAIN', 'SHOP'].filter(() => chance(0.15)).map((where) => ({ item, warehouse: where, minimum: quantity(item, 30) }))),
    stock: [...MADE, ...BOUGHT].flatMap((item) => ['MAIN', 'SHOP', 'YARD', 'BACK'].filter(() => chance(0.3)).map((where) => ({ item, warehouse: where, quantity: quantity(item, 80) }))),
  };
}

const amount = (value: Decimal) => parseDecimal(value)!;
const sum = (values: bigint[]) => values.reduce((all, one) => all + one, 0n);
const daysBetween = (from: Day, to: Day) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** What a plan breaks, in words. It knows nothing of how needs and supplies are matched. */
export function brokenInPlan(books: PlanBooks, plan: Plan): string[] {
  const found: string[] = [];
  const { today } = books;
  const placeOf = (warehouse: string) => Object.entries(plan.places).find(([, codes]) => codes.includes(warehouse))?.[0];
  const itemOf = (code: string) => books.items.find((item) => item.code === code)!;
  const asked = (item: string, place: string) => sum(plan.suggestions.filter((one) => one.kind === 'make' && one.place === place).flatMap((one) =>
    books.bills.filter((bill) => bill.item === one.item).flatMap(({ makes, lines }) => lines.filter((line) => line.item === item).map(({ quantity, waste = 0 }) => {
      const step = 10n ** BigInt(PLACES - itemOf(item).decimals);
      const [above, below] = [amount(one.quantity) * amount(quantity) * (100n * ONE + amount(waste)), amount(makes) * 100n * ONE];
      return ((above + below * step - 1n) / (below * step)) * step;
    }))));
  /**
   * What requests and drafts of purchase orders bring together: of a request line and the drafts that bring it where it was asked for, the
   * larger of the two; what a draft takes elsewhere counts there and no longer on the request. Another item takes nothing from it.
   */
  const askedAndDrafted = (item: string, place: string) => {
    const drafts = books.purchases.filter(({ confirmed }) => !confirmed);
    const requestOf = ({ request }: PlanBooks['purchases'][number]) => books.requests.find((line) => line.request === request?.document && line.line === request.line);
    const total = (rows: { quantity: Decimal }[]) => sum(rows.map(({ quantity }) => amount(quantity)));
    const isHere = (row: { item: string; warehouse: string }) => row.item === item && placeOf(row.warehouse) === place;
    const others = drafts.filter((one) => isHere(one) && !(requestOf(one) && isHere(requestOf(one)!)));
    return total(others) + sum(books.requests.filter(isHere).map((line) => {
      const named = drafts.filter((one) => requestOf(one) === line);
      const left = amount(line.quantity) - total(named.filter((one) => one.item === item && !isHere(one)));
      const brought = total(named.filter(isHere));
      return left > brought ? left : brought;
    }));
  };

  for (const { item, place, cover } of plan.cover) {
    const say = (holds: boolean, what: string) => {
      if (!holds) found.push(`${item} in ${place}: ${what}`);
    };
    const how = itemOf(item);
    const of = <T extends { item: string; warehouse: string; quantity: Decimal }>(rows: T[]) => sum(rows.filter((row) => row.item === item && placeOf(row.warehouse) === place).map(({ quantity }) => amount(quantity)));
    const minimum = sum(books.levels.filter((one) => one.item === item && placeOf(one.warehouse) === place && books.warehouses.find(({ code }) => code === one.warehouse)!.active).map((one) => amount(one.minimum)));
    const here = plan.suggestions.filter((one) => one.item === item && one.place === place).sort((a, b) => (a.neededOn < b.neededOn ? -1 : 1));
    const needed = of(books.sales) + of(books.workOrders.flatMap(({ materials }) => materials)) + asked(item, place) + minimum;
    const coming = of(books.stock) + of(books.purchases.filter(({ confirmed }) => confirmed)) + askedAndDrafted(item, place)
      + of(books.workOrders.map(({ product, to, quantity }) => ({ item: product, warehouse: to, quantity }))) + sum(here.map(({ quantity }) => amount(quantity)));
    say(how.planned === 'by need', 'is not planned by need');
    say(amount(cover) === coming - needed, `the cover is ${cover}, and should be ${formatDecimal(coming - needed)}`);

    if (plan.couldNot.some((one) => one.item === item)) {
      say(here.length === 0, 'could not be planned and has suggestions');
      continue;
    }
    say(amount(cover) >= 0n, `is short of ${cover} after the plan`);
    // The last suggestion was needed: without it something would be uncovered. So nothing is suggested twice.
    const last = here.at(-1);
    say(!last || amount(cover) < amount(last.quantity), `the suggestion for ${last?.neededOn} is not needed`);
    here.forEach(({ kind, quantity, neededOn, on, readyOn, lateBy, minimumOnly, waitsFor }, index) => {
      const days = how.days ?? 0;
      say(kind === (how.by === 'making' ? 'make' : 'order'), `is suggested to ${kind}`);
      say(amount(quantity) >= amount(how.smallest ?? 0) || how.smallest === undefined, `${quantity} is less than the smallest order`);
      say(how.multiples === undefined || amount(quantity) % amount(how.multiples) === 0n || how.decimals === 0, `${quantity} is no multiple of ${how.multiples}`);
      say(amount(quantity) > 0n && amount(quantity) % 10n ** BigInt(PLACES - how.decimals) === 0n, `${quantity} is no quantity of it`);
      const wished = addDays(neededOn, -days);
      say(neededOn >= today && on === (wished > today ? wished : today), `is needed on ${neededOn} and begun on ${on}`);
      if (index > 0) {
        const { neededOn: before } = here[index - 1];
        const earliest = addDays(today, days);
        say(neededOn > addDays(before > earliest ? before : earliest, how.together ?? 0), `the suggestion for ${neededOn} belongs to the one for ${before}`);
      }
      say((readyOn === null) === waitsFor.length > 0, `is ready on ${readyOn} and waits for ${waitsFor.join(', ') || 'nothing'}`);
      if (readyOn === null) return;
      say(readyOn >= addDays(on, days), `is ready on ${readyOn}, sooner than it can be`);
      say(lateBy === (minimumOnly ? 0 : Math.max(0, daysBetween(neededOn, readyOn))), `is late by ${lateBy}`);
    });
  }
  for (const { order, quantity } of plan.late) if (amount(quantity) === 0n) found.push(`${order} is late with nothing`);
  for (const { document, quantity, kind } of plan.messages) {
    const isShared = books.purchases.some((one) => one.request && [one.order, one.request.document].includes(document));
    if (amount(quantity) === 0n && (kind.endsWith('needed') || !isShared)) found.push(`${kind} about ${document}, which brings nothing`);
  }
  for (const { item, place } of plan.suggestions) if (!plan.cover.some((one) => one.item === item && one.place === place)) found.push(`${item} in ${place} is suggested without a cover`);
  const about = new Map<string, number>();
  for (const { kind, document, line } of plan.messages) {
    const what = keyOf(document, String(line), kind === 'still a draft' ? 'draft' : kind === 'needed earlier' || kind === 'too early' ? 'day' : 'quantity');
    about.set(what, (about.get(what) ?? 0) + 1);
  }
  for (const [what, times] of about) if (times > 1) found.push(`${times} messages about ${what}`);
  return found;
}

/** Rule 265: the books after a suggestion was accepted as it was, as a draft. */
export function accepted(books: PlanBooks, { item, kind, place, quantity, on }: Suggestion, days: number): PlanBooks {
  const [number, entered, ready] = [1000, books.today, addDays(on, days)];
  if (kind === 'order') {
    return { ...books, purchases: [...books.purchases, { order: 'NEW', number, line: 1, item, warehouse: place, quantity, confirmed: false, expected: ready, date: entered, entered }] };
  }
  const { makes, lines } = books.bills.find((bill) => bill.item === item)!;
  const materials = lines.map((line, index) => {
    const step = 10n ** BigInt(PLACES - books.items.find(({ code }) => code === line.item)!.decimals);
    const [above, below] = [amount(quantity) * amount(line.quantity) * (100n * ONE + amount(line.waste ?? 0)), amount(makes) * 100n * ONE * step];
    return { line: index + 1, item: line.item, warehouse: place, quantity: formatDecimal(((above + below - 1n) / below) * step) };
  });
  return { ...books, workOrders: [...books.workOrders, { order: 'NEW', number, product: item, to: place, quantity, live: false, start: on, due: ready, entered, materials }] };
}
