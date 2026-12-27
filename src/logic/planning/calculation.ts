import type { Calculate, Day, Plan, PlanItem, PlanLateLine, PlanMessage, PlanNeed, PlanProblem, PlanRow } from '../../planning/calculate.js';

/** What the calculation takes from the texts of the earlier stages: src/posting/quantities.ts and src/production/order-numbers.ts. */
export interface EarlierTexts {
  whole(quantity: number): number;
  fromWhole(count: number): number;
  rounded(count: number, below: number): number;
  /** Rule 105. */
  plannedOf(material: { base_quantity: number; waste_percent: number | null }, order: { quantity: number; bill_makes: number }, decimals: number): number;
}

/**
 * The calculation of a plan, as src/planning/calculate.ts describes it. That file makes the text of a body out of this function, so that the compiler reads it like
 * any other code. ⛔ Nothing outside of the function can be used in it, except types and what it is given.
 *
 * It goes through these steps:
 * 1. what each warehouse belongs to, and every need and supply in the place where it counts (rules 252, 254, 255);
 * 2. item by item, from the products down: the needs are matched, and what is not covered opens suggestions, whose materials are needs further down (rules 256 to 258, 260);
 * 3. when everything is ready, from the bottom up (rule 259);
 * 4. messages, late lines and what could not be planned (rules 259 to 261).
 */
export function calculation({ whole, fromWhole, rounded, plannedOf }: EarlierTexts): Calculate {
  /**
   * A quantity that is used up: whole, and what is there below the smallest quantity, in hundred-thousandths of it. Only a draft with a quantity that nobody could submit has such a part, and
   * what covers a need together with it. It is not cut off, because several such drafts can make a whole piece together.
   */
  interface Amount {
    left: number;
    below: number;
  }
  interface Need extends Amount {
    kind: PlanNeed['kind'];
    id: string | null;
    /** What decides on one day: the number of the order, or the code of what a suggestion makes, then the line. */
    number: string;
    line: number;
    item: PlanItem;
    quantity: number;
    reserved: number;
    /** Days are numbers in here. This one is never before today. */
    day: number;
    /** The day as the documents have it, and null when it is counted from today. */
    stated: number | null;
    /** The suggestion or work order that needs it, if that is in the plan. */
    by?: Source;
    from: Source[];
    /** For the minimum, its own or one passed down. */
    minimum: boolean;
  }
  /** A supply of rule 255 other than stock, or a new suggestion. */
  interface Source extends Amount {
    about: PlanMessage['about'] | 'suggestion';
    id: string;
    number: string;
    line: number;
    item: PlanItem;
    place: string;
    /** A draft comes last on its day. */
    draft: boolean;
    /** Nobody has confirmed or released it, or it is a request. Not one whose own quantity is zero: it keeps the plan from nothing (rule 261). */
    unacted: boolean;
    quantity: number;
    /** What it has beyond that at first, as `below` of what is left. */
    quantity_below: number;
    /** When it comes; of a suggestion, when it is needed. */
    day: number;
    stated: number | null;
    /** *Order on* or *start on* of a suggestion. */
    start: number;
    madeFor: string | null;
    covers: { need: Need; quantity: number; below: number }[];
    materials: Need[];
    /** For the minimum only. */
    minimum: boolean;
    ready: number;
    /** What it cannot get, at most five. Then it is never ready. */
    waitsFor: PlanItem[];
  }
  /** An item in a planning place. */
  interface Spot {
    item: PlanItem;
    place: string;
    usable: number;
    needs: Need[];
    /** The work orders that still make some of the item, into whatever place, and still need it from this one. */
    reworks: Source[];
    supplies: Source[];
    suggestions: Source[];
    stuck: Source[];
  }
  interface Material {
    item: PlanItem;
    line_number: number;
    base_quantity: number;
    waste_percent: number | null;
  }

  /** Rule 257: what comes first on one day. */
  const NEED_ORDER = { sales_order_line: 0, work_order_material: 1, suggestion: 2, minimum: 3 };
  const SUPPLY_ORDER = { purchase_order_line: 0, purchase_request_line: 1, work_order: 2, suggestion: 3 };
  /** Rule 262: they are written in one transaction. */
  const MOST_SUGGESTIONS = 50_000;
  const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  /** Documents of one kind by the number itself: P10000 comes after P9999. */
  const byNumber = (a: string, b: string) => a.length - b.length || byText(a, b);
  /** Rule 257: the turn of the needs of an item in a place. */
  const inTurn = (a: Need, b: Need) =>
    a.day - b.day || Number(a.minimum) - Number(b.minimum) || NEED_ORDER[a.kind] - NEED_ORDER[b.kind] || (a.kind === 'suggestion' ? byText : byNumber)(a.number, b.number) || a.line - b.line || byText(a.id ?? '', b.id ?? '');
  const PARTS = 1e5;
  const isLeft = ({ left, below }: Amount) => left > 0 || below > 0;
  const isLess = (a: Amount, b: Amount) => a.left < b.left || (a.left === b.left && a.below < b.below);
  const take = (from: Amount, { left, below }: Amount) => {
    from.left -= left;
    from.below -= below;
    if (from.below < 0) {
      from.below += PARTS;
      from.left -= 1;
    }
  };
  /** Takes from both what the smaller one has, and answers that. */
  const takeBoth = (a: Amount, b: Amount): Amount => {
    const { left, below } = isLess(a, b) ? a : b;
    take(a, { left, below });
    take(b, { left, below });
    return { left, below };
  };
  /** Both together, less `without`, which is whole. */
  const together = (a: Amount, b: Amount, without = 0): Amount => {
    const below = a.below + b.below;
    return { left: a.left + b.left - without + Math.floor(below / PARTS), below: below % PARTS };
  };
  const sum = <T>(list: T[], of: (one: T) => number) => list.reduce((total, one) => total + of(one), 0);
  const upTo = (count: number, step: number) => count + ((step - (count % step)) % step);

  const numbers = new Map<Day, number>();
  const numberOf = (day: Day) => {
    let number = numbers.get(day);
    if (number === undefined) numbers.set(day, (number = Date.parse(day.slice(0, 10)) / 864e5));
    return number;
  };
  const statedOf = (day: Day | null) => (day == null ? null : numberOf(day));
  const dayOf = (number: number) => new Date(number * 864e5).toISOString().slice(0, 10);

  /** Rule 258: how much is ordered or made when so much is needed. */
  const raised = (needed: number, { smallest_order, in_multiples_of, decimals }: PlanItem) => {
    const enough = Math.max(needed, smallest_order ?? 0);
    return upTo(in_multiples_of ? upTo(enough, in_multiples_of) : enough, 10 ** (5 - decimals));
  };
  /** The first five of these items by code, each once. */
  const firstFive = (items: PlanItem[]) => [...new Set(items)].sort((a, b) => byText(a.code, b.code) || byText(a.id, b.id)).slice(0, 5);

  return async (input, pause) => {
    let work = 0;
    /** Counts the work and says when a slice of it is done. */
    const sliceDone = (amount = 1) => {
      work += amount;
      if (!pause || work < 500) return false;
      work = 0;
      return true;
    };
    /** Sorts as `sort` does, equals in the order they had, but in slices: one item can have as many rows as a whole plan. */
    const sorted = async <T>(list: T[], compare: (a: T, b: T) => number) => {
      const AT_ONCE = 2000;
      let runs: T[][] = [];
      for (let at = 0; at < list.length; at += AT_ONCE) {
        const run = list.slice(at, at + AT_ONCE).sort(compare);
        runs.push(run);
        if (sliceDone(run.length)) await pause!();
      }
      while (runs.length > 1) {
        const longer: T[][] = [];
        for (let i = 0; i < runs.length; i += 2) {
          const [one, other = []] = runs.slice(i, i + 2);
          const both: T[] = [];
          for (let [a, b] = [0, 0]; a < one.length || b < other.length; ) {
            both.push(b === other.length || (a < one.length && compare(one[a], other[b]) <= 0) ? one[a++] : other[b++]);
            if (sliceDone()) await pause!();
          }
          longer.push(both);
        }
        runs = longer;
      }
      return runs[0] ?? [];
    };

    /**
     * Puts nodes in an order in which each comes after all those below it. Those that are below themselves come together, as one group with `ring`.
     * (Tarjan's strongly connected components, without recursion: a chain can be longer than the stack of the sandbox is deep.)
     */
    const bottomUp = async <T>(nodes: T[], below: (node: T) => T[]) => {
      const groups: { members: T[]; ring: boolean }[] = [];
      const seen = new Map<T, { order: number; lowest: number; waiting: boolean }>();
      const waiting: T[] = [];
      const enter = (node: T) => {
        const mark = { order: seen.size, lowest: seen.size, waiting: true };
        seen.set(node, mark);
        waiting.push(node);
        return { node, mark, next: below(node), at: 0 };
      };
      for (const root of nodes) {
        if (seen.has(root)) continue;
        const path = [enter(root)];
        while (path.length) {
          const here = path[path.length - 1];
          if (here.at < here.next.length) {
            const node = here.next[here.at++];
            const mark = seen.get(node);
            if (!mark) path.push(enter(node));
            else if (mark.waiting) here.mark.lowest = Math.min(here.mark.lowest, mark.order);
            continue;
          }
          path.pop();
          if (path.length) path[path.length - 1].mark.lowest = Math.min(path[path.length - 1].mark.lowest, here.mark.lowest);
          if (here.mark.lowest === here.mark.order) {
            const members = waiting.splice(waiting.lastIndexOf(here.node));
            for (const member of members) seen.get(member)!.waiting = false;
            groups.push({ members, ring: members.length > 1 || here.next.includes(here.node) });
          }
          if (sliceDone(1 + here.next.length)) await pause!();
        }
      }
      return groups;
    };

    // 1. Rule 252: the place of every warehouse that is planned.
    const { settings } = input;
    const today = numberOf(input.today);
    const warehouses = new Map(input.warehouses.map((warehouse) => [warehouse.id, warehouse]));
    const placeOf = (id: string | null) => {
      const warehouse = id == null ? undefined : warehouses.get(id);
      if (!warehouse) return undefined;
      let place: string | null = settings.main_warehouse;
      if (warehouse.id !== place) {
        if (warehouse.planned === 'not_at_all') return undefined;
        if (warehouse.planned === 'by_itself') place = warehouse.id;
        if (warehouse.planned === 'with_another') place = warehouse.planned_with;
      }
      const named = place == null ? undefined : warehouses.get(place);
      return named?.active && (named.id === settings.main_warehouse || named.planned === 'by_itself') ? named.id : undefined;
    };
    const places = new Map(input.warehouses.map(({ id }) => [id, placeOf(id)]));

    // Rule 260: which items can be planned, and in which order.
    const items = [...input.items].sort((a, b) => byText(a.code, b.code) || byText(a.id, b.id));
    const itemOf = new Map(items.map((item) => [item.id, item]));
    const billOf = new Map(input.bills.map((bill) => [bill.item, bill]));
    const materialsOf = new Map<string, Material[]>([...billOf.values()].map(({ id }) => [id, []]));
    for (const { bill, line_number, item: id, base_quantity, waste_percent } of input.bill_lines) {
      const item = itemOf.get(id);
      if (item) materialsOf.get(bill)?.push({ item, line_number, base_quantity: fromWhole(base_quantity), waste_percent });
      if (sliceDone()) await pause!();
    }
    for (const materials of materialsOf.values()) materials.sort((a, b) => a.line_number - b.line_number);
    const onBill = (item: PlanItem) => materialsOf.get(billOf.get(item.id)?.id ?? '') ?? [];
    /** Nothing for an item that we buy, whatever bill it has. */
    const madeFrom = (item: PlanItem) => (item.get_it_by === 'making' ? onBill(item) : []);
    const levels = await bottomUp(items, (item) => madeFrom(item).map((material) => material.item));
    const reasons = new Map<string, PlanProblem['reason']>();
    /** *Days through all levels*. */
    const daysThrough = new Map<string, number>();
    for (const { members, ring } of levels)
      for (const item of members) {
        const bill = billOf.get(item.id);
        const reason = !item.active
          ? 'inactive'
          : ring
            ? 'made_from_itself'
            : item.get_it_by === 'making' && !bill
              ? 'no_active_bill'
              : item.get_it_by === 'making' && bill!.base_unit !== item.base_unit
                ? 'other_base_unit'
                : undefined;
        if (reason) reasons.set(item.id, reason);
        const below = reason ? 0 : madeFrom(item).reduce((most, material) => Math.max(most, daysThrough.get(material.item.id)!), 0);
        daysThrough.set(item.id, item.days_to_get_it + below);
      }

    const spots = new Map<string, Map<string, Spot>>(items.map(({ id }) => [id, new Map()]));
    /** Undefined for an item or a warehouse that is not planned. */
    const spotOf = (item: string, place: string | undefined) => {
      const ofItem = spots.get(item);
      if (!ofItem || place === undefined) return undefined;
      let spot = ofItem.get(place);
      if (!spot) ofItem.set(place, (spot = { item: itemOf.get(item)!, place, usable: 0, needs: [], reworks: [], supplies: [], suggestions: [], stuck: [] }));
      return spot;
    };
    const spotIn = (item: string, warehouse: string | null) => spotOf(item, warehouse == null ? undefined : places.get(warehouse));

    // Rule 254. What is reserved is no need any more, but it says when its line is served.
    const addNeed = (spot: Spot, need: Pick<Need, 'kind' | 'id' | 'number' | 'line' | 'quantity' | 'stated'> & { reserved?: number; day?: number; by?: Source; minimum?: boolean }) => {
      const reserved = Math.min(need.reserved ?? 0, need.quantity);
      const added: Need = { minimum: false, ...need, item: spot.item, reserved, left: need.quantity - reserved, below: 0, day: Math.max(need.day ?? need.stated ?? today, today), from: [] };
      spot.needs.push(added);
      need.by?.materials.push(added);
    };
    for (const line of input.sales_order_lines) {
      const spot = line.open > 0 && spotIn(line.item, line.warehouse);
      const stated = statedOf(line.promised_on ?? line.wanted_on);
      if (spot) addNeed(spot, { kind: 'sales_order_line', id: line.id, number: line.order_number, line: line.line_number, quantity: line.open, reserved: line.reserved, stated });
      if (sliceDone()) await pause!();
    }
    const minimums = new Map<Spot, number>();
    for (const { item, warehouse, minimum } of input.minimums) {
      const spot = minimum > 0 && warehouses.get(warehouse)?.active && spotIn(item, warehouse);
      if (spot) minimums.set(spot, (minimums.get(spot) ?? 0) + minimum);
    }
    for (const [spot, quantity] of minimums)
      addNeed(spot, { kind: 'minimum', id: null, number: '', line: 0, quantity, stated: null, day: today + daysThrough.get(spot.item.id)!, minimum: true });

    // Rule 255.
    for (const { item, warehouse, usable } of input.stock) {
      const spot = usable > 0 && spotIn(item, warehouse);
      if (spot) spot.usable += usable;
      if (sliceDone()) await pause!();
    }
    const newSource = (spot: Spot, source: Pick<Source, 'about' | 'id' | 'number' | 'line' | 'quantity' | 'stated'> & Partial<Source>): Source => ({
      item: spot.item,
      place: spot.place,
      draft: false,
      unacted: false,
      quantity_below: 0,
      left: source.quantity,
      below: source.quantity_below ?? 0,
      day: Math.max(source.stated ?? today + spot.item.days_to_get_it, today),
      start: today,
      madeFor: null,
      covers: [],
      materials: [],
      minimum: false,
      ready: 0,
      waitsFor: [],
      ...source,
    });
    /** By request line: its place, the supply it is, and what of it no draft has taken yet. */
    const requested = new Map<string, Amount & { spot: Spot; supply: Source }>();
    for (const line of input.purchase_request_lines) {
      const { id, line_number, quantity, below = 0, submitted } = line;
      const spot = isLeft({ left: quantity, below }) && spotIn(line.item, line.warehouse);
      if (spot) {
        const stated = statedOf(line.needed_by) ?? numberOf(line.entered_on) + spot.item.days_to_get_it;
        const madeFor = line.for_sales_order_line ?? line.for_material;
        const supply = newSource(spot, { about: 'purchase_request_line', id, number: line.request_number, line: line_number, quantity, quantity_below: below, stated, draft: !submitted, unacted: true, madeFor });
        spot.supplies.push(supply);
        requested.set(id, { spot, supply, left: quantity, below });
      }
      if (sliceDone()) await pause!();
    }
    const orderLines = input.purchase_order_lines.map((line) => ({ ...line, spot: spotIn(line.item, line.warehouse), asked: line.confirmed ? undefined : requested.get(line.request_line ?? '') }));
    orderLines.sort((a, b) => byNumber(a.order_number, b.order_number) || a.line_number - b.line_number || byText(a.id, b.id));
    // Of what was asked for, this much goes elsewhere and is no longer to come here. A draft of another item takes nothing, and one without a warehouse does not say yet where it goes.
    for (const { item, warehouse, spot, asked, quantity, below = 0 } of orderLines)
      if (asked && item === asked.spot.item.id && warehouse !== null && spot !== asked.spot) {
        takeBoth(asked, { left: quantity, below });
        asked.supply.quantity = asked.supply.left = asked.left;
        asked.supply.quantity_below = asked.supply.below = asked.below;
      }
    for (const line of orderLines) {
      const { id, line_number, confirmed, spot, asked } = line;
      const beyond = { left: line.quantity, below: line.below ?? 0 };
      const counts = isLeft(beyond);
      if (asked && spot === asked.spot) takeBoth(asked, beyond);
      const { left: quantity, below: quantity_below } = beyond;
      if (spot && counts) {
        const ordered = numberOf(line.order_date);
        const from = confirmed ? (ordered > today ? ordered : null) : numberOf(line.entered_on);
        const stated = statedOf(line.expected_on) ?? (from === null ? null : from + spot.item.days_to_get_it);
        const madeFor = line.for_sales_order_line ?? line.for_material;
        spot.supplies.push(newSource(spot, { about: 'purchase_order_line', id, number: line.order_number, line: line_number, quantity, quantity_below, stated, draft: !confirmed, unacted: !confirmed, madeFor }));
      }
      if (sliceDone()) await pause!();
    }
    const workOrders = new Map<string, { needed: number | null; number: string; warehouse: string | null; source?: Source }>();
    for (const order of input.work_orders) {
      const { id, order_number: number, released, quantity, product_warehouse: warehouse, product_days } = order;
      const [start, due] = [statedOf(order.start_on), statedOf(order.due_on)];
      const spot = spotIn(order.product, warehouse);
      let source: Source | undefined;
      if (spot) {
        const from = start ?? (released ? null : numberOf(order.entered_on));
        const stated = due ?? (from === null ? null : from + spot.item.days_to_get_it);
        const madeFor = order.for_sales_order_line ?? order.for_material;
        source = newSource(spot, { about: 'work_order', id, number, line: 0, quantity, stated, draft: !released, unacted: !released && quantity > 0, madeFor });
        spot.supplies.push(source);
      }
      workOrders.set(id, { needed: start ?? (due === null ? null : due - product_days), number, warehouse, source });
      if (sliceDone()) await pause!();
    }
    for (const material of input.work_order_materials) {
      const order = material.quantity > 0 && workOrders.get(material.work_order);
      const spot = order && spotIn(material.item, material.warehouse ?? order.warehouse);
      const { id, line_number: line, quantity, reserved } = material;
      if (spot && order.source?.item === spot.item && order.source.quantity > 0) spot.reworks.push(order.source);
      if (spot) addNeed(spot, { kind: 'work_order_material', id, number: order.number, line, quantity, reserved, stated: order.needed, by: order.source });
      if (sliceDone()) await pause!();
    }

    // 2. From the products down.
    const only = input.only && new Set(input.only);
    /** What the materials of a suggestion need: rule 105, in the place itself. Returns how much work it was. */
    const addMaterials = (source: Source) => {
      const materials = madeFrom(source.item);
      const order = { quantity: fromWhole(source.quantity), bill_makes: fromWhole(billOf.get(source.item.id)?.makes ?? 0) };
      // It would have to start before today: then it starts today, and tomorrow if nobody does anything.
      const stated = source.stated === null || source.stated - source.item.days_to_get_it < today ? null : source.start;
      for (const material of materials) {
        const quantity = whole(plannedOf(material, order, material.item.decimals));
        const need = { kind: 'suggestion' as const, id: source.item.id, number: source.item.code, line: material.line_number, quantity, stated, day: source.start, by: source };
        if (quantity > 0) addNeed(spotOf(material.item.id, source.place)!, need);
      }
      return materials.length;
    };
    for (const { item, place, quantity, start_on, minimum_only } of input.standing ?? []) {
      const spot = !reasons.has(item) && spotOf(item, place);
      if (!spot) continue;
      const start = Math.max(numberOf(start_on), today);
      const standing = newSource(spot, { about: 'suggestion', id: '', number: '', line: 0, quantity, stated: null, start });
      addMaterials(standing);
      for (const need of standing.materials) need.minimum = minimum_only;
    }

    /** `coming` is what the supplies have left together, where somebody counts that. */
    const cover = (need: Need, source: Source, coming?: Amount) => {
      if (!isLeft(need) || !isLeft(source)) return;
      const covered = takeBoth(need, source);
      if (coming) take(coming, covered);
      need.from.push(source);
      source.covers.push({ need, quantity: covered.left, below: covered.below });
    };
    /**
     * Supplies in their turn, for one need after the other. `next` says for each where to go on: at itself, or further on once it has nothing left. So however many needs go through them,
     * each that is used up is passed only once or a few times.
     */
    const inLine = (supplies: Source[]) => ({ supplies, next: Array.from({ length: supplies.length + 1 }, (_, i) => i) });
    /** Covers a need from them until it is covered, leaving out `but`. */
    const coverFrom = async ({ supplies, next }: ReturnType<typeof inLine>, need: Need, coming: Amount, but: Source | null = null) => {
      const from = (at: number) => {
        while (next[at] !== at) at = next[at] = next[next[at]];
        return at;
      };
      for (let at = from(0); isLeft(need) && at < supplies.length; at = from(at + 1)) {
        if (supplies[at] !== but) cover(need, supplies[at], coming);
        if (!isLeft(supplies[at])) next[at] = at + 1;
        if (sliceDone()) await pause!();
      }
    };
    /** Rule 257: the work orders that could come to wait for one that makes the item into this place, directly or through others. */
    const waitingFor = (item: PlanItem, place: string) => {
      const waiting = new Set<Source>();
      const reached = new Set([place]);
      for (const at of reached)
        for (const order of spots.get(item.id)!.get(at)?.reworks ?? []) {
          waiting.add(order);
          reached.add(order.place);
        }
      return waiting;
    };
    let suggested = 0;
    /** `waiting` is kept for all places of the item: `waitingFor` by the place that a work order makes it into. */
    const plan = async (spot: Spot, waiting: Map<string, Set<Source>>) => {
      const { item, suggestions } = spot;
      // Rule 257, with what is needed for a minimum further up among those of the minimum. A sort keeps the order of equals: suggestions of one item come in
      // the order in which they were made.
      const needs = (spot.needs = await sorted(spot.needs, inTurn));
      const supplies = (spot.supplies = await sorted(
        spot.supplies,
        (a, b) =>
          a.day - b.day || Number(a.draft) - Number(b.draft) || SUPPLY_ORDER[a.about] - SUPPLY_ORDER[b.about] || byNumber(a.number, b.number) || a.line - b.line || byText(a.id, b.id),
      ));
      // Rule 254: what is reserved beyond what is there covers nothing, the latest first.
      const stock: Amount = { left: spot.usable - sum(needs, ({ reserved }) => reserved), below: 0 };
      for (let i = needs.length - 1; stock.left < 0 && i >= 0; i--) {
        const missing = Math.min(needs[i].reserved, -stock.left);
        needs[i].reserved -= missing;
        needs[i].left += missing;
        stock.left += missing;
      }
      // Rule 256.
      if (supplies.some(({ madeFor }) => madeFor !== null)) {
        const named = new Map(needs.filter(({ kind }) => kind === 'sales_order_line' || kind === 'work_order_material').map((need) => [need.id, need]));
        for (const supply of supplies) {
          const need = supply.madeFor === null ? undefined : named.get(supply.madeFor);
          if (need) cover(need, supply);
        }
      }
      const all = inLine(supplies);
      /** What all of them have left. */
      const parts = sum(supplies, ({ below }) => below);
      const coming: Amount = { left: sum(supplies, ({ left }) => left) + Math.floor(parts / PARTS), below: parts % PARTS };
      /** For the rework that makes the item into one place: what cannot come to wait for it, and what can. */
      const divided = new Map<string, ReturnType<typeof inLine>[]>();
      for (const [i, need] of needs.entries()) {
        if (sliceDone()) await pause!();
        // Rework: nothing is made from itself while enough else is there. If there is not, its order takes from itself first and leaves the rest to others.
        // What could come to wait for it comes after everything else, also when the two make the item into different places.
        // Nothing can wait for one that has nothing left to make.
        const rework = isLeft(need) && need.by?.about === 'work_order' && need.by.item === item && need.by.quantity > 0 ? need.by : null;
        const own = rework?.place === spot.place ? rework : null;
        if (own && isLess(together(stock, coming, own.left), need)) cover(need, own, coming);
        takeBoth(stock, need);
        if (rework && isLeft(need)) {
          let parts = divided.get(rework.place);
          if (!parts) {
            let atLast = waiting.get(rework.place);
            if (!atLast) waiting.set(rework.place, (atLast = waitingFor(item, rework.place)));
            divided.set(rework.place, (parts = [false, true].map((last) => inLine(supplies.filter((supply) => atLast.has(supply) === last)))));
          }
          for (const part of parts) await coverFrom(part, need, coming, own);
        }
        await coverFrom(all, need, coming);
        if (!isLeft(need) || reasons.has(item.id)) continue;
        // Rule 258: what the last suggestion has too much, and then a new one.
        const last = suggestions[suggestions.length - 1];
        if (last) cover(need, last);
        if (!isLeft(need)) continue;
        const { day, stated } = need;
        const until = Math.max(day, today + item.days_to_get_it) + item.days_together;
        let [needed, below] = [0, 0];
        for (let j = i; j < needs.length && needs[j].day <= until; j++) {
          needed += needs[j].left;
          below += needs[j].below;
        }
        const start = Math.max(day - item.days_to_get_it, today);
        const line = suggestions.length;
        if (++suggested > MOST_SUGGESTIONS) return;
        const opened = newSource(spot, { about: 'suggestion', id: '', number: '', line, quantity: raised(needed + Math.ceil(below / PARTS), item), day, stated, start });
        suggestions.push(opened);
        cover(need, opened);
      }
    };
    // Rule 260. Beside the bills the work orders decide too, as far as the bills leave a choice: whether one is there for the minimum only has to be known before its
    // materials are planned. Those that need each other in a ring stay in the order of the bills.
    const byBills = new Map(levels.flatMap(({ members }) => members).map((item, i) => [item, i]));
    const usedFor = new Map<string, PlanItem[]>();
    for (const { source } of workOrders.values()) {
      if (!source?.materials.length) continue;
      const used = usedFor.get(source.item.id) ?? [];
      usedFor.set(source.item.id, used);
      for (const { item } of source.materials) used.push(item);
    }
    const order = !usedFor.size
      ? levels.flatMap(({ members }) => members)
      : (await bottomUp(items, (item) => [...madeFrom(item).map((material) => material.item), ...(usedFor.get(item.id) ?? [])])).flatMap(({ members }) =>
          members.sort((a, b) => byBills.get(a)! - byBills.get(b)!),
        );
    for (const item of order.reverse()) {
      if (only && !only.has(item.id)) continue;
      const waiting = new Map<string, Set<Source>>();
      for (const spot of spots.get(item.id)!.values()) {
        await plan(spot, waiting);
        if (suggested > MOST_SUGGESTIONS) return { refused: ['too_many_suggestions', { most: String(MOST_SUGGESTIONS) }] };
        let done = spot.needs.length + spot.supplies.length;
        // Rule 264: an item is planned alone. What is made from it needs what the open suggestions say (`standing`), also when it is planned beside it.
        if (!only) for (const suggestion of spot.suggestions) done += addMaterials(suggestion);
        // Rule 254: what is there for the minimum only passes the mark down.
        for (const source of [...spot.supplies, ...spot.suggestions]) {
          source.minimum = source.covers.length > 0 && source.covers.every(({ need }) => need.minimum);
          if (source.minimum) for (const need of source.materials) need.minimum = need.item !== item;
        }
        if (sliceDone(1 + done)) await pause!();
      }
    }
    const planned = items.flatMap(({ id }) => (only && !only.has(id) ? [] : [...spots.get(id)!.values()].sort((a, b) => byText(a.place, b.place))));

    const sources = planned.flatMap(({ supplies, suggestions }) => [...supplies, ...suggestions]);

    // 3. Rule 259, from the bottom up.
    /** When a need is served, or what it waits for. */
    const servedOf = ({ item, left, below, from }: Need) => ({
      on: from.reduce((latest, { ready }) => Math.max(latest, ready), today),
      waitsFor: [...(isLeft({ left, below }) ? [item] : []), ...from.flatMap(({ waitsFor }) => waitsFor)],
    });
    for (const { members, ring } of await bottomUp(sources, ({ materials }) => materials.flatMap(({ from }) => from))) {
      // A ring goes through a work order that needs its own product, itself or through others: suggestions alone make none, because bills that do are not planned.
      const waitsFor: PlanItem[] = [];
      if (ring) {
        // Rule 260: *could not be planned* names the first item of the ring by code, with all of its work orders. It is what they wait for.
        const [first] = [...members].sort((a, b) => byText(a.item.code, b.item.code) || byText(a.place, b.place));
        // One by one, here and below: a call takes 65,534 arguments at most in the sandbox, and there can be more work orders than that.
        const { stuck } = spotOf(first.item.id, first.place)!;
        for (const source of members) if (source.about === 'work_order') stuck.push(source);
        waitsFor.push(first.item);
      }
      for (const source of members) {
        let late = 0;
        for (const need of source.materials) {
          const served = servedOf(need);
          late = Math.max(late, served.on - need.day);
          for (const waited of served.waitsFor) waitsFor.push(waited);
        }
        source.ready = (source.about === 'suggestion' ? source.start + source.item.days_to_get_it : source.day) + late;
      }
      const first = firstFive(waitsFor);
      for (const source of members) source.waitsFor = first;
      if (sliceDone(members.length)) await pause!();
    }

    // 4. The answer.
    const answer: Plan = { suggestions: [], messages: [], lateLines: [], items: [] };
    const idsOf = (list: PlanItem[]) => list.map(({ id }) => id);
    const late: { need: Need; line: PlanLateLine }[] = [];
    /** Rule 261. */
    const messagesAbout = (supply: Source) => {
      const { about, id, item, place, quantity, quantity_below, day, stated, covers } = supply;
      /** A day that has passed counts as today, but a message names it as it is. */
      const own = (one: Need | Source) => one.stated ?? one.day;
      const add = (kind: PlanMessage['kind'], wanted: { on?: number; stated?: number | null; quantity?: number }) =>
        answer.messages.push({
          kind,
          about: about as PlanMessage['about'],
          id,
          item: item.id,
          place,
          quantity: rounded(quantity, quantity_below),
          day: dayOf(own(supply)),
          wanted_on: wanted.on === undefined ? null : dayOf(wanted.on),
          wanted_quantity: wanted.quantity ?? null,
          rests_on: { day: stated === null ? null : dayOf(stated), wanted_on: wanted.stated == null ? null : dayOf(wanted.stated) },
        });
      // Not simply the first that it was given to: that is the one it was ordered for.
      let first: Need | undefined;
      for (const { need } of covers) if (!need.minimum && (!first || inTurn(need, first) < 0)) first = need;
      const tooEarly = settings.too_early_days !== null && !covers.some(({ need }) => need.minimum);
      if (first && first.day < day) add('needed_earlier', { on: own(first), stated: first.stated });
      else if (first && tooEarly && first.day > day + settings.too_early_days!) add('too_early', { on: own(first), stated: first.stated });
      const covered = sum(covers, (one) => one.quantity) + Math.ceil(sum(covers, (one) => one.below) / PARTS);
      if (isLeft({ left: quantity, below: quantity_below }) && !covered) add('not_needed', {});
      else if (covered) {
        const enough = raised(covered, item);
        const all = BigInt(quantity) * BigInt(PARTS) + BigInt(quantity_below);
        if ((all - BigInt(enough) * BigInt(PARTS)) * BigInt(whole(100)) > BigInt(whole(settings.less_needed_percent)) * all) add('less_needed', { quantity: enough });
      }
      if (supply.unacted) {
        const last = first && own(first) > own(supply) ? first : supply;
        const on = own(last) - item.days_to_get_it;
        if (on < today) add('still_a_draft', { on, stated: last.stated === null ? null : on });
      }
    };
    /** Rule 260: with an item that could not be planned those of its active bill, because their plan misses what it would need. */
    const missing = new Map<string, PlanItem[]>();
    for (const item of items)
      if (reasons.has(item.id)) for (const { id } of new Set(onBill(item).map((material) => material.item))) missing.set(id, [...(missing.get(id) ?? []), item]);

    for (const item of items) {
      if (only && !only.has(item.id)) continue;
      const problems: PlanProblem[] = [];
      const problem = (reason: PlanProblem['reason'], list: string[] = [], work_orders: string[] = []) => ({ reason, items: list, work_orders });
      const reason = reasons.get(item.id);
      if (reason) problems.push(problem(reason));
      if (missing.has(item.id)) problems.push(problem('misses_need_of', idsOf(missing.get(item.id)!)));
      const own = spots.get(item.id)!;
      if (problems.length && !own.size) spotOf(item.id, settings.main_warehouse);
      for (const spot of [...own.values()].sort((a, b) => byText(a.place, b.place))) {
        const { place, needs, supplies, suggestions, stuck } = spot;
        for (const { quantity, day, start, ready, minimum, waitsFor, covers } of suggestions) {
          const waits = waitsFor.length > 0;
          answer.suggestions.push({
            item: item.id,
            place,
            kind: item.get_it_by === 'making' ? 'make' : 'order',
            quantity,
            needed_on: dayOf(day),
            start_on: dayOf(start),
            ready_on: waits ? null : dayOf(ready),
            late_by: waits || minimum || ready <= day ? null : ready - day,
            minimum_only: minimum,
            // What opened it is the first that it covers.
            opened_by_minimum: covers[0].need.minimum && covers[0].need.kind !== 'work_order_material',
            waits_for: idsOf(waitsFor),
            needs: covers.slice(0, 5).map(({ need, quantity, below }) => ({ kind: need.kind, id: need.id, quantity: rounded(quantity, below), day: dayOf(need.day) })),
            more_needs: Math.max(0, covers.length - 5),
          });
        }
        for (const supply of only ? [] : supplies) {
          messagesAbout(supply);
          if (sliceDone()) await pause!();
        }
        for (const need of only ? [] : needs) {
          if (sliceDone()) await pause!();
          if (need.kind !== 'sales_order_line') continue;
          const { on, waitsFor } = servedOf(need);
          const day = need.stated ?? today;
          if (!waitsFor.length && on <= day) continue;
          const possible_on = waitsFor.length ? null : dayOf(on);
          late.push({ need, line: { sales_order_line: need.id!, item: item.id, place, quantity: need.quantity, day: dayOf(day), possible_on, waits_for: idsOf(firstFive(waitsFor)) } });
        }
        const comes = supplies.map(({ about: kind, id, quantity, quantity_below: below, day }) => ({ kind, id, quantity, ...(below && { below }), day }));
        const goes = needs.map(({ kind, id, quantity, day }) => ({ kind, id, quantity: -quantity, day }));
        const rows = only && ([{ kind: 'stock', id: null, quantity: spot.usable, day: today }, ...comes, ...goes].sort((a, b) => a.day - b.day).map((row) => ({ ...row, day: dayOf(row.day) })) as PlanRow[]);
        const suggested = sum(suggestions, ({ quantity }) => quantity);
        const all = together({ left: spot.usable + suggested, below: 0 }, { left: sum(supplies, ({ quantity }) => quantity), below: sum(supplies, (one) => one.quantity_below) }, sum(needs, ({ quantity }) => quantity));
        const covered = rounded(all.left, all.below);
        const waiting = stuck.sort((a, b) => byText(a.number, b.number)).map(({ id }) => id);
        answer.items.push({
          item: item.id,
          place,
          cover: covered,
          // Not rounded by itself: below zero a half would go the other way, and the two would not differ by what is suggested.
          cover_without_suggestions: covered - suggested,
          problems: waiting.length ? [...problems, problem('waits_for_itself', [], waiting)] : problems,
          ...(rows && { rows }),
        });
        if (sliceDone(1 + suggestions.length)) await pause!();
      }
    }
    const byLine = await sorted(late, ({ need: a }, { need: b }) => byText(a.number, b.number) || a.line - b.line || byText(a.id!, b.id!));
    answer.lateLines = byLine.map(({ line }) => line);
    return answer;
  };
}
