import { COMES_AS_PIECES } from '../outside/receiving.js';
import { SET_ASIDE } from '../quality/set-aside.js';
import type { RefusalCode } from './refusals.js';

/**
 * Rule 36 of docs/stages/02/design.md: what Deliver and Receive put on drafts. The source text goes behind the posting routine, whose functions it
 * uses, and in front of the action's own source. ⛔ Never copy it by hand.
 *
 * Nothing is held meanwhile. Two people who press at the same moment get two drafts of the same goods, and posting stops the second (rule 35).
 *
 * `proposeDrafts(ids)` takes the ids of order lines, of one order or of several, and saves the drafts. It works on these in turn:
 *
 * 1. Lines whose order is not confirmed at this moment are left out.
 * 2. A line can have what is open less what drafts already hold for it. What a draft holds is what Post would make of its line today.
 * 3. Goods that are delivered also have to be there: what is reserved for the line, and its part of what is free. The lines take from that in the order
 *    of order number and line number, and what drafts hold for other lines beyond their reservations is gone before.
 *    Where some of the item waits for inspection, is held or is of a blocked batch, no more than is usable goes on the drafts, also when more is reserved (rule 218 of
 *    docs/stages/06-quality/design.md), and `aside` names it.
 * 4. One draft for each party, delivery address and warehouse. Services join the goods of their order, or wait for them.
 */
export interface Proposing {
  proposeDrafts(ids: string[]): Promise<Proposal>;
  /** Throws why no draft came out, by `refuseAll`: which of the lines wait for what, and where the goods are there, who has them. */
  refuseEmpty(proposal: Proposal, order?: string): never;
  /** What an order says about its drafts: an outcome of the action's `outcomeMessages`, and the names it fills in. */
  answerForOrder(proposal: Proposal): {
    id: string;
    drafts: string;
    outcome?: 'several' | 'not_on_hand' | 'held' | 'held_and_not_on_hand' | 'aside' | 'aside_and_not_on_hand' | 'aside_and_held' | 'aside_held_and_not_on_hand';
    /** Goods that others have, and who. */
    left_out?: string;
    held_by?: string;
    not_on_hand?: string;
    /** Goods that nobody can use now, each with the inspections, holds and batches: 'DESK @ MAIN (HG-000003)'. */
    aside?: string;
  };
  /** What a list says about each ticked line (`BulkActionResult`), by the `texts` of the action. */
  answerByLine(proposal: Proposal, ids: string[]): Promise<{ succeeded: string[]; failed: { id: string; message: string }[] }>;
}

export interface Proposal {
  /** The new drafts, in the order of party, address and warehouse, those without a warehouse last. */
  drafts: { id: string; number: string; party: string; warehouse: string; lines: number }[];
  /** Each line that is on none of them, and why. */
  leftOut: LeftOut[];
  /** Where a line got less than is open for it, and some of the goods wait for inspection, are held or are of a blocked batch. Quantities in the decimals of the item. */
  aside: { item: string; warehouse: string; waiting?: string; held?: string; blocked?: string; inspections: string; holds: string; batches: string; by: string }[];
}

/** Codes and numbers for people, but for `line`. */
export interface LeftOut {
  /** The id of the order line. */
  line: string;
  order: string;
  item: string;
  warehouse: string;
  /**
   * `drafts`: they have all that is open. `held`: the goods are there, and drafts or reservations have them. `aside`: they wait for
   * inspection, are held or are of a blocked batch. `with_goods`: a service that waits for the goods of its order. `changed`: something had the goods, and gave them back before it could be named.
   */
  why: 'not_confirmed' | 'nothing_open' | 'drafts' | 'held' | 'not_on_hand' | 'aside' | 'with_goods' | 'changed';
  /** Drafts that hold this line, and those that hold the goods for other lines beyond what these have reserved. None where something else stands in the way. */
  drafts: string[];
  /** What is reserved of the goods for other lines, and the orders of these. */
  reserved?: { quantity: string; holders: string[] };
}

/** Both sides, as the text reads them. */
const SIDES = {
  deliver: {
    order: 'erp_sales_order', of: 'sales_order', document: 'erp_delivery', field: 'delivery', number: 'delivery_number', party: 'customer', kind: 'delivery',
    fromStock: true, refusal: 'NOTHING_TO_DELIVER',
  },
  receive: {
    order: 'erp_purchase_order', of: 'purchase_order', document: 'erp_purchase_receipt', field: 'purchase_receipt', number: 'receipt_number', party: 'supplier', kind: 'receipt',
    fromStock: false, refusal: 'NOTHING_TO_RECEIVE',
  },
} satisfies Record<string, { refusal: RefusalCode; [name: string]: unknown }>;

/** What a list says about a ticked line that is on no draft, by the `why` of `LeftOut`: the `texts` of the actions for ticked lines. */
const leftOutTexts = {
  not_confirmed: { message: 'The order is not confirmed.' },
  nothing_open: { message: 'Nothing is open.' },
  drafts: { message: 'Already on these drafts: {{ drafts }}.', params: ['drafts'] },
  with_goods: { message: 'Goes with the goods of its order, and those are still open.' },
};
export const LEFT_OUT = {
  receive: leftOutTexts,
  deliver: {
    ...leftOutTexts,
    not_on_hand: { message: 'Not on hand.' },
    aside: { message: 'Waits for inspection, is held or is of a blocked batch: {{ by }}.', params: ['by'] },
    changed: { message: 'The stock has just changed. Press again.' },
    reserved: { message: 'Reserved for {{ holders }}.', params: ['holders'] },
    drafts_and_reserved: { message: 'Already on these drafts: {{ drafts }}. The rest is reserved for {{ holders }}.', params: ['drafts', 'holders'] },
  },
};

export const proposing = (side: keyof typeof SIDES) => `${SIDES[side].fromStock ? SET_ASIDE : ''}${side === 'receive' ? COMES_AS_PIECES : ''}
const SIDE = ${JSON.stringify(SIDES[side])};
const MOST_LINES = 500; // of one document: rules 10 and 33
/** By UTF-16 code unit, never by the collation of the database. */
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** Every row, in pages. */
const allOf = async (object, where, fields) => {
  const found = [];
  for (let page; !page || page.length === 2000; ) {
    const after = page ? { id: { $gt: page[page.length - 1].id } } : {};
    page = await ctx.api.object(object).find({ where: { ...where, ...after }, ...(fields ? { fields: ['id', ...fields] } : {}), orderBy: [{ field: 'id', order: 'asc' }], limit: 2000 });
    found.push(...page);
  }
  return found;
};
const add = (sums, key, quantity) => sums.set(key, (sums.get(key) || 0) + quantity);

const proposeDrafts = async (ids) => {
  const orderOf = (line) => orders.get(line[SIDE.of]);
  const picked = [...(await byId(SIDE.order + '_line', ids)).values()];
  const orders = await byId(SIDE.order, picked.map((line) => line[SIDE.of]));
  picked.sort((a, b) => compare(orderOf(a).order_number, orderOf(b).order_number) || a.line_number - b.line_number);
  const items = await byId('erp_item', picked.map((line) => line.item), ['code', 'kind', 'base_unit', 'decimals']);
  const isService = (line) => items.get(line.item).kind === 'service'${side === 'receive' ? ' && !comesAsPieces(line)' : ''};
  const units = new Map();
  for (const some of inChunks([...items.keys()], 100))
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);

  // What drafts hold of these items, by order line and by the warehouse of the draft.
  const organization_id = ctx.user.organizationId ?? ctx.session?.organizationId;
  const documents = new Map(
    (await allOf(SIDE.document, { status: 'draft', kind: SIDE.kind, ...(organization_id ? { organization_id } : {}) }, [SIDE.number, 'warehouse'])).map((row) => [row.id, row]),
  );
  const held = [];
  for (const some of inChunks([...documents.keys()], 200))
    for (const line of await allOf(SIDE.document + '_line', { [SIDE.field]: { $in: some }, item: { $in: [...items.keys()] } }, [SIDE.field, 'order_line', 'item', 'quantity', 'unit', 'line_number'])) {
      const { refusal, base_quantity } = baseQuantity(line, items.get(line.item), units.get(line.item + '|' + line.unit));
      const { warehouse, [SIDE.number]: number } = documents.get(line[SIDE.field]);
      if (!refusal && line.order_line) held.push({ order_line: line.order_line, item: line.item, warehouse, number, quantity: whole(base_quantity) });
    }
  const heldFor = new Map();
  for (const { order_line, quantity } of held) add(heldFor, order_line, quantity);

  // What is free of each item in each warehouse, and who holds the rest.
  const places = new Map();
  let aside = new Map();
  const lacking = new Set();
  if (SIDE.fromStock) {
    const wanted = picked.filter((line) => line.warehouse && !isService(line)).map(({ item, warehouse }) => ({ item, warehouse }));
    const today = orders.size ? String([...orders.values()][0].today).slice(0, 10) : '';
    const usable = await usableIn(wanted, today);
    const reserved = await reservedIn(wanted);
    for (const place of wanted.map(placeOf)) {
      const there = usable.get(place) || 0;
      places.set(place, { usable: there, free: Math.max(0, there - (reserved.get(place) || 0)), onDrafts: new Map(), beyond: 0, proposed: 0 });
    }
    aside = await setAsideIn(wanted);
    const others = await byId(SIDE.order + '_line', held.map(({ order_line }) => order_line), ['item', 'warehouse', 'reserved_quantity']);
    for (const line of [...picked, ...others.values()]) reservedFor.set(line.id, { place: placeOf(line), quantity: whole(line.reserved_quantity || 0) });
    for (const { item, warehouse, order_line, quantity } of held) hold(places.get(item + '|' + warehouse), item + '|' + warehouse, order_line, quantity);
  }

  const leftOut = [];
  const proposed = [];
  const leave = (line, why) => leftOut.push({ line, why });
  const services = [];
  for (const line of picked) {
    if (orderOf(line).status !== 'confirmed') leave(line, 'not_confirmed');
    else if (whole(line.open_quantity) <= 0) leave(line, 'nothing_open');
    else {
      const onDrafts = heldFor.get(line.id) || 0;
      const open = whole(line.open_quantity) - onDrafts;
      if (open <= 0) leave(line, 'drafts');
      else if (isService(line)) services.push({ line, quantity: open });
      else if (!SIDE.fromStock) proposed.push({ line, quantity: open });
      else {
        const place = places.get(placeOf(line));
        const reserved = reservedFor.get(line.id).quantity;
        const free = Math.max(0, place.free - (place.beyond - beyondOf(place, placeOf(line), line.id)));
        const quantity = Math.min(open, reserved + free - onDrafts, ...(aside.has(placeOf(line)) ? [place.usable - onDrafts - place.proposed] : []));
        if (aside.has(placeOf(line)) && quantity < open) lacking.add(placeOf(line));
        if (quantity > 0) {
          proposed.push({ line, quantity });
          place.proposed += quantity;
          hold(place, placeOf(line), line.id, quantity);
        } else leave(line, place.usable > 0 ? 'held' : aside.has(placeOf(line)) ? 'aside' : 'not_on_hand');
      }
    }
  }

  // One draft for each party, address and warehouse.
  const warehouses = await byId('erp_warehouse', picked.map((line) => line.warehouse), ['code']);
  const parties = await byId('erp_' + SIDE.party, [...orders.values()].map((order) => order[SIDE.party]), ['code']);
  const codeOf = (warehouse) => (warehouse ? warehouses.get(warehouse).code : '');
  const groups = new Map();
  const put = (goes, warehouse) => {
    const order = orderOf(goes.line);
    const address = order.delivery_address || '';
    const key = JSON.stringify([order[SIDE.party], address, warehouse]);
    if (!groups.has(key)) groups.set(key, { party: order[SIDE.party], address, warehouse, goes: [] });
    groups.get(key).goes.push(goes);
  };
  for (const goes of proposed) put(goes, goes.line.warehouse);
  /** The first warehouse, by its code, from which goods of an order go now. */
  const firstOf = new Map();
  for (const { line } of proposed) {
    const first = firstOf.get(orderOf(line).id);
    if (first === undefined || compare(codeOf(line.warehouse), codeOf(first)) < 0) firstOf.set(orderOf(line).id, line.warehouse);
  }
  const alone = [...new Set(services.map(({ line }) => orderOf(line).id))].filter((id) => !firstOf.has(id));
  const waiting = new Set();
  for (const some of inChunks(alone, 100)) {
    const open = await allOf(SIDE.order + '_line', { [SIDE.of]: { $in: some }, open_quantity: { $gt: 0 } }, [SIDE.of, 'item']);
    const kinds = await byId('erp_item', open.map((line) => line.item), ['kind']);
    for (const line of open) if (kinds.get(line.item).kind !== 'service') waiting.add(line[SIDE.of]);
  }
  for (const goes of services) {
    const { id } = orderOf(goes.line);
    if (waiting.has(id)) leave(goes.line, 'with_goods');
    else put(goes, firstOf.get(id) || null);
  }

  /** In the unit of the order line when that comes out exactly, else in the base unit. */
  const inUnitOfLine = ({ line, quantity }) => {
    const { base_unit } = items.get(line.item);
    const inBaseUnit = { unit: base_unit, quantity: fromWhole(quantity) };
    const unit = units.get(line.item + '|' + line.unit);
    const each = whole(line.base_units_per_unit || 0);
    if (!line.unit || line.unit === base_unit || !unit || !each || whole(unit.base_units_per_unit) !== each) return inBaseUnit;
    if (quantity === whole(line.ordered_quantity)) return { unit: line.unit, quantity: Number(line.quantity) };
    const count = BigInt(quantity) * 100000n;
    return count % BigInt(each) === 0n ? { unit: line.unit, quantity: fromWhole(Number(count / BigInt(each))) } : inBaseUnit;
  };
  const inOrder = ({ line: a }, { line: b }) => compare(orderOf(a).order_number, orderOf(b).order_number) || a.line_number - b.line_number;
  const sorted = [...groups.values()].sort((a, b) =>
    compare(parties.get(a.party).code, parties.get(b.party).code) || compare(a.address, b.address) || (a.warehouse ? 0 : 1) - (b.warehouse ? 0 : 1) || compare(codeOf(a.warehouse), codeOf(b.warehouse)));
  const drafts = [];
  if (sorted.length)
    await ctx.api.transaction(async () => {
      for (const { party, address, warehouse, goes } of sorted)
        for (const some of inChunks(goes.sort(inOrder), MOST_LINES)) {
          const draft = await ctx.api.object(SIDE.document).insert({
            [SIDE.party]: party, warehouse, last_line_number: some.length, ...(SIDE.fromStock ? { delivery_address: address || null } : {}),
          });
          // With their numbers, so that the hook of the lines, which does the same for a person, passes them by.
          const lines = some.map((one, i) => ({
            [SIDE.field]: draft.id, line_number: i + 1, order_line: one.line.id, item: one.line.item, base_unit: items.get(one.line.item).base_unit, ...inUnitOfLine(one),
          }));
          for (const page of inChunks(lines, 100)) await ctx.api.object(SIDE.document + '_line').insert(page);
          drafts.push({ id: draft.id, number: draft[SIDE.number], party: parties.get(party).code, warehouse: codeOf(warehouse), lines: some.length });
          for (const { line } of some) held.push({ order_line: line.id, item: line.item, warehouse, number: draft[SIDE.number] });
        }
    }, { require: true });

  // Who has the goods of the lines that are left out.
  const place = (line) => (line.warehouse ? placeOf(line) : '');
  const wants = new Set(leftOut.filter(({ why }) => why === 'held').map(({ line }) => place(line)));
  const reservations = new Map([...wants].map((key) => [key, []]));
  for (const some of inChunks([...new Set([...wants].map((key) => key.split('|')[0]))], 100))
    for (const line of await allOf(SIDE.order + '_line', { item: { $in: some }, reserved_quantity: { $gt: 0 } }, ['item', 'warehouse', 'reserved_quantity', SIDE.of]))
      if (reservations.has(place(line))) reservations.get(place(line)).push(line);
  const holders = await byId(SIDE.order, [...reservations.values()].flat().map((line) => line[SIDE.of]), ['order_number']);
  const byLine = new Map();
  const byPlace = new Map();
  for (const { order_line, item, warehouse, number } of held) {
    const key = item + '|' + warehouse;
    byLine.set(order_line, [...(byLine.get(order_line) || []), number]);
    if (wants.has(key) && beyondOf(places.get(key), key, order_line) > 0) byPlace.set(key, [...(byPlace.get(key) || []), number]);
  }
  const answer = leftOut.sort(inOrder).map(({ line, why }) => {
    const { code, decimals } = items.get(line.item);
    const others = why === 'held' ? reservations.get(place(line)).filter(({ id }) => id !== line.id) : [];
    const has = why === 'not_confirmed' || why === 'nothing_open' ? [] : named([...(byLine.get(line.id) || []), ...((why === 'held' && byPlace.get(place(line))) || [])]);
    return {
      line: line.id, why: why === 'held' && !has.length && !others.length ? (lacking.has(place(line)) ? 'aside' : 'changed') : why,
      order: orderOf(line).order_number, item: code, warehouse: codeOf(line.warehouse), drafts: has,
      ...(others.length ? {
        reserved: {
          quantity: inDecimals(others.reduce((sum, other) => sum + whole(other.reserved_quantity), 0), Number(decimals)),
          holders: named(others.map((other) => holders.get(other[SIDE.of]).order_number)),
        },
      } : {}),
    };
  });
  const lacks = [...lacking].map((key) => {
    const { item, warehouse } = picked.find((line) => line.warehouse && placeOf(line) === key);
    const { code, decimals } = items.get(item);
    const { waiting, held, blocked, inspections, holds, batches } = aside.get(key);
    const quantities = Object.entries({ waiting, held, blocked }).filter(([, count]) => count).map(([name, count]) => [name, inDecimals(count, Number(decimals))]);
    return {
      item: code, warehouse: codeOf(warehouse), ...Object.fromEntries(quantities),
      inspections: upToTen(inspections), holds: upToTen(holds), batches: upToTen(batches), by: numbersOfAside(aside.get(key)),
    };
  });
  return { drafts, leftOut: answer, aside: lacks };
};
/** What is reserved for an order line, and where. */
const reservedFor = new Map();
/** What the drafts from a place hold for an order line beyond what it has reserved there. */
const beyondOf = ({ onDrafts }, place, order_line) => {
  const reserved = reservedFor.get(order_line);
  return Math.max(0, (onDrafts.get(order_line) || 0) - (reserved && reserved.place === place ? reserved.quantity : 0));
};
const hold = (place, key, order_line, quantity) => {
  if (!place) return;
  place.beyond -= beyondOf(place, key, order_line);
  add(place.onDrafts, order_line, quantity);
  place.beyond += beyondOf(place, key, order_line);
};

/** Names in their order, each once. */
const named = (names) => [...new Set(names)].sort(compare);
/** As a sentence has them, and not more than a person reads. */
const listed = (names) => named(names).slice(0, 20).join(', ') + (named(names).length > 20 ? ', …' : '');
const refuseEmpty = ({ leftOut, aside }, order) => {
  const orders = order || listed(leftOut.map(({ order }) => order));
  const lines = leftOut.filter(({ why }) => why !== 'nothing_open');
  const found = [];
  const because = (...whys) => lines.filter(({ why }) => whys.includes(why));
  const late = because('not_confirmed');
  if (late.length) found.push({ reason: 'not_confirmed', params: { orders: listed(late.map(({ order }) => order)) } });
  const drafts = lines.flatMap((line) => line.drafts);
  if (drafts.length) found.push({ reason: 'drafts', params: { drafts: listed(drafts) } });
  const reserved = new Map(because('held').filter((line) => line.reserved).map((line) => [line.item + ' @ ' + line.warehouse, line]));
  for (const { item, warehouse, reserved: { quantity, holders } } of reserved.values())
    found.push({ reason: 'reserved', params: { item, warehouse, quantity, holders: listed(holders) } });
  for (const { item, warehouse, waiting, held, blocked, inspections, holds, batches } of aside) {
    if (waiting) found.push({ reason: 'waiting', params: { item, warehouse, quantity: waiting, inspections } });
    if (held) found.push({ reason: 'held', params: { item, warehouse, quantity: held, holds } });
    if (blocked) found.push({ reason: 'blocked', params: { item, warehouse, quantity: blocked, batches } });
  }
  if (because('changed').length) found.push({ reason: 'changed', params: {} });
  const missing = because('not_on_hand');
  // Where goods of the same order are missing, the services wait for these, and that is said already.
  const short = new Set(missing.map(({ order }) => order));
  const waiting = because('with_goods').filter(({ order }) => !short.has(order));
  // Alone it needs no list: the sentence that the code has for it says it all.
  if (missing.length && (found.length || waiting.length)) found.push({ reason: 'missing', params: { goods: listed(missing.map(({ item, warehouse }) => item + ' @ ' + warehouse)) } });
  if (waiting.length) found.push({ reason: 'with_goods', params: { orders: listed(waiting.map(({ order }) => order)) } });
  if (!found.length) throw { code: SIDE.refusal, reason: missing.length ? 'not_on_hand' : 'nothing_open', params: { orders } };
  refuseAll(SIDE.refusal, found, { orders }, null);
};
const answerForOrder = ({ drafts, leftOut, aside }) => {
  const goods = (lines) => listed(lines.map(({ item, warehouse }) => item + (warehouse ? ' @ ' + warehouse : '')));
  const by = (line) => [...line.drafts, ...(line.reserved ? line.reserved.holders : [])];
  const held = leftOut.filter((line) => line.why !== 'nothing_open' && by(line).length);
  const missing = leftOut.filter(({ why }) => why === 'not_on_hand').filter((line) => !held.includes(line));
  const left = held.length ? (missing.length ? 'held_and_not_on_hand' : 'held') : missing.length ? 'not_on_hand' : '';
  const outcome = !aside.length ? left || (drafts.length > 1 ? 'several' : '') : left === 'held_and_not_on_hand' ? 'aside_held_and_not_on_hand' : left ? 'aside_and_' + left : 'aside';
  return {
    id: drafts[0].id, drafts: drafts.map(({ number }) => number).join(', '),
    ...(outcome ? { outcome } : {}),
    ...(missing.length ? { not_on_hand: goods(missing) } : {}),
    ...(held.length ? { left_out: goods(held), held_by: listed(held.flatMap(by)) } : {}),
    ...(aside.length ? { aside: listed(aside.map(({ item, warehouse, by }) => item + ' @ ' + warehouse + ' (' + by + ')')) } : {}),
  };
};
const answerByLine = async ({ leftOut, aside }, ids) => {
  const left = new Set(leftOut.map(({ line }) => line));
  const said = new Map();
  const failed = [];
  for (const { line, why, item, warehouse, drafts, reserved } of leftOut) {
    const key = why === 'held' ? (drafts.length ? (reserved ? 'drafts_and_reserved' : 'drafts') : 'reserved') : why;
    const params = { ...(key.startsWith('drafts') ? { drafts: listed(drafts) } : {}), ...(key.endsWith('reserved') ? { holders: listed(reserved.holders) } : {}),
      ...(key === 'aside' ? { by: aside.find((goods) => goods.item === item && goods.warehouse === warehouse).by } : {}) };
    const same = JSON.stringify([key, params]);
    if (!said.has(same)) said.set(same, await ctx.text(key, params));
    failed.push({ id: line, message: said.get(same) });
  }
  return { succeeded: ids.filter((id) => !left.has(id)), failed };
};
`;
