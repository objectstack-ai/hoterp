/** Random purchase requests and what is ordered from them: the part of `story.ts` that part 2B of stage 2 adds. */
import type { Answer, Day, Item, MovementLine, Model, Order, Partner, PurchaseRequest, RequestLine } from './model';
import type { PermissionSet } from './roles';
import type { RequestRef } from './stock';
import type { TradeStep } from './trade-story';

/** Who asks and who decides, each with one set. A request belongs to the person who wrote it. */
export const ASKERS = { 'employee 1': 'employee', 'employee 2': 'employee', sales: 'sales', clerk: 'clerk', buyer: 'purchasing' } as const satisfies Record<string, PermissionSet>;
export type Asker = keyof typeof ASKERS;

export type RequestStep =
  | { do: 'save request'; request: PurchaseRequest; by: Asker }
  | { do: 'delete request' | 'submit' | 'withdraw' | 'close request'; request: string; by: Asker }
  | { do: 'reject'; request: string; reason: string; by: Asker }
  | { do: 'set request line'; line: RequestRef; item?: string; warehouse?: string; by: Asker }
  /**
   * Order on ticked lines of requests. The drafts are known as `as-1`, `as-2` and so on, as those of Order on reorder levels. `warehouse` is
   * the *warehouse for lines without one*, now and then an inactive one: only a story with `warehouseForLines` has it.
   */
  | { do: 'order requested'; lines: RequestRef[]; as: string; supplier?: string; warehouse?: string; by: Asker }
  /** Each makes the one draft request `as`, or none. */
  | { do: 'request low'; levels: { item: string; warehouse: string }[]; as: string; by: Asker }
  | { do: 'request missing'; order: string; as: string; by: Asker }
  /** An order to a supplier written by hand for lines of requests. */
  | { do: 'save order for requests'; order: Order & { date: Day }; by: Asker };

const STEPS = new Set<string>([
  'save request', 'delete request', 'submit', 'withdraw', 'close request', 'reject', 'set request line', 'order requested', 'request low', 'request missing',
  'save order for requests',
] satisfies RequestStep['do'][]);
export const isRequest = <T extends { do: string }>(step: T | RequestStep): step is RequestStep => STEPS.has(step.do);

export function playRequest(model: Model, step: RequestStep): Answer {
  const by: PermissionSet[] = [ASKERS[step.by]];
  const person = { by, who: step.by };
  switch (step.do) {
    case 'save request': return model.saveRequest(step.request, person);
    case 'delete request': return model.deleteRequest(step.request, person);
    case 'submit': return model.submit(step.request, person);
    case 'withdraw': return model.withdraw(step.request, person);
    case 'close request': return model.closeRequest(step.request, by);
    case 'reject': return model.reject(step.request, step.reason, by);
    case 'set request line': {
      const { item, warehouse } = step;
      return model.setRequestLine(step.line, { ...(item ? { item } : {}), ...(warehouse ? { warehouse } : {}) }, by);
    }
    case 'order requested': return model.orderRequested(step.lines, step.as, { supplier: step.supplier, warehouse: step.warehouse, by });
    case 'request low': return model.requestLow(step.levels, step.as, person);
    case 'request missing': return model.requestMissing(step.order, step.as, person);
    case 'save order for requests': return model.saveOrder(step.order, by);
  }
}

/** What `story()` lends to the tellers below. */
export interface RequestTools {
  model: Model;
  tell: (step: RequestStep | TradeStep) => Answer;
  between: (from: number, to: number) => number;
  chance: (share: number) => boolean;
  pick: <T>(list: readonly T[]) => T;
  slip: (share: number) => boolean;
  newId: (letter: string) => string;
  today: () => Day;
  addDays: (day: Day, days: number) => Day;
  partOf: (item: string, most: number) => Pick<MovementLine, 'quantity' | 'unit'>;
  items: (Item & { units?: Record<string, string> })[];
  warehouses: string[];
  levels: { item: string; warehouse: string }[];
  /** The active ones. */
  suppliers: Partner[];
  /** With `warehouseForLines` only: a warehouse that is inactive, for the refusals. */
  inactiveWarehouse?: string;
}

export function requestTellers(tools: RequestTools): [weight: number, teller: () => void][] {
  const { model, tell, between, chance, pick, slip, newId, today, addDays, partOf, items, warehouses, levels, suppliers, inactiveWarehouse } = tools;
  type Shown = ReturnType<Model['request']>;
  const requests = (...statuses: Shown['status'][]) => model.requests().map((id) => model.request(id)).filter(({ status }) => statuses.length === 0 || statuses.includes(status));
  const asker = (): Asker => pick(['employee 1', 'employee 1', 'employee 2', 'sales', 'clerk', 'buyer']);
  const decider = (): Asker => (slip(0.04) ? pick(['employee 1', 'sales', 'clerk']) : 'buyer');
  /** Those that Production has written from a work order are told in `making-story.ts`. */
  const isTheirs = ({ writer }: Shown) => writer in ASKERS;
  const writerOf = ({ writer }: Shown): Asker => (slip(0.04) ? asker() : writer as Asker);
  const someOf = <T>(list: T[], most: number) => {
    const left = [...list];
    return Array.from({ length: Math.min(left.length, between(1, most)) }, () => left.splice(between(0, left.length - 1), 1)[0]);
  };
  /** The levels that are ticked, in the order in which the app puts them on a draft. */
  const levelsOf = (list: typeof levels) => someOf(list, 2).sort((a, b) => (a.item + a.warehouse < b.item + b.warehouse ? -1 : 1));
  const isService = (code: string) => items.find((item) => item.code === code)!.kind === 'service';

  const newLine = (): RequestLine => {
    const item = pick(items);
    const more = chance(0.3) ? { neededBy: addDays(today(), between(0, 20)) } : {};
    // Something that is not in the item list yet: Purchasing says later which item it is.
    if (chance(0.12)) return { description: 'As in the picture', quantity: String(between(1, 9)), warehouse: chance(0.6) ? pick(warehouses) : undefined, ...more };
    return { item: item.code, ...partOf(item.code, 60 * 10 ** item.decimals), warehouse: item.kind === 'service' || chance(0.08) ? undefined : pick(warehouses), ...more };
  };
  const spoil = (line: RequestLine): RequestLine => pick([
    { ...line, quantity: '0' },
    // What a line without an item may have for a unit is no rule of the design.
    line.item ? { ...line, unit: 'barrel' } : { ...line, quantity: '0' },
    { ...line, item: undefined, description: undefined },
    { ...line, quantity: '-1' },
  ]);

  const tellRequest = () => {
    const id = newId('R');
    const by = asker();
    const lines = Array.from({ length: between(1, 4) }, newLine);
    if (slip(0.15)) lines[0] = spoil(lines[0]);
    if (tell({ do: 'save request', request: { id, lines }, by }).ok && chance(0.85)) tell({ do: 'submit', request: id, by });
  };
  const tellDraft = () => {
    const drafts = requests('draft').filter(isTheirs);
    if (drafts.length === 0) return;
    const draft = pick(drafts);
    const by = writerOf(draft);
    if (chance(0.15)) return void tell({ do: 'delete request', request: draft.id, by });
    if (chance(0.5)) {
      const kept = draft.lines.map(({ line, item, description, quantity, unit, warehouse, neededBy, for: link }): RequestLine => ({
        line, item: item ?? undefined, description: description ?? undefined, quantity, unit: unit ?? undefined, warehouse: warehouse ?? undefined,
        neededBy: neededBy ?? undefined, for: link ?? undefined,
      }));
      const lines = chance(0.5) ? [...kept, newLine()] : kept.length > 1 ? kept.slice(1) : kept.map((line) => ({ ...line, quantity: String(between(1, 20)) }));
      tell({ do: 'save request', request: { id: draft.id, lines }, by });
    }
    tell({ do: 'submit', request: draft.id, by });
  };
  const tellDecision = () => {
    const submitted = requests('submitted', ...(slip(0.05) ? ['closed', 'rejected', 'draft'] as const : []));
    if (submitted.length === 0) return;
    const request = pick(submitted);
    const what = between(1, 10);
    if (what <= 4 && isTheirs(request)) tell({ do: 'withdraw', request: request.id, by: writerOf(request) });
    else if (what <= 6) tell({ do: 'reject', request: request.id, reason: slip(0.3) ? '' : 'We have some', by: decider() });
    else {
      // Now and then one that a draft order names: Confirm refuses that order then.
      const drafts = model.orders().map((id) => model.order(id)).filter(({ status, revision }) => status === 'draft' && revision === 0);
      const named = drafts.flatMap(({ id, lines }) => lines.flatMap((line) => (line.request ? [{ order: id, request: line.request.request }] : [])))
        .filter((one) => submitted.some(({ id, status }) => id === one.request && status === 'submitted'));
      if (named.length === 0 || !slip(0.4)) return void tell({ do: 'close request', request: request.id, by: decider() });
      const { order, request: wanted } = pick(named);
      if (tell({ do: 'close request', request: wanted, by: decider() }).ok) tell({ do: 'confirm', order, by: 'purchasing' });
    }
  };
  const tellSetting = () => {
    const open = requests('submitted').flatMap(({ id, lines }) => lines.map((line) => ({ id, line })));
    if (open.length === 0) return;
    const blank = open.filter(({ line }) => line.item === null || (line.warehouse === null && !isService(line.item)));
    const { id, line } = pick(blank.length > 0 && chance(0.8) ? blank : open);
    const pieces = items.filter((item) => item.kind !== 'service');
    const item = line.item === null || chance(0.2) ? { item: pick(pieces).code } : {};
    tell({ do: 'set request line', line: { request: id, line: line.line }, ...item, ...(chance(0.7) ? { warehouse: pick(warehouses) } : {}), by: decider() });
  };

  const waiting = () => requests('submitted').flatMap(({ id, lines }) => lines.map((line) => ({ request: id, line })));
  /** Most orders are confirmed at once; `trade-story.ts` goes on with the others. */
  const confirm = (order: string) => {
    if (chance(0.6)) tell({ do: 'confirm', order, by: 'purchasing' });
  };
  /** Rule 47: the warehouse for lines without one. Without the switch no die is thrown, so that the story stays as it was. */
  const forLines = (share: number) => (inactiveWarehouse !== undefined && chance(share) ? { warehouse: slip(0.1) ? inactiveWarehouse : pick(warehouses) } : {});
  const tellOrder = () => {
    const open = waiting().filter(({ line }) => Number(line.open) > 0 || chance(0.1));
    const others = slip(0.1) ? requests('draft', 'closed').flatMap(({ id, lines }) => lines.map((line) => ({ request: id, line }))) : [];
    if (open.length + others.length === 0) return;
    const lines = [...someOf(open, 6), ...others.slice(0, 1)].map(({ request, line }) => ({ request, line: line.line }));
    const answer = tell({ do: 'order requested', lines, as: newId('P'), ...(chance(0.6) ? { supplier: pick(suppliers).code } : {}), ...forLines(0.4), by: decider() });
    if (answer.ok) for (const id of answer.made!) confirm(id);
  };
  /**
   * Rules 46 and 47, with `warehouseForLines`: a request is submitted with stock items that name no warehouse. Now and then an order written by
   * hand names one of them, and stays a draft, is confirmed or is cancelled. Then *Order* on all its lines.
   */
  const tellWithoutWarehouse = () => {
    const id = newId('R');
    const by = asker();
    const lines = Array.from({ length: between(2, 5) }, () => (chance(0.7) ? { ...newLine(), warehouse: undefined } : newLine()));
    if (!tell({ do: 'save request', request: { id, lines }, by }).ok || !tell({ do: 'submit', request: id, by }).ok) return;
    const blank = model.request(id).lines.filter(({ item, warehouse }) => item !== null && warehouse === null && !isService(item));
    if (blank.length > 0 && chance(0.5)) {
      const { line, item } = pick(blank);
      const order = newId('P');
      const goods = { item: item!, ...partOf(item!, 60 * 10 ** items.find(({ code }) => code === item)!.decimals), warehouse: pick(warehouses), request: { request: id, line } };
      const isWritten = tell({ do: 'save order for requests', order: { id: order, kind: 'purchase', partner: pick(suppliers).code, date: today(), lines: [goods] }, by: 'buyer' }).ok;
      const end = pick(['draft', 'confirm', 'cancel'] as const);
      if (isWritten && end !== 'draft') tell({ do: 'confirm', order, by: 'purchasing' });
      if (isWritten && end === 'cancel') tell({ do: 'cancel', order, by: 'purchasing' });
    }
    const ticked = model.request(id).lines.map(({ line }) => ({ request: id, line }));
    const answer = tell({ do: 'order requested', lines: ticked, as: newId('P'), ...(chance(0.7) ? { supplier: pick(suppliers).code } : {}), ...forLines(0.8), by: decider() });
    if (answer.ok) for (const made of answer.made!) confirm(made);
  };
  /** By hand, for more or less than was asked for, and now and then for two lines of one order. */
  const tellOrderByHand = () => {
    const open = waiting().filter(({ line }) => line.item !== null && (line.warehouse !== null || isService(line.item)));
    if (open.length === 0) return;
    const lines = someOf(open, 3).map(({ request, line }) => ({
      item: line.item!, ...partOf(line.item!, 60 * 10 ** items.find(({ code }) => code === line.item)!.decimals),
      warehouse: line.warehouse ?? undefined, request: { request, line: line.line }, ...(line.for ? { for: line.for } : {}),
    }));
    const write = () => {
      const id = newId('P');
      return tell({ do: 'save order for requests', order: { id, kind: 'purchase', partner: pick(suppliers).code, date: today(), lines }, by: decider() }).ok ? id : null;
    };
    // Now and then somebody else has written it too, and a third one stays a draft.
    const written = Array.from({ length: chance(0.2) ? 3 : 1 }, write);
    for (const id of written.slice(0, 2)) if (id !== null) confirm(id);
  };
  /** An order for requests of which something came is closed: the rest is asked for again. */
  const tellRestNotComing = () => {
    const begun = model.orders().map((id) => model.order(id))
      .filter(({ status, lines }) => status === 'confirmed' && lines.some(({ request, delivered, open }) => request && Number(delivered) > 0 && Number(open) > 0));
    if (begun.length > 0) tell({ do: 'close order', order: pick(begun).id, by: 'purchasing' });
  };
  /** Rule 46: an order for a request line that is ordered twice is confirmed again, now and then for more or for less. */
  const tellTwice = () => {
    const isTwice = ({ request, line }: RequestRef) => {
      const { baseQuantity, ordered } = model.request(request).lines.find((one) => one.line === line)!;
      return baseQuantity !== null && Number(ordered) > Number(baseQuantity);
    };
    const known = model.orders().map((id) => model.order(id)).filter(({ status, lines }) => (status === 'confirmed' || status === 'closed') && lines.some(({ request }) => request && isTwice(request)));
    if (known.length === 0) return;
    const { id, partner, date, lines } = pick(known);
    if (!tell({ do: 'reopen', order: id, by: 'purchasing' }).ok) return;
    if (chance(0.4)) {
      const { line: changed } = pick(lines);
      const more = between(-3, 3);
      const kept = lines.map(({ line, item, quantity, unit, warehouse, discount, due, for: link, request }) => ({
        line, item, unit, discount, warehouse: warehouse ?? undefined, due: due ?? undefined, for: link ?? undefined, request: request ?? undefined,
        quantity: line === changed && Number(quantity) + more > 0 && Number.isInteger(Number(quantity)) ? String(Number(quantity) + more) : quantity,
      }));
      tell({ do: 'save order for requests', order: { id, kind: 'purchase', partner, date, lines: kept }, by: 'buyer' });
    }
    tell({ do: 'confirm', order: id, by: 'purchasing' });
  };
  const tellLow = () => {
    const known = levels.filter(({ item }) => items.some(({ code }) => code === item));
    if (known.length > 0) tell({ do: 'request low', levels: levelsOf(known), as: newId('R'), by: asker() });
  };
  const tellMissing = () => {
    const sales = model.orders().map((id) => model.order(id)).filter(({ kind, status }) => kind === 'sales' && (status === 'confirmed' || chance(0.1)));
    if (sales.length > 0) tell({ do: 'request missing', order: pick(sales).id, as: newId('R'), by: slip(0.05) ? pick(['employee 1', 'clerk', 'buyer']) : 'sales' });
  };

  return [
    [8, tellRequest], [3, tellDraft], [2, tellDecision], [3, tellSetting], [7, tellOrder], [3, tellOrderByHand], [1, tellLow], [4, tellMissing], [3, tellRestNotComing], [2, tellTwice],
    ...(inactiveWarehouse === undefined ? [] : [[6, tellWithoutWarehouse] as [number, () => void]]),
  ];
}
