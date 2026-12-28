/** Random bills, work orders, issues, returns and reports: the part of `story.ts` that stage 4 adds. */
import { SCRAP_REASONS, type How } from './making';
import type { Answer, Bill, Day, Item, Material, MaterialIssue, Model, Operation, ReorderLevel, Report, WorkCenter, WorkOrder } from './model';
import type { PermissionSet } from './roles';
import type { ForRef } from './stock';
import type { RequestStep } from './request-story';
import type { Tools, TradeStep } from './trade-story';

export type MakingWho = 'production' | 'shop floor' | 'fetches materials' | 'clerk' | 'manager';
export type MakingStep =
  | { do: 'save bill'; bill: Bill; by: MakingWho }
  | { do: 'activate'; bill: string; by: MakingWho }
  | { do: 'new version'; bill: string; as: string; by: MakingWho }
  /** Lists of materials and operations that it holds replace those of the order. */
  | { do: 'save work order'; order: WorkOrder; by: MakingWho }
  | { do: 'load bill' | 'release work order' | 'reopen work order' | 'cancel work order' | 'delete work order'; order: string; by: MakingWho }
  | { do: 'finish'; order: string; anyway: boolean; by: MakingWho }
  | { do: 'copy work order'; order: string; as: string; by: MakingWho }
  /** Part 4B: *Reserve* and *Free Materials*, of the whole order or of ticked lines. */
  | { do: 'reserve for work order'; order: string; by: MakingWho }
  | { do: 'free materials'; order: string; lines?: number[]; by: MakingWho }
  /** Rule 128. A level is saved so that something that is made can run low. The draft work orders are known as `as-1`, `as-2` and so on. */
  | { do: 'save level'; level: ReorderLevel; by: MakingWho }
  | { do: 'make low'; levels: { item: string; warehouse: string }[]; as: string; by: MakingWho }
  /** On a sales order or a work order. */
  | { do: 'make missing'; order: string; as: string; by: MakingWho }
  /** *Request What Is Missing* on a work order: the draft request `as`, or none. The person of `PLANNER` writes it. */
  | { do: 'request materials'; order: string; as: string; by: MakingWho }
  | { do: 'submit materials request' | 'withdraw materials request' | 'delete materials request'; request: string; by: MakingWho }
  | { do: 'change work dates'; order: string; start?: Day | null; due?: Day | null; by: MakingWho }
  /** The buttons *Issue* and *Return*. The drafts are known as `as-1`, `as-2` and so on, a single one of *Return* for an order with a warehouse as `as`. */
  | { do: 'issue materials' | 'return materials'; order: string; as: string; by: MakingWho }
  | { do: 'save material issue'; issue: MaterialIssue & { date: Day }; by: MakingWho }
  | { do: 'fill material issue' | 'post material issue' | 'delete material issue'; issue: string; by: MakingWho }
  | { do: 'save report'; report: Report & { date: Day }; by: MakingWho }
  | { do: 'post report' | 'delete report'; report: string; by: MakingWho }
  /** A person's Start, Report and Stop. Report posts the draft that Start made, or a new report `as`. */
  | { do: 'start work'; order: string; operation: number; person: string; as: string; by: MakingWho }
  | { do: 'report work'; work: Omit<Report, 'id' | 'date'>; person: string; as: string; by: MakingWho }
  | { do: 'stop work'; order: string; operation: number; person: string; by: MakingWho }
  | { do: 'reverse made'; document: string; as: string; date: Day; by: MakingWho };

/** What a story with work orders needs besides the stockroom. */
export interface Workshop {
  centers: WorkCenter[];
  /** Active from the start. */
  bills: Bill[];
}
export const madeItems: (Item & { group: string; units?: Record<string, string> })[] = [
  { code: 'FRAM', group: 'GOODS', unit: 'piece', decimals: 0 },
  { code: 'TABL', group: 'GOODS', unit: 'piece', decimals: 0, batches: true },
  { code: 'VARN', group: 'FLUIDS', unit: 'litre', decimals: 3, batches: true, shelfLife: 2 },
];
/**
 * The batches of these, here and typed in a report, have numbers after `WO-000001`. A made batch is called that in the app and 000001 here, and where only
 * the number is left to choose by (rule 17) both have to come before, or both after, the ones with a name of their own.
 */
export const madeBatches = [{ item: 'TABL', number: 'XT1' }, { item: 'VARN', number: 'XV1' }];
export const workshop = (): Workshop => ({
  centers: [{ code: 'SAW1', hourlyRate: '36' }, { code: 'OVEN', hourlyRate: '24.5' }, { code: 'OLD1', active: false }],
  bills: [
    {
      id: 'FRAM1', item: 'FRAM', makes: 1, mayExceed: '25',
      lines: [{ item: 'BOLT', quantity: '0.32', unit: 'strip' }, { item: 'WIRE', quantity: '0.7', waste: '2.5' }, { item: 'DUST', quantity: '0.00333', operation: 20 }],
      operations: [
        { number: 10, name: 'Saw', workCenter: 'SAW1', setup: 5, minutes: 12, reported: true }, { number: 15, name: 'Sand', minutes: '2.5' },
        { number: 20, name: 'Weld', workCenter: 'OVEN', minutes: 3, reported: true },
      ],
    },
    {
      id: 'TABL1', item: 'TABL', makes: 3,
      lines: [
        { item: 'FRAM', quantity: 3 }, { item: 'SEAL', quantity: 4 }, { item: 'VARN', quantity: '0.2' }, { item: 'BOLT', quantity: 7, waste: '12.25', operation: 20 },
        { item: 'BOLT', quantity: 2, how: 'by hand' },
      ],
      operations: [{ number: 10, name: 'Assemble', reported: true }, { number: 20, name: 'Paint', reported: true }, { number: 30, name: 'Check', reported: true }],
    },
    { id: 'VARN1', item: 'VARN', makes: 40, lines: [{ item: 'PNT1', quantity: '25.5' }, { item: 'DUST', quantity: '7.77777' }, { item: 'RESN', quantity: 1, unit: 'pail' }] },
  ],
});

/** The person that requests of `request materials` belong to. */
export const PLANNER = 'planner';

export function playMaking(model: Model, step: MakingStep): Answer {
  const { making } = model;
  const by: PermissionSet[] = [step.by];
  const person = { by, who: PLANNER };
  switch (step.do) {
    case 'save bill': return making.saveBill(step.bill, by);
    case 'activate': return making.activate(step.bill, by);
    case 'new version': return making.newVersion(step.bill, step.as, by);
    case 'save work order': return making.save(step.order, by);
    case 'load bill': return making.loadBill(step.order, by);
    case 'release work order': return making.release(step.order, by);
    case 'reopen work order': return making.reopen(step.order, by);
    case 'cancel work order': return making.cancel(step.order, by);
    case 'delete work order': return making.delete(step.order, by);
    case 'finish': return making.finish(step.order, { anyway: step.anyway, by });
    case 'copy work order': return making.copy(step.order, step.as, by);
    case 'reserve for work order': return making.reserve(step.order, by);
    case 'free materials': return making.freeMaterials(step.order, { lines: step.lines, by });
    case 'save level': return model.saveLevel(step.level, by);
    case 'make low': return making.makeLow(step.levels, step.as, by);
    case 'make missing': return making.makeMissing(step.order, step.as, by);
    case 'request materials': return model.requestMissing(step.order, step.as, person);
    case 'submit materials request': return model.submit(step.request, person);
    case 'withdraw materials request': return model.withdraw(step.request, person);
    case 'delete materials request': return model.deleteRequest(step.request, person);
    case 'change work dates': return making.changeDates(step.order, { start: step.start, due: step.due }, by);
    case 'issue materials': return making.proposeIssue(step.order, step.as, by);
    case 'return materials': return making.proposeReturn(step.order, step.as, by);
    case 'save material issue': return making.saveIssue(step.issue, by);
    case 'fill material issue': return making.fillBatches(step.issue, by);
    case 'post material issue': return making.postIssue(step.issue, by);
    case 'delete material issue': return making.deleteIssue(step.issue, by);
    case 'save report': return making.saveReport(step.report, by);
    case 'post report': return making.postReport(step.report, by);
    case 'delete report': return making.deleteReport(step.report, by);
    case 'start work': return making.start(step.order, step.operation, step.person, step.as, by);
    case 'report work': return making.report(step.work, step.person, step.as, by);
    case 'stop work': return making.stop(step.order, step.operation, step.person, { by });
    case 'reverse made': return making.reverse(step.document, step.as, { date: step.date, by });
  }
}

/** Each with a switch. `back too early` is there only when it is asked for by `true`. Without `bills` there are only those of the beginning. `reversal` is a switch of the whole story. */
export const MAKING_KINDS = ['bills', 'changed orders', 'issues', 'material returns', 'reports', 'report anyway', 'back too early'] as const;
export type MakingKind = (typeof MAKING_KINDS)[number];

type Lent = Pick<Tools, 'model' | 'between' | 'chance' | 'pick' | 'slip' | 'on' | 'newId' | 'today' | 'someDate' | 'addDays' | 'items' | 'warehouses' | 'decimal' | 'inSteps' | 'room'>;
export interface MakingTools extends Lent {
  tell: (step: MakingStep | { do: 'switch item'; item: string; active: boolean } | Extract<TradeStep, { do: 'share out' | 'order low' }> | Extract<RequestStep, { do: 'request low' }>) => Answer;
  /** Part 4B: materials are reserved, and orders are made for sales order lines and for materials. */
  reserves: boolean;
  /** Rules 127 and 128: what is missing is made and requested, where there are orders and requests to look at. */
  makes?: { levels: { item: string; warehouse: string }[]; orders: boolean; requests: boolean };
  does: (kind: MakingKind) => boolean;
  isAskedFor: (kind: MakingKind) => boolean;
}

export function makingTellers(tools: MakingTools): [weight: number, teller: () => void][] {
  const { model, tell, between, chance, pick, slip, on, does, isAskedFor, reserves, makes, newId, today, someDate, addDays, items, warehouses, decimal, inSteps, room } = tools;
  const { making } = model;
  type Shown = ReturnType<typeof making.order>;
  type ShownMaterial = Shown['materials'][number];
  const itemOf = (code: string) => items.find((item) => item.code === code)!;
  const planner = (): MakingWho => (slip(0.02) ? pick(['shop floor', 'clerk', 'manager']) : 'production');
  const worker = (): MakingWho => (slip(0.02) ? pick(['clerk', 'fetches materials']) : pick(['shop floor', 'shop floor', 'production']));
  const carrier = (): MakingWho => (slip(0.02) ? pick(['production', 'shop floor']) : pick(['clerk', 'manager', 'fetches materials']));
  const orders = () => making.orders().map((id) => making.order(id));
  const released = () => orders().filter(({ status }) => status === 'released' || slip(0.03)).filter(({ revision }) => revision > 0);
  const steps = ({ operations }: Shown) => operations.filter(({ reported }) => reported);
  const products = () => items.filter(({ code }) => madeItems.some((one) => one.code === code));
  /** So many of the smallest quantity of an item, in the base unit. */
  const some = (item: string, whole: number) => decimal(whole, itemOf(item).decimals);

  // ---- Bills ----

  const tellBill = () => {
    const known = making.bills().map((id) => making.bill(id)).filter(({ status, lines }) => (status !== 'draft' || slip(0.1)) && lines.every(({ item }) => itemOf(item)));
    if (known.length === 0) return;
    const { id, item, status, version } = pick(known);
    if (status === 'retired' && chance(0.4) || slip(0.05)) return void tell({ do: 'activate', bill: id, by: planner() });
    const as = newId('B');
    if (!tell({ do: 'new version', bill: id, as, by: planner() }).ok) return;
    const { makes, mayExceed, lines, operations } = making.bill(as);
    const bill: Bill = {
      id: as, item, makes, mayExceed,
      lines: lines.map(({ line, item: part, quantity, unit, waste, how, operation }) => ({ line, item: part, quantity, unit, waste, how, operation: operation ?? undefined })),
      operations: operations.map(({ workCenter, ...one }) => ({ ...one, workCenter: workCenter ?? undefined })),
    };
    const line = pick(bill.lines);
    const patch = pick<() => void>([
      () => void Object.assign(line, { quantity: some(line.item, between(1, 9) * (itemOf(line.item).decimals > 0 ? 37 : 1)), unit: itemOf(line.item).unit }),
      () => void Object.assign(line, { waste: decimal(between(0, 2500), 2) }),
      () => void (bill.mayExceed = decimal(between(0, 2000), 2)),
      () => void (slip(0.8) && Object.assign(line, pick([{ item }, { waste: '100.01' }, { quantity: '0' }]))),
      () => void (slip(0.8) && Object.assign(bill, pick([{ makes: '0' }, { lines: [] }]))),
      () => void (slip(0.8) && Object.assign(line, pick([{ item: 'TABL', quantity: 1, unit: 'piece', how: 'by hand' }, { how: 'when reported' as How, item: 'SEAL', quantity: 1, unit: 'piece' }]))),
      () => void (slip(0.8) && Object.assign(line, { operation: 15 }) && bill.operations!.push({ number: 15 })),
    ]);
    patch();
    if (tell({ do: 'save bill', bill, by: planner() }).ok && chance(0.9)) tell({ do: 'activate', bill: as, by: planner() });
    if (version > 0 && slip(0.05)) tell({ do: 'save bill', bill: { ...bill, id }, by: 'production' });
  };

  // ---- Work orders ----

  const newMaterial = (product: string, from: string | null): Material => {
    const { code, batches, decimals } = pick(items.filter((item) => item.kind !== 'service' && (item.code !== product || chance(0.2))));
    const how: How = batches || code === product || chance(0.3) ? 'by hand' : 'when reported';
    return {
      item: code, quantity: some(code, between(1, decimals > 0 ? 2500 : 3)), how: slip(0.05) ? 'when reported' : how,
      ...(chance(0.3) ? { waste: decimal(between(1, 1000), 2) } : {}), ...(chance(0.2) || (from === null && !slip(0.05)) ? { warehouse: pick(warehouses) } : {}),
    };
  };
  /** Rule 126: what a product may be made for, now and then something of another item or of the order itself. */
  const newFor = (product: string, id?: string): ForRef | null => {
    const lines = model.orders().map((one) => model.order(one)).filter(({ kind, status }) => kind === 'sales' && status === 'confirmed')
      .flatMap(({ id: order, lines: all }) => all.map((one) => ({ order, ...one, wants: Number(one.open) > Number(one.reserved) })))
      .map(({ order, line, item, wants }) => ({ item, wants, ref: { order, line } as ForRef }));
    const materials = orders().filter((order) => order.id !== id || slip(0.2)).flatMap((order) => order.materials.map((one) => (
      { item: one.item, wants: one.stillNeeded === '0' || Number(one.stillNeeded) > Number(one.reserved), ref: { order: order.id, line: one.line, isMaterial: true } as ForRef }
    )));
    const fitting = [...lines, ...materials].filter(({ item, wants }) => (item === product && (wants || chance(0.2))) || slip(0.01));
    return fitting.length === 0 ? null : pick(fitting).ref;
  };
  /** Goods made elsewhere are not reserved for whom they were made. */
  const lineFor = ({ order, line, isMaterial }: ForRef) => (isMaterial ? making.order(order).materials : model.order(order).lines).find((one) => one.line === line);
  const whereFor = (ref: ForRef) => lineFor(ref)?.warehouse;
  const reservedFor = (ref: ForRef) => lineFor(ref)?.reserved ?? '0';
  const quantityOf = (product: string) => some(product, product === 'VARN' ? between(500, 30_000) : between(1, product === 'TABL' ? 6 : 15));
  const tellOrder = () => {
    const product = pick(products()).code;
    const id = newId('W');
    const bare = chance(0.2);
    const old = making.bills().filter((one) => making.bill(one).item === product && (making.bill(one).status === 'retired' || slip(0.05)));
    const usual = pick(warehouses);
    const from = chance(0.25) ? null : usual;
    const start = chance(0.5) ? addDays(today(), between(-3, 5)) : null;
    const order: WorkOrder = {
      id, product, quantity: slip(0.03) ? pick(['0', '-1', '2.55555']) : quantityOf(product), from, to: chance(0.7) ? usual : pick(warehouses),
      start, due: start !== null && chance(0.6) ? addDays(start, slip(0.05) ? -1 : between(0, 9)) : null,
      ...(bare ? { bill: null, materials: Array.from({ length: between(0, 3) }, () => newMaterial(product, from)) } : old.length > 0 && chance(0.2) ? { bill: pick(old) } : {}),
      ...(reserves && chance(0.25) ? { reserve: 'by hand' } : {}),
      ...(bare && chance(0.4) ? { operations: [{ number: 10, reported: true }, { number: 20, ...(slip(0.1) ? { workCenter: 'OLD1' } : {}) }] } : {}),
    };
    if (reserves && chance(0.6)) {
      order.for = newFor(product);
      const wanted = order.for && whereFor(order.for);
      if (wanted && chance(0.9)) order.to = wanted;
    }
    if (!tell({ do: 'save work order', order, by: planner() }).ok) return;
    sayWhere(id);
    if (chance(0.93)) tell({ do: 'release work order', order: id, by: planner() });
  };

  /** The order as it would be saved again. */
  const again = ({ id, product, quantity, from, to, mayExceed, materials, operations }: Shown): WorkOrder & { materials: Material[]; operations: Operation[] } => ({
    id, product, quantity, from, to, mayExceed,
    materials: materials.map(({ line, item, quantity: each, waste, how, operation, warehouse }): Material => ({ line, item, quantity: each, waste, how, operation: operation ?? undefined, warehouse })),
    operations: operations.map(({ line, number, name, setup, minutes, reported, workCenter, plan }): Operation => (
      { line, number, name, setup, minutes, reported, workCenter: workCenter ?? undefined, ...(plan ? { plan } : {}) }
    )),
  });
  /** On an order without a warehouse for materials each of them says where it comes from. */
  const sayWhere = (id: string) => {
    const next = again(making.order(id));
    if (next.materials.every(({ warehouse }) => warehouse !== null)) return;
    next.materials = next.materials.map((one) => (slip(0.05) ? one : { ...one, warehouse: one.warehouse ?? pick(warehouses) }));
    tell({ do: 'save work order', order: next, by: planner() });
  };
  const edit = (order: Shown) => {
    const next = again(order);
    const material = next.materials.length > 0 ? pick(next.materials) : newMaterial(order.product, order.from);
    const operation = next.operations.length > 0 ? pick(next.operations) : { number: 10 };
    const isNamed = making.issues().some((id) => making.issue(id).lines.some((line) => making.issue(id).order === order.id && line.material === material.line)) ||
      order.materials.some(({ line, taken }) => line === material.line && taken !== '0');
    const last = Math.max(...next.operations.map(({ number }) => number), 0);
    const hasReports = making.reports().some((id) => making.reportOf(id).order === order.id);
    pick<() => void>([
      () => void (next.quantity = quantityOf(order.product)),
      () => void (next.quantity = quantityOf(order.product)),
      () => void (next.mayExceed = decimal(between(0, 2000), 2)),
      () => void Object.assign(material, { quantity: some(material.item, between(0, itemOf(material.item).decimals > 0 ? 3000 : 5)) }),
      () => void next.materials.push(newMaterial(order.product, order.from)),
      () => void ((!isNamed || slip(0.3)) && next.materials.splice(next.materials.indexOf(material), 1)),
      () => void (slip(0.3) && Object.assign(material, pick([{ how: 'by hand' }, { warehouse: pick(warehouses) }, { item: 'WIRE', quantity: '1.5' }]))),
      () => void ((!hasReports || slip(0.3)) && next.operations.push({ number: last + 10, name: 'Pack' })),
      () => void next.operations.push({ number: last - 5, name: 'Look', reported: chance(0.5) }),
      () => void ((!hasReports || slip(0.3)) && next.operations.splice(next.operations.indexOf(operation), 1)),
      () => void (slip(0.3) && Object.assign(next, { product: pick(products()).code })),
      () => void Object.assign(operation, { minutes: between(1, 30) }),
      ...(reserves ? [() => void (next.for = chance(0.2) ? null : newFor(order.product, order.id))] : []),
    ])();
    // A material whose operation is gone or no longer reported goes back to the first one.
    const there = next.operations.filter(({ reported }) => reported).map(({ number }) => number);
    next.materials = next.materials.map((one) => (one.operation === undefined || there.includes(one.operation) ? one : { ...one, operation: undefined }));
    return tell({ do: 'save work order', order: next, by: planner() });
  };
  /** Somebody writes a draft while the order is reopened, and Production goes on changing what it names. Gives its id. */
  const tellMeanwhile = (id: string): string[] => {
    const order = making.order(id);
    const { operations, from } = order;
    if (chance(0.5)) {
      if (!does('issues')) return [];
      const more = again(order);
      if (chance(0.7)) tell({ do: 'save work order', order: { ...more, materials: [...more.materials, newMaterial(order.product, order.from)] }, by: planner() });
      const { materials } = making.order(id);
      if (materials.length === 0) return [];
      const { line, item, warehouse: named, released: wasReleased } = pick(materials.some((one) => !one.released) ? materials.filter((one) => !one.released) : materials);
      const warehouse = from ?? named ?? pick(warehouses);
      const there = holding(item, warehouse, today());
      if (there.length === 0 && !slip(0.2)) return [];
      const issue = newId('I');
      const lines = [{ material: line, quantity: some(item, 1), ...(there.length > 0 && there[0].batch !== null ? { batch: there[0].batch } : {}) }];
      if (!tell({ do: 'save material issue', issue: { id: issue, kind: 'issue', order: id, warehouse, date: today(), lines }, by: carrier() }).ok) return [];
      if (!wasReleased && slip(0.9)) {
        const next = again(making.order(id));
        const others = items.filter(({ code, kind, batches }) => kind !== 'service' && !batches === !itemOf(item).batches && ![item, order.product].includes(code));
        const other = pick(others).code;
        next.materials = next.materials.map((one) => (one.line === line ? { ...one, item: other, quantity: some(other, 1) } : one));
        tell({ do: 'save work order', order: next, by: planner() });
      }
      return [issue];
    }
    if (!does('reports') || operations.length === 0) return [];
    // One that no report names yet may lose its mark, except for the last, and a report that comes after that keeps the order from Release.
    const named = making.reports().map((one) => making.reportOf(one)).filter((one) => one.order === id).map((one) => one.operation);
    const free = operations.slice(0, -1).filter(({ reported, number }) => reported && !named.includes(number));
    const unmark = free.length > 0 && slip(0.7);
    const operation = pick(unmark ? free : operations);
    if (unmark) {
      const next = again(order);
      next.operations = next.operations.map((one) => (one.line === operation.line ? { ...one, reported: false } : one));
      next.materials = next.materials.map((one) => (one.operation === operation.number ? { ...one, operation: undefined } : one));
      tell({ do: 'save work order', order: next, by: planner() });
    } else if (!operation.reported && !slip(0.5)) return [];
    const report = newId('R');
    return tell({ do: 'save report', report: { id: report, order: id, operation: operation.number, date: today(), minutes: between(1, 60) }, by: worker() }).ok ? [report] : [];
  };
  const tellChange = () => {
    const known = orders().filter(({ status, revision }) => revision > 0 && (status === 'released' || status === 'finished' || slip(0.1)));
    if (known.length === 0) return;
    const { id } = pick(known);
    if (!tell({ do: 'reopen work order', order: id, by: planner() }).ok) return;
    for (let edits = between(0, 2); edits > 0; edits--) edit(making.order(id));
    const order = making.order(id);
    if (chance(0.4) && order.materials.some(({ taken }) => taken !== '0')) {
      // Half as much for each piece, though those that are there have taken more.
      const next = again(order);
      next.materials = next.materials.map((one) => ({ ...one, quantity: some(one.item, Math.floor(inSteps(one.item, String(one.quantity)) / 2)) }));
      tell({ do: 'save work order', order: next, by: planner() });
    }
    const drafts = chance(0.35) ? tellMeanwhile(id) : [];
    // Some stay reopened for a while.
    if (chance(0.85)) tell({ do: 'release work order', order: id, by: planner() });
    if (making.order(id).materials.some(({ beyond }) => beyond !== '0') && chance(0.3)) tell({ do: 'finish', order: id, anyway: true, by: planner() });
    if (making.order(id).status !== 'released' && !slip(0.2)) return;
    for (const draft of drafts) {
      if (making.issues().includes(draft)) postIssue(draft);
      else if (!tell({ do: 'post report', report: draft, by: worker() }).ok) tell({ do: 'delete report', report: draft, by: 'production' });
    }
  };
  const tellDraftOrder = () => {
    const drafts = orders().filter(({ status }) => status === 'draft');
    if (drafts.length === 0) return;
    const order = pick(drafts);
    if (chance(0.3)) edit(order);
    if (chance(0.2) && order.bill !== null && (order.revision === 0 || slip(0.3))) {
      tell({ do: 'load bill', order: order.id, by: planner() });
      sayWhere(order.id);
    }
    if (chance(0.1) && (order.revision === 0 || slip(0.3))) tell({ do: 'delete work order', order: order.id, by: planner() });
    else tell({ do: 'release work order', order: order.id, by: planner() });
  };
  const tellEnd = () => {
    const known = orders().filter(({ status, revision, made, open }) => (status === 'released' && (made !== '0' && open === '0' || chance(0.15))) || (status === 'draft' && revision > 0 && chance(0.3)) || slip(0.02));
    if (known.length === 0) return;
    const { id, operations } = pick(known);
    const untouched = operations.every(({ good, scrapped }) => good === '0' && scrapped === '0');
    if (untouched && chance(0.5) || slip(0.05)) return void tell({ do: 'cancel work order', order: id, by: planner() });
    if (!tell({ do: 'finish', order: id, anyway: chance(0.2), by: planner() }).ok && chance(0.5)) tell({ do: 'finish', order: id, anyway: true, by: planner() });
  };
  const tellCopyOrDates = () => {
    const known = orders();
    if (known.length === 0) return;
    const { id, status } = pick(known);
    if (chance(0.3)) tell({ do: 'copy work order', order: id, as: newId('W'), by: planner() });
    else if (status === 'released' || slip(0.1)) {
      const start = addDays(today(), between(-2, 4));
      tell({ do: 'change work dates', order: id, start: chance(0.2) ? null : start, due: chance(0.2) ? null : addDays(start, slip(0.1) ? -1 : between(0, 9)), by: planner() });
    }
  };

  const tellReserving = () => {
    if (chance(0.5)) return void tell({ do: 'share out' });
    const known = orders().filter(({ status, revision }) => status === 'released' || (revision > 0 && status === 'draft' && chance(0.3)) || slip(0.05));
    if (known.length === 0) return;
    const { id, materials } = pick(known);
    const by = slip(0.05) ? 'shop floor' : pick<MakingWho>(['production', 'manager']);
    if (chance(0.5)) return void tell({ do: 'reserve for work order', order: id, by });
    const ticked = materials.filter(() => chance(0.5)).map(({ line }) => line);
    tell({ do: 'free materials', order: id, ...(ticked.length > 0 && chance(0.6) ? { lines: ticked } : {}), by });
  };

  // ---- What is missing ----

  /** Mostly released soon; `tellDraftOrder` goes on with the others. */
  const goOnWith = (answer: Answer) => {
    for (const id of answer.ok ? answer.made ?? [] : []) if (chance(0.4)) tell({ do: 'release work order', order: id, by: planner() });
  };
  const tellMakeLow = () => {
    const ofProducts = model.levels().filter(({ item }) => madeItems.some(({ code }) => code === item));
    if (ofProducts.length < 5 && chance(0.6)) {
      const { code: item } = pick(products());
      const minimum = between(1, 20);
      const level = { item, warehouse: pick(warehouses), minimum: String(minimum), target: String(minimum + between(0, 30)) };
      tell({ do: 'save level', level, by: slip(0.05) ? 'production' : 'manager' });
      return;
    }
    const all = [...ofProducts, ...ofProducts, ...makes!.levels.filter(({ item }) => itemOf(item))].map(({ item, warehouse }) => ({ item, warehouse }));
    const wanted = [pick(all), pick(all), pick(all)];
    const ticked = all.filter((one, index) => wanted.some(({ item, warehouse }) => one.item === item && one.warehouse === warehouse) && all.findIndex(({ item, warehouse }) => one.item === item && one.warehouse === warehouse) === index)
      .sort((a, b) => (a.item + a.warehouse < b.item + b.warehouse ? -1 : 1));
    // Now and then one button after the other, while the drafts still ask for it.
    for (let again = true; again; again = chance(0.6)) pressOnLevels(ticked);
  };
  const pressOnLevels = (ticked: { item: string; warehouse: string }[]) => {
    const way = between(1, 10);
    if (way <= 3 && makes!.orders) tell({ do: 'order low', levels: ticked, as: newId('P'), supplier: 'SU1', by: 'purchasing' });
    else if (way <= 5 && makes!.requests) tell({ do: 'request low', levels: ticked, as: newId('R'), by: 'clerk' });
    else goOnWith(tell({ do: 'make low', levels: ticked, as: newId('W'), by: slip(0.05) ? 'manager' : 'production' }));
  };
  const tellMakeMissing = () => {
    const lacks = (lines: { item: string; reserved: string }[], wanted: (index: number) => string) =>
      lines.some(({ item, reserved }, index) => making.bills().some((id) => making.bill(id).item === item) && Number(wanted(index)) > Number(reserved));
    const sales = model.orders().map((id) => model.order(id)).filter(({ kind, status, lines }) => (
      kind === 'sales' && ((status === 'confirmed' && lacks(lines, (index) => lines[index].open)) || slip(0.05))
    ));
    const work = orders().filter(({ status, revision, materials }) => (
      (revision > 0 && ['released', 'draft'].includes(status) && lacks(materials, (index) => materials[index].stillNeeded)) || slip(0.02)
    ));
    const known = [...sales, ...work];
    if (known.length === 0) return;
    const { id } = pick(sales.length > 0 && work.length > 0 ? (chance(0.5) ? sales : work) : known);
    goOnWith(tell({ do: 'make missing', order: id, as: newId('W'), by: planner() }));
  };
  /** Production asks Purchasing for what its orders lack, and goes on with its own requests. */
  const tellRequestMaterials = () => {
    const own = model.requests().map((id) => model.request(id)).filter(({ writer, status }) => writer === PLANNER && (status === 'draft' || status === 'submitted'));
    if (own.length > 0 && chance(0.4)) {
      const { id, status } = pick(own);
      const way = status === 'submitted' ? 'withdraw' : chance(0.35) ? 'delete' : 'submit';
      if (way !== 'withdraw' || chance(0.3)) return void tell({ do: `${way} materials request`, request: id, by: 'production' });
    }
    const lacking = orders().filter(({ status, materials }) => (
      (status === 'released' && materials.some(({ stillNeeded, reserved }) => Number(stillNeeded) > Number(reserved))) || slip(0.02)
    ));
    if (lacking.length === 0) return;
    const answer = tell({ do: 'request materials', order: pick(lacking).id, as: newId('R'), by: planner() });
    for (const id of answer.ok ? answer.made ?? [] : []) if (chance(0.6)) tell({ do: 'submit materials request', request: id, by: 'production' });
  };

  // ---- Issues and returns ----

  const postIssue = (id: string) => {
    const { kind, date, lines } = making.issue(id);
    const expires = (item: string, batch?: string) => (batch === undefined ? undefined : making.batch(item, batch).expires);
    const expired = kind === 'issue' && lines.some(({ item, batch }) => (expires(item, batch) ?? date) < today());
    const answer = tell({ do: 'post material issue', issue: id, by: expired && !slip(0.2) ? 'manager' : carrier() });
    if (!answer.ok && chance(0.7)) tell({ do: 'delete material issue', issue: id, by: 'clerk' });
    if (answer.ok && slip(0.03)) tell({ do: 'post material issue', issue: id, by: 'manager' });
  };
  const holding = (item: string, warehouse: string, date: Day) => model.balances()
    .filter((one) => one.item === item && one.warehouse === warehouse && (one.batch === null || (making.batch(item, one.batch).expires ?? date) >= date || slip(0.1)))
    .map((one) => ({ ...one, left: room(item, warehouse, one.batch, date) })).filter(({ left }) => left > 0);

  const tellIssue = () => {
    const wanting = released().filter(({ materials }) => materials.some(({ how, stillNeeded }) => how === 'by hand' && stillNeeded !== '0'));
    if (wanting.length === 0) return;
    const answer = tell({ do: 'issue materials', order: pick(wanting).id, as: newId('I'), by: carrier() });
    for (const id of answer.ok ? answer.made ?? [] : []) {
      if (making.issue(id).lines.some(({ item, batch }) => itemOf(item).batches && batch === undefined) && on('fill batches')) tell({ do: 'fill material issue', issue: id, by: carrier() });
      // Some drafts are left lying and hold their goods.
      if (chance(0.85)) postIssue(id);
    }
  };
  /** Written by hand: more than needed, by item alone, something nobody planned, from another warehouse or on another day. */
  const tellIssueByHand = () => {
    const known = released();
    if (known.length === 0) return;
    const { id: order, from, materials } = pick(known);
    const usual = from ?? (materials.length > 0 ? pick(materials).warehouse : null);
    const warehouse = chance(0.8) && usual !== null ? usual : pick(warehouses);
    // Rather on an earlier day: goods that were counted since are then to be counted again.
    const date = [someDate(), someDate()].sort()[0];
    const lines = Array.from({ length: between(1, 3) }, () => {
      const material = materials.length > 0 && chance(0.85) ? pick(materials) : undefined;
      const item = material?.item ?? pick(items.filter(({ kind }) => kind !== 'service' || slip(0.5))).code;
      const there = holding(item, warehouse, date);
      if (there.length === 0) return itemOf(item).kind === 'service' ? [{ item, quantity: '1' }] : [];
      const { batch, left } = pick(there);
      const wanted = material && material.stillNeeded !== '0' ? inSteps(item, material.stillNeeded) : between(1, 5);
      const quantity = some(item, slip(0.05) ? left + 1 : Math.min(left, between(1, chance(0.3) ? wanted + 3 : wanted)));
      return [{ ...(material && chance(0.5) ? { material: material.line } : { item }), quantity, ...(batch === null ? {} : { batch }) }];
    }).flat();
    if (lines.length === 0) return;
    const id = newId('I');
    if (tell({ do: 'save material issue', issue: { id, kind: 'issue', order, warehouse, date, lines }, by: carrier() }).ok) postIssue(id);
  };

  const tellReturn = () => {
    const known = released().filter(({ materials }) => materials.some(({ used }) => used !== '0'));
    if (known.length === 0) return;
    // Rather one whose goods may go back to several warehouses.
    const several = known.filter(({ from, materials }) => from === null && new Set(materials.filter(({ issued }) => issued !== '0').map(({ warehouse }) => warehouse)).size > 1);
    const { id: order, from, materials } = pick(several.length > 0 && chance(0.7) ? several : known);
    if (chance(from === null ? 0.7 : 0.3)) {
      const answer = tell({ do: 'return materials', order, as: newId('I'), by: carrier() });
      for (const id of answer.ok ? answer.made ?? [] : []) {
        const { warehouse, lines, date } = making.issue(id);
        const fewer = lines.filter(() => chance(0.7)).map(({ line, material, item, batch, quantity }) => (
          { line, material, batch, quantity: some(item, between(1, inSteps(item, quantity))) }
        ));
        if (fewer.length > 0) tell({ do: 'save material issue', issue: { id, kind: 'return', order, warehouse, date, lines: fewer }, by: carrier() });
        postIssue(id);
      }
      return;
    }
    const material = pick(materials.filter(({ used }) => used !== '0'));
    const { item, line, used } = material;
    const batches = making.issues().map((id) => making.issue(id)).filter((issue) => issue.order === order && issue.status === 'posted')
      .flatMap((issue) => issue.lines).filter((one) => one.material === line).map(({ batch }) => batch);
    const batch = batches.length > 0 && !slip(0.05) ? pick(batches) : undefined;
    const whole = slip(0.1) ? inSteps(item, used) + 1 : between(1, Math.max(1, Math.ceil(inSteps(item, used) / 2)));
    const id = newId('I');
    const lines = [{ ...(chance(0.5) ? { material: line } : { item }), quantity: some(item, whole), ...(batch === undefined ? {} : { batch }) }];
    if (tell({ do: 'save material issue', issue: { id, kind: 'return', order, warehouse: chance(0.8) ? from ?? material.warehouse! : pick(warehouses), date: someDate(), lines }, by: carrier() }).ok) postIssue(id);
  };

  // ---- Reports ----

  /** What somebody would report now: mostly within what lies ready and is left to do. */
  const newWork = (order: Shown): Omit<Report, 'id' | 'date'> | undefined => {
    const open = steps(order).filter(({ ready, leftToDo }) => (ready !== '0' && leftToDo !== '0') || slip(0.05));
    const minutes = chance(0.4) ? { minutes: between(0, 90) } : {};
    const owing = order.materials.filter(({ owed }) => owed !== '0');
    // Only time, which takes what is owed.
    if (chance(owing.length > 0 ? 0.3 : 0.03)) {
      return { order: order.id, operation: owing[0]?.operation ?? steps(order)[0].number, minutes: slip(0.1) ? 0 : between(owing.length > 0 ? 0 : 1, 60) };
    }
    if (open.length === 0) return undefined;
    // The later operations first, or little would ever be finished.
    const operation = chance(0.7) ? open.at(-1)! : pick(open);
    const isLast = operation.number === steps(order).at(-1)!.number;
    // A little more than ordered, where that is allowed.
    const extra = chance(0.4) ? Math.floor((inSteps(order.product, order.toMake) * Number(order.mayExceed)) / 100) : 0;
    const wanted = inSteps(order.product, operation.leftToDo) + extra;
    const most = Math.max(1, operation === steps(order)[0] ? wanted : Math.min(inSteps(order.product, operation.ready), wanted));
    const processed = slip(0.06) ? most * 2 + 1 : chance(0.5) ? most : between(1, most);
    const scrapped = chance(0.15) ? between(1, processed) : 0;
    const mine = making.reports().map((id) => making.reportOf(id)).flatMap((one) => ('into' in one && typeof one.into === 'string' && making.order(one.order).product === order.product ? [one.into] : []));
    const typed = isLast && itemOf(order.product).batches && chance(0.25) ? { batch: mine.length > 0 && chance(0.6) ? pick(mine) : newId('X') } : {};
    return {
      order: order.id, operation: slip(0.02) ? order.operations[0].number : operation.number, good: some(order.product, processed - scrapped), scrapped: some(order.product, scrapped),
      ...(scrapped > 0 && !slip(0.1) ? { reason: pick(SCRAP_REASONS) } : {}), ...minutes, ...typed, ...(does('report anyway') && chance(0.15) ? { anyway: true } : {}),
    };
  };
  /** Refused because of the stock: as many as it allows, or anyway. */
  const lessOrAnyway = (work: Omit<Report, 'id' | 'date'>, answer: Answer) => {
    if (answer.ok || answer.allows === undefined) return undefined;
    if (answer.allows !== '0' && chance(0.9)) return { ...work, good: answer.allows, scrapped: 0, reason: undefined };
    return does('report anyway') ? { ...work, anyway: true } : undefined;
  };
  const tellReport = () => {
    const known = released().filter((order) => order.operations.length > 0);
    if (known.length === 0) return;
    // Work goes on rather where there is something to work with.
    const supplied = known.filter(({ materials }) => materials.every(({ item, how, warehouse, stillNeeded, reserved }) => (
      how === 'by hand' || stillNeeded === '0' || Number(model.available(item, warehouse!).free) + Number(reserved ?? 0) > 0
    )));
    const work = newWork(pick(supplied.length > 0 && chance(0.4) ? supplied : known));
    if (!work) return;
    if (chance(0.5)) {
      const id = newId('R');
      const report = { ...work, id, date: slip(0.03) ? addDays(today(), 1) : someDate() };
      if (!tell({ do: 'save report', report, by: worker() }).ok) return;
      const answer = tell({ do: 'post report', report: id, by: worker() });
      const other = lessOrAnyway(work, answer);
      if (other && tell({ do: 'save report', report: { ...other, id, date: report.date }, by: worker() }).ok) tell({ do: 'post report', report: id, by: worker() });
      if (making.reportOf(id).status === 'draft') {
        if (chance(0.8)) tell({ do: 'delete report', report: id, by: 'production' });
      } else if (slip(0.04)) tell({ do: 'post report', report: id, by: 'production' });
      return;
    }
    const person = pick(['Ann', 'Ben', 'Cid']);
    const { order, operation } = work;
    if (chance(0.5)) tell({ do: 'start work', order, operation, person, as: newId('R'), by: worker() });
    if (chance(0.15)) return;
    const answer = tell({ do: 'report work', work, person, as: newId('R'), by: worker() });
    const other = lessOrAnyway(work, answer);
    if (other) tell({ do: 'report work', work: other, person, as: newId('R'), by: worker() });
  };
  /** What somebody has started is stopped, or gone on with. */
  const tellStarted = () => {
    const started = making.reports().map((id) => making.reportOf(id)).filter(({ status, person }) => status === 'draft' && person !== null);
    if (started.length === 0) return;
    const { order, operation, person } = pick(started);
    if (chance(0.5)) return void tell({ do: 'stop work', order, operation, person: person!, by: worker() });
    tell({ do: 'report work', work: { order, operation, minutes: between(1, 90) }, person: person!, as: newId('R'), by: worker() });
  };

  const tellReversal = () => {
    const inForce = ({ status }: { status: string }) => status === 'posted' || (status !== 'draft' && slip(0.03));
    const isLive = ({ order }: { order: string }) => making.order(order).status === 'released' || slip(0.1);
    const wanted = [...making.issues().map((id) => making.issue(id)), ...making.reports().map((id) => making.reportOf(id))].filter(inForce).filter(isLive);
    if (wanted.length === 0) return;
    // The newest goes back most easily. One whose goods were counted since asks for another count.
    const counted = wanted.filter(({ id }) => model.ledger().some((row) => row.document === id && model.countings()
      .some((one) => one.item === row.item && one.warehouse === row.warehouse && one.batch === row.batch && one.countedAt > row.postedAt)));
    // What was made for somebody, while it cannot leave without what is reserved there.
    const forSomebody = !reserves ? [] : wanted.filter(({ id, order }) => {
      const { product, to, for: ref } = making.order(order);
      const made = model.ledger().find((row) => row.document === id && row.reason === 'made');
      return ref && made && whereFor(ref) === to && Number(reservedFor(ref)) > 0 && Number(model.available(product, to!).free) < Number(made.quantity);
    });
    const { id, date } = forSomebody.length > 0 && chance(0.6) ? forSomebody.at(-1)! : counted.length > 0 && chance(0.4) ? pick(counted) : chance(0.6) ? wanted.at(-1)! : pick(wanted);
    const isReport = making.reports().includes(id);
    tell({ do: 'reverse made', document: id, as: newId('R'), date: slip(0.05) ? addDays(date, -1) : chance(0.3) ? date : today(), by: slip(0.05) ? 'clerk' : isReport ? 'production' : 'manager' });
  };
  /** Rule 113: goods left, came back and leave again, and then the first issue is taken back, which leaves a return of nothing. */
  const tellTooEarly = () => {
    const issues = making.issues().map((id) => making.issue(id)).filter(({ status, order }) => status === 'posted' && making.order(order).status === 'released');
    const pairs = issues.filter(({ kind }) => kind === 'return').flatMap((back) => back.lines.flatMap(({ item, batch }) => (
      issues.filter(({ kind, order, date, lines }) => kind === 'issue' && order === back.order && date <= back.date && date < today() && lines.some((one) => one.item === item && one.batch === batch))
        .map((first) => ({ first, back }))
    )));
    if (pairs.length === 0) return;
    const { first } = pick(pairs);
    const lines = first.lines.map(({ item, batch, baseQuantity }) => ({ item, batch, quantity: some(item, inSteps(item, baseQuantity!)) }));
    if (lines.some(({ item, batch, quantity }) => room(item, first.warehouse, batch ?? null, today()) < inSteps(item, quantity))) return;
    const again = newId('I');
    if (!tell({ do: 'save material issue', issue: { id: again, kind: 'issue', order: first.order, warehouse: first.warehouse, date: today(), lines }, by: 'manager' }).ok) return;
    postIssue(again);
    if (!making.issues().includes(again) || making.issue(again).status !== 'posted') return;
    tell({ do: 'reverse made', document: first.id, as: newId('R'), date: today(), by: 'manager' });
  };
  const tellSwitch = () => void tell({ do: 'switch item', item: 'FRAM', active: chance(0.6) });

  return [
    [8, tellOrder],
    [4, tellDraftOrder],
    [4, tellEnd],
    [3, tellCopyOrDates],
    [1, tellSwitch],
    ...(reserves ? [[6, tellReserving]] satisfies [number, () => void][] : []),
    ...(makes ? [[6, tellMakeLow], [8, tellMakeMissing], ...(makes.requests ? [[6, tellRequestMaterials]] satisfies [number, () => void][] : [])] satisfies [number, () => void][] : []),
    ...(does('bills') ? [[3, tellBill]] satisfies [number, () => void][] : []),
    ...(does('changed orders') ? [[7, tellChange]] satisfies [number, () => void][] : []),
    ...(does('issues') ? [[9, tellIssue], [7, tellIssueByHand]] satisfies [number, () => void][] : []),
    ...(does('material returns') ? [[6, tellReturn]] satisfies [number, () => void][] : []),
    ...(does('reports') ? [[35, tellReport], [3, tellStarted]] satisfies [number, () => void][] : []),
    ...(on('reversal') ? [[8, tellReversal]] satisfies [number, () => void][] : []),
    ...(on('reversal') && isAskedFor('back too early') ? [[4, tellTooEarly]] satisfies [number, () => void][] : []),
  ];
}
