/**
 * Random orders, requests and movements that wait for an approval (part 7C of stage 7), in a small company of their own: a story is a list of
 * steps, which `playApproval` plays on the model and a test of the app plays on the app.
 */
import { dice } from './story';
import { createModel, type Answer, type ApprovalRule, type Colleague, type Model, type Movement, type Order, type OrderLine, type PurchaseRequest } from './model';

type PageRead = 'as opened' | 'none';
export type ApprovalStep = { who: string; agent?: boolean } & (
  | { do: 'save colleague'; colleague: Colleague }
  | { do: 'save row'; rule: ApprovalRule }
  /** The switch in Settings, *their own documents too*. The accounts manager does it. */
  | { do: 'save settings'; ownToo: boolean }
  | { do: 'save order'; order: Order }
  /** `page` of an asking button: what they had read at their last *open*, or `none` in a list; left out, they have just opened it (rule 345). */
  | { do: 'open'; id: string }
  | { do: 'confirm'; id: string; page?: PageRead }
  | { do: 'reopen' | 'cancel order' | 'close order' | 'delete order'; id: string }
  | { do: 'copy order'; id: string; as: string }
  | { do: 'save request'; request: PurchaseRequest }
  | { do: 'submit'; id: string; page?: PageRead }
  | { do: 'withdraw'; id: string }
  | { do: 'set item'; request: string; line: number; item: string }
  | { do: 'save movement'; movement: Movement }
  | { do: 'post'; id: string; page?: PageRead }
  /** *Stop asking* also by a colleague, who is refused where they may not change the document: everybody here writes orders and movements, and a request only who wrote it (rule 344). */
  | { do: 'approve' | 'stop asking'; id: string }
  | { do: 'reject'; id: string; words: string }
  /** `of`: an administrator moves the place of somebody else, who is asked then. Left out, `who` hands on their own. */
  | { do: 'hand on'; id: string; to: string; of?: string }
  | { do: 'save exchange rate'; buys: string; from: string }
);

/** What each person had read at their last *open* of a document, by model. */
const read = new WeakMap<Model, Map<string, ReturnType<Model['approval']['page']>>>();
export function playApproval(model: Model, step: ApprovalStep): Answer {
  const { approval } = model;
  const { who } = step;
  const pages = read.get(model) ?? new Map();
  read.set(model, pages);
  const pageOf = () => (!('page' in step) ? undefined : step.page === 'none' ? null : pages.get(`${who} ${step.id}`));
  return approval.as(who, (): Answer => {
    switch (step.do) {
      case 'save colleague': approval.saveColleague(step.colleague); return { ok: true };
      case 'save row': return approval.saveRule(step.rule);
      case 'save settings': return approval.saveSettings({ ownToo: step.ownToo }, ['accounts manager']);
      case 'save order': return model.saveOrder(step.order);
      case 'open': pages.set(`${who} ${step.id}`, approval.page(step.id)); return { ok: true };
      case 'confirm': return model.confirm(step.id);
      case 'reopen': return model.reopen(step.id);
      case 'cancel order': return model.cancel(step.id);
      case 'close order': return model.closeOrder(step.id);
      case 'delete order': return model.deleteOrder(step.id);
      case 'copy order': return model.copyOrder(step.id, step.as);
      case 'save request': return model.saveRequest(step.request);
      case 'submit': return model.submit(step.id);
      case 'withdraw': return model.withdraw(step.id);
      case 'set item': return model.setRequestLine({ request: step.request, line: step.line }, { item: step.item });
      case 'save movement': return model.save(step.movement);
      case 'post': return model.post(step.id);
      case 'approve': return approval.approve(step.id, who);
      case 'reject': return approval.reject(step.id, who, step.words);
      case 'stop asking': return approval.stopAsking(step.id, who);
      case 'hand on': return approval.handOn(step.id, who, step.to, step.of);
      case 'save exchange rate': return model.money.saveExchangeRate({ currency: 'EUR', from: step.from, buys: step.buys });
    }
  }, { agent: step.agent, page: pageOf() });
}

export const PEOPLE = ['ANNA', 'BEN', 'CARA', 'BOSS', 'CHIEF', 'ADA'];
const DAY = '2026-12-28';
/** A model with the items, partners and warehouses of a story. The moment moves on with each look. */
export function approvalCompany(): Model {
  let moment = Date.parse(`${DAY}T08:00:00Z`);
  const model = createModel({ billing: true, now: () => (moment += 1000) });
  for (const code of ['DESK', 'LAMP']) model.saveItem({ code, unit: 'piece', decimals: 0 });
  model.saveItem({ code: 'SCREW', unit: 'piece', decimals: 0 });
  model.saveUnit('SCREW', 'box', 200);
  for (const code of ['MAIN', 'SHOP']) model.saveWarehouse(code);
  for (const code of ['NORTH', 'SOUTH']) model.saveCustomer({ code });
  model.saveSupplier({ code: 'MILL' });
  model.saveSupplier({ code: 'PAINTCO', currency: 'EUR' });
  model.money.saveTaxRate({ code: 'VAT', percent: 20 });
  model.save({ id: 'START', type: 'receipt', reason: 'opening stock', to: 'MAIN', lines: ['DESK', 'LAMP', 'SCREW'].map((item) => ({ item, quantity: 100_000 })) });
  model.post('START');
  return model;
}

export function approvalStory({ seed, length = 250 }: { seed: number; length?: number }): ApprovalStep[] {
  const { between, chance, pick } = dice(seed);
  const model = approvalCompany();
  const steps: ApprovalStep[] = [];
  const tell = (step: ApprovalStep) => {
    steps.push(step);
    return playApproval(model, step);
  };
  let documents = 0;
  const newId = (letter: string) => `${letter}${++documents}`;
  const someone = () => pick(PEOPLE);
  const presser = () => ({ who: someone(), ...(chance(0.08) ? { agent: true } : {}) });
  const goods = (): Pick<OrderLine, 'item' | 'quantity' | 'unit'> => {
    const item = pick(['DESK', 'LAMP', 'SCREW']);
    return item === 'SCREW' && chance(0.5) ? { item, quantity: between(1, 9), unit: 'box' } : { item, quantity: between(1, 30), unit: 'piece' };
  };
  const KINDS = { 'purchase order': [0, 500, 2000], 'sales order': [0, 1000], 'purchase request': [0], issue: [0], transfer: [0] } as const;

  const active = new Set<string>();
  const saves = (colleague: Colleague) => {
    if (colleague.active === false) active.delete(colleague.who);
    else active.add(colleague.who);
    tell({ who: 'ADA', do: 'save colleague', colleague });
  };
  const tellColleague = (who = someone()) => {
    const isBoss = who === 'BOSS' || who === 'CHIEF';
    saves({ who, approver: isBoss ? chance(0.85) : chance(0.4), active: chance(0.93), administrator: who === 'ADA' });
  };
  const tellSwitch = () => void tell({ who: 'ADA', do: 'save settings', ownToo: chance(0.6) });
  const tellRow = () => {
    const kind = pick(Object.keys(KINDS) as (keyof typeof KINDS)[]);
    const at = between(0, KINDS[kind].length - 1);
    const approvers = PEOPLE.filter((who) => (who === 'BOSS' || who === 'CHIEF' ? chance(0.6) : chance(0.2)));
    tell({ who: 'ADA', do: 'save row', rule: { id: `${kind} ${at}`, kind, above: KINDS[kind][at], approvers, active: chance(0.85) } });
  };
  const priced = () => (chance(0.08) ? { price: null } : { price: `${between(1, 150)}.${between(10, 99)}` });
  const tellOrder = () => {
    const kind = pick(['sales', 'purchase', 'purchase'] as const);
    const id = newId(kind === 'sales' ? 'S' : 'P');
    const lines = Array.from({ length: between(1, 3) }, (): OrderLine => ({ ...goods(), ...(kind === 'sales' ? { price: between(1, 150) } : priced()), warehouse: 'MAIN', ...(chance(0.3) ? { taxRate: 'VAT' } : {}) }));
    tell({ who: someone(), do: 'save order', order: { id, kind, partner: pick(kind === 'sales' ? ['NORTH', 'SOUTH'] : ['MILL', 'MILL', 'PAINTCO']), lines } });
    if (chance(0.8)) tell({ ...presser(), do: 'confirm', id });
  };
  const orders = () => model.orders().map((id) => model.order(id));
  const tellChange = () => {
    const known = orders().filter(({ status }) => status === 'draft' || (status === 'confirmed' && chance(0.5)));
    if (known.length === 0) return;
    const { id, kind, partner, status, date, lines } = pick(known);
    if (status === 'confirmed') tell({ who: someone(), do: 'reopen', id });
    const kept = lines.map(({ line, item, quantity, unit, warehouse, discount, price }): OrderLine => ({ line, item, quantity, unit, warehouse: warehouse!, discount, price }));
    const at = between(0, kept.length - 1);
    const put = (patch: Partial<OrderLine>) => kept.map((one, index) => (index === at ? { ...one, ...patch } : one));
    const { quantity, price } = kept[at];
    const edited = pick<() => OrderLine[]>([
      () => put({ quantity: Math.max(1, Number(quantity) - between(1, 5)) }), () => put({ quantity: Number(quantity) + between(1, 5) }),
      () => put({ price: Number(price ?? 1) + 1 }), () => put({ price: Math.max(0, Number(price ?? 1) - 1) }), () => put({ discount: pick([0, 5, 10]) }),
      () => put({ taxRate: pick(['VAT', null]) }), () => put(kind === 'purchase' ? { price: null } : {}), () => put({ due: date }),
      () => (kept.length > 1 && status === 'draft' ? kept.filter((_, index) => index !== at) : kept),
      () => [...kept, { ...goods(), price: between(1, 20), warehouse: 'MAIN' }],
      () => put(lines[at].item === 'SCREW' && !lines[at].confirmed ? (lines[at].unit === 'box' ? { quantity: Number(quantity) * 200, unit: 'piece', price: price == null ? null : (Number(price) / 200).toFixed(5) } : {}) : {}),
    ])();
    const reader = chance(0.25) ? pick(['BOSS', 'CHIEF', someone()]) : undefined;
    if (reader) tell({ who: reader, do: 'open', id });
    if (chance(0.85)) tell({ who: someone(), do: 'save order', order: { id, kind, partner, lines: edited } });
    if (reader) tell({ who: reader, do: 'confirm', id, page: 'as opened' });
    if (chance(0.1)) tell({ who: pick(['BOSS', 'CHIEF']), do: 'confirm', id, page: 'none' });
    if (chance(0.8)) tell({ ...presser(), do: 'confirm', id });
  };
  const tellEnd = () => {
    const known = orders();
    if (known.length === 0) return;
    const { id } = pick(known);
    if (chance(0.3)) tell({ who: someone(), do: 'copy order', id, as: newId(id[0]) });
    else tell({ who: someone(), do: pick(['cancel order', 'close order', 'delete order', 'delete order']), id });
  };
  const tellRequest = () => {
    const drafts = model.requests().map((id) => model.request(id)).filter(({ status }) => status !== 'closed');
    const line = () => (chance(0.4) ? { description: pick(['a lamp', 'a chair']), quantity: between(1, 9), unit: 'piece' } : { ...goods(), warehouse: 'MAIN' });
    if (drafts.length === 0 || chance(0.35)) {
      const [who, id] = [someone(), newId('R')];
      tell({ who, do: 'save request', request: { id, lines: Array.from({ length: between(1, 3) }, line) } });
      return void tell({ who, do: 'submit', id });
    }
    const { id, writer: who, status, lines } = pick(drafts);
    if (status === 'submitted') {
      const without = lines.filter(({ item }) => item === null);
      if (without.length > 0) tell({ who: someone(), do: 'set item', request: id, line: pick(without).line, item: pick(['LAMP', 'DESK']) });
      return void tell({ who, do: 'withdraw', id });
    }
    if (chance(0.6)) {
      const at = between(0, lines.length - 1);
      const kept = lines.map(({ line, item, description, quantity, unit, warehouse }, index) => ({
        line, item: item ?? (index === at && chance(0.2) ? 'LAMP' : undefined), description: description ?? undefined, unit: unit ?? undefined, warehouse: warehouse ?? undefined,
        quantity: index === at ? Math.max(1, Number(quantity) + between(-3, 2)) : quantity,
      }));
      tell({ who, do: 'save request', request: { id, lines: kept } });
    }
    tell({ who, do: 'submit', id });
  };
  const tellMovement = () => {
    const drafts = model.movements().map((id) => model.movement(id)).filter(({ status }) => status === 'draft');
    const old = drafts.length > 0 && chance(0.6) ? pick(drafts) : null;
    const type = old?.type ?? pick(['issue', 'transfer'] as const);
    const id = old?.id ?? newId('M');
    if (!old || chance(0.5)) {
      const lines = old ? old.lines.map(({ line, item, quantity, unit }) => ({ line, item, quantity: Math.max(1, Number(quantity) + between(-2, 1)), unit })) : Array.from({ length: between(1, 2) }, goods);
      const reason = old && chance(0.8) ? old.reason : pick(['sample', 'own use', 'sale']);
      tell({ who: someone(), do: 'save movement', movement: { id, type, from: 'MAIN', ...(type === 'issue' ? { reason } : { to: 'SHOP' }), lines } });
    }
    tell({ ...presser(), do: 'post', id });
  };
  const tellAnswer = () => {
    const waiting = model.approval.documents().map((id) => ({ id, ...model.approval.of(id) })).filter(({ approval }) => approval === 'pending');
    if (waiting.length === 0) return;
    const { id, askedOf, askedBy } = pick(waiting);
    const who = chance(0.9) ? pick(askedOf) : someone();
    // The switch is turned between the question and the answer too.
    if (chance(0.06)) tellSwitch();
    const roll = between(1, 100);
    if (roll <= 8) {
      const to = pick(['BOSS', 'CHIEF', someone()]);
      const of = pick(askedOf);
      tell({ who: 'ADA', do: 'hand on', id, to, ...(of === 'ADA' ? {} : { of }) });
      tell({ who: to, do: 'approve', id });
    }
    else if (roll <= 15) tell({ who, do: 'hand on', id, to: someone(), ...(askedOf.includes(who) ? {} : { of: pick(askedOf) }) });
    // Somebody inactive does not sign in, so only an active colleague comes to it.
    else if (roll <= 30) tell({ who: chance(0.4) || active.size === 0 ? askedBy! : pick([...active]), do: 'stop asking', id });
    else if (roll <= 43) tell({ who, do: 'reject', id, words: chance(0.9) ? 'too dear' : '' });
    else tell({ who, do: 'approve', id });
    if (chance(0.08)) saves({ who, approver: true, active: false });
    // Whoever asked presses once more; now and then somebody who wrote it too.
    if (chance(0.7)) {
      const again = { P: 'confirm', S: 'confirm', R: 'submit', M: 'post' }[id[0]] as 'confirm' | 'submit' | 'post';
      tell({ who: id[0] === 'R' || chance(0.6) ? askedBy! : someone(), do: again, id });
    }
  };
  /** Rule 345 for an administrator who wrote the order and is in the row: what chance alone seldom comes to. */
  const tellAdministrator = () => {
    const ada = (approver: boolean) => saves({ who: 'ADA', approver, active: true, administrator: true });
    for (const who of ['BOSS', 'CHIEF']) saves({ who, approver: true, active: true });
    ada(true);
    tell({ who: 'ADA', do: 'save row', rule: { id: 'purchase order 2', kind: 'purchase order', above: 2000, approvers: ['BOSS', 'ADA'], active: true } });
    tell({ who: 'ADA', do: 'save settings', ownToo: chance(0.8) });
    const [id, before] = [newId('P'), chance(0.25)];
    tell({ who: 'ADA', do: 'save order', order: { id, kind: 'purchase', partner: 'MILL', lines: [{ item: 'DESK', quantity: between(20, 40), price: between(110, 150), warehouse: 'MAIN' }] } });
    if (before) ada(false);
    tell({ who: 'ANNA', do: 'confirm', id });
    const isAsked = model.approval.of(id).askedOf.includes('ADA');
    if (chance(0.5)) {
      tell({ who: 'ADA', do: 'hand on', id, to: 'CHIEF', ...(isAsked && chance(0.4) ? {} : { of: 'BOSS' }) });
      tell({ who: 'CHIEF', do: 'approve', id });
    } else {
      tell({ who: 'ADA', do: 'approve', id });
      ada(before);
    }
    tell({ who: 'ANNA', do: 'confirm', id });
  };
  const tellRate = () => void tell({ who: 'ADA', do: 'save exchange rate', from: DAY, buys: `0.${between(5, 9)}` });

  for (const who of PEOPLE) tellColleague(who);
  for (let i = 0; i < 6; i++) tellRow();
  const tellers: [weight: number, teller: () => void][] = [[1, tellColleague], [2, tellRow], [2, tellSwitch], [8, tellOrder], [10, tellChange], [2, tellEnd], [7, tellRequest], [7, tellMovement], [16, tellAnswer], [1, tellAdministrator], [1, tellRate]];
  const bag = tellers.flatMap(([weight, teller]) => Array<() => void>(weight).fill(() => teller()));
  while (steps.length < length) pick(bag)();
  return steps;
}
