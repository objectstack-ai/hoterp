import { expect } from 'vitest';
import type { Model } from '../oracle/model';
import type { PlanBooks } from '../oracle/planning';
import type { Meanwhile, Stage } from '../movements/storyteller';
import { knowOrder, orderOf, requests, workOrders } from '../orders/storyteller';
import type { World } from '../oracle/story';
import { expectSamePlan } from './written-plan';

type Row = Record<string, any>;
const beneath = { context: { isSystem: true, skipTriggers: true } };

/** The books of the second calculation leave its requests to the test (test/oracle/README.md): those of the story, and what each purchase order line is ordered for. */
const addRequests = async ({ rows, idOf }: Pick<Stage['room'], 'rows' | 'idOf'>, model: Model, books: PlanBooks, places: World) => {
  const [units, inApp] = [await rows('erp_item_unit'), await rows('erp_purchase_request_line')];
  // Rule 2: up to the decimals of the item, half up.
  const inDecimals = (item: string, quantity: number) => {
    const one = 10 ** places.items.find(({ code }) => code === item)!.decimals;
    return String(Math.round(Number((quantity * one).toFixed(6))) / one);
  };
  const holds = (item: string, unit: string | null | undefined) =>
    !unit || unit === places.items.find(({ code }) => code === item)!.unit ? 1 : Number(units.find((row) => row.item === idOf(item) && row.unit === `STORY_${unit.toUpperCase()}`)!.base_units_per_unit);
  books.requests = model.requests().flatMap((request) => {
    const { status, lines } = model.request(request);
    if (status !== 'draft' && status !== 'submitted') return [];
    return lines.flatMap(({ line, item, warehouse, quantity, unit, open, neededBy, for: link }) => {
      if (!item || !warehouse) return [];
      const { created_at } = inApp.find((row) => row.purchase_request === requests.get(request) && row.line_number === line)!;
      return [{
        request, number: Number(request.slice(1)), line, item, warehouse, submitted: status === 'submitted', quantity: status === 'submitted' ? String(open) : inDecimals(item, Number(quantity) * holds(item, unit)),
        neededBy: neededBy ?? null, entered: new Date(created_at).toISOString().slice(0, 10), ...(link ? { for: { document: link.order, line: link.line } } : {}),
      }];
    });
  });
  for (const purchase of books.purchases) {
    const { request } = model.order(purchase.order).lines.find(({ line }) => line === purchase.line)!;
    if (request) purchase.request = { document: request.request, line: request.line };
  }
};

/**
 * For the random stories of the stages before: at any moment of one, the app calculates its plan out of the documents that people have entered, confirmed, received and reported by then, and the
 * second calculation out of its own books of the same story.
 *
 * Every item in stock is planned by need for the moment of the plan only, because the buttons of a story treat it otherwise.
 */
const byNeed = async ({ room: { stack, idOf } }: Pick<Stage, 'room'>, model: Model, places: World) => {
  const engine = stack.kernel.getService<any>('objectql');
  const makes = new Set((places.workshop?.bills ?? []).map(({ item }) => item));
  const items = places.items.filter(({ kind = 'stock' }) => kind === 'stock').map(({ code }, i) => ({
    code, by: makes.has(code) ? 'making' as const : 'buying' as const, days: i % 5, ...(i % 3 === 1 ? { multiples: 10 } : {}), ...(i % 4 === 2 ? { smallest: 25 } : {}), ...(i % 5 === 3 ? { together: 7 } : {}),
  }));
  for (const { code, by, days, multiples = null, smallest = null, together = 0 } of items) {
    await engine.update('erp_item', { id: idOf(code), planned_by: 'need', get_it_by: by, days_to_get_it: days, in_multiples_of: multiples, smallest_order: smallest, days_together: together }, beneath);
    expect(model.planning.saveItem({ item: code, by, days, ...(multiples ? { multiples } : {}), ...(smallest ? { smallest } : {}), together })).toEqual({ ok: true });
  }
};
/**
 * The lines of a request out of accepted suggestions, by their id in the app: what the second calculation calls them. In which order these stand on it is not settled by rule 263, and the
 * two number them differently, so a line is known by what it asks for.
 */
const acceptedLines = new Map<string, string>();
const planBoth = async (stage: Pick<Stage, 'room'>, model: Model, places: World) => {
  const { room } = stage;
  const { stack, rows, idOf, codeOf } = room;
  const engine = stack.kernel.getService<any>('objectql');
  await byNeed(stage, model, places);
  let [settings] = await rows('erp_settings');
  if (!settings) [settings] = (await stack.seed('erp_settings', [{ key: 'settings' }])) as Row[];
  await engine.update('erp_settings', { id: settings.id, main_warehouse: idOf(places.warehouses[0]), too_early_days: 7, less_needed_percent: 5 }, beneath);
  model.planning.saveSettings({ main: places.warehouses[0], tooEarly: 7, lessNeeded: 5 });

  expect(await room.call('purchasing', 'POST', '/actions/erp_suggestion/erp_calculate_plan', { params: {} })).toMatchObject({ ok: true });
  await stack.kernel.getService<any>('job').trigger('erp_work_planning_run');
  const run = (await rows('erp_planning_run')).sort((a, b) => (a.run_number < b.run_number ? -1 : 1)).at(-1)!;
  expect(run, run.why_it_failed).toMatchObject({ status: 'done' });

  const orders = new Map<string, string>();
  const lines = new Map<string, string>();
  const nameLines = async (object: string, field: string, heads: Map<string, string>) => {
    for (const { id, line_number, [field]: head } of await rows(object)) if (heads.has(head)) lines.set(id, `${heads.get(head)}/${line_number}`);
  };
  const [sold, bought] = [new Map<string, string>(), new Map<string, string>()];
  for (const name of model.orders()) {
    const { id, side } = orderOf(name);
    (side === 'sales' ? sold : bought).set(id, name);
  }
  const numbered = async (object: string, field: string, heads: Map<string, string>) => {
    for (const row of await rows(object)) if (heads.has(row.id)) for (const key of [row.id, row[field]]) orders.set(key, heads.get(row.id)!);
  };
  await numbered('erp_sales_order', 'order_number', sold);
  await numbered('erp_work_order', 'order_number', new Map([...workOrders].map(([name, id]) => [id, name])));
  await nameLines('erp_sales_order_line', 'sales_order', sold);
  await nameLines('erp_purchase_order_line', 'purchase_order', bought);
  await nameLines('erp_purchase_request_line', 'purchase_request', new Map([...requests].map(([name, id]) => [id, name])));
  for (const [id, name] of acceptedLines) lines.set(id, name);
  const books = model.planning.read();
  if (!books.requests.length) await addRequests({ rows, idOf }, model, books, places);
  await expectSamePlan({ rows, codeOf }, books, { line: (id) => lines.get(id) ?? id, order: (id) => orders.get(id) ?? id });
  return { items: books.items.length, sales: books.sales.length, purchases: books.purchases.length, requests: books.requests.length, workOrders: books.workOrders.length, stock: books.stock.length };
};

/** Numbers from 0 up to 1, always the same ones for a seed. */
const chooser = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
};
const WAYS = { order: ['order', 'purchasing', 'purchase_order'], request: ['order', 'purchasing', 'purchase_request'], make: ['make', 'production', 'work_order'] } as const;
/** Why the second calculation leaves a suggestion alone, as the answer of the button calls it. */
const LEFT: Record<string, string> = {
  taken: 'accepted', 'no active supplier': 'no_supplier', 'no active bill': 'no_bill', 'not planned by need': 'not_by_need', 'no place any more': 'not_a_place', 'not the earliest': 'earlier_first',
  'would be different now': 'changed', 'too many to plan again': 'too_many_changed',
};
const suggestionOf = (item: string | null, place: string | null, neededOn: unknown) => `${item} ${place} ${String(neededOn).slice(0, 10)}`;

/** Somebody ticks some suggestions and presses a button, in the app and in the second calculation: both accept the same ones and leave the others alone for the same reason. */
const acceptBoth = async ({ room }: Pick<Stage, 'room'>, model: Model, places: World, random: () => number, as: string) => {
  const way = (['order', 'order', 'request', 'make', 'make'] as const)[Math.floor(random() * 5)];
  const [kind, by, made] = WAYS[way];
  const inApp = new Map((await room.rows('erp_suggestion')).filter(({ status }) => status === 'open').map((row) => [suggestionOf(row.item_code, room.codeOf(row.warehouse), row.needed_on), row]));
  const share = 0.4 + random() * 0.6;
  const ticked = model.planning.suggestions().filter((one) => one.status === 'open' && one.kind === kind && random() < share)
    .map(({ id, item, place, neededOn }) => ({ id, name: suggestionOf(item, place, neededOn) }));
  if (!ticked.length) return { way, accepted: 0, left: {} };
  const supplier = way === 'order' && random() < 0.5 ? places.market!.suppliers.find(({ active = true }) => active)!.code : undefined;

  const answer = await room.call(by, 'POST', `/actions/erp_suggestion/erp_${way}_suggestions`, {
    params: { ...(supplier ? { supplier: room.idOf(supplier) } : {}), _selectedIds: ticked.map(({ name }) => inApp.get(name)!.id) },
  });
  if (!answer.ok) expect(answer).toMatchObject({ code: 'SUGGESTIONS_NOT_ACCEPTED' });
  if (supplier && !(await room.rows('erp_supplier', { id: room.idOf(supplier) }))[0].active) {
    // Rule 263: one that the story has made inactive since is refused, and nothing is made. The second calculation begins its answer in the same words.
    expect(answer).toMatchObject({ ok: false, message: expect.stringContaining(`${supplier} is inactive`) });
    expect(model.planning.accept(way, ticked.map(({ id }) => id), as, { supplier })).toMatchObject({ ok: false, says: `${supplier} is inactive` });
    const open = new Map((await room.rows('erp_suggestion')).map(({ id, status }) => [id, status]));
    expect(ticked.filter(({ name }) => open.get(inApp.get(name)!.id) !== 'open')).toEqual([]);
    return { way, accepted: 0, left: { 'inactive supplier': ticked.length } };
  }
  const expected = model.planning.accept(way, ticked.map(({ id }) => id), as, { supplier });
  if (!expected.ok) throw new Error(`The second calculation refuses: ${JSON.stringify(expected)}`);
  const after = new Map((await room.rows('erp_suggestion')).map((row) => [row.id, row]));
  const accepted = ticked.map(({ id, name }) => ({ id, name, row: after.get(inApp.get(name)!.id)! })).filter(({ row }) => row.status === 'accepted');
  const left = new Map(expected.left.map(({ id, why }) => [id, why]));
  const context = `${way} ${ticked.map(({ name }) => name).join(', ')}: ${answer.message ?? ''} ${JSON.stringify(expected.left)}`;
  expect(accepted.map(({ name }) => name).sort(), context).toEqual(ticked.filter(({ id }) => !left.has(id)).map(({ name }) => name).sort());

  // Which draft of the app is which of the second calculation. What is on them is compared after the next step of the story.
  const documentOf = new Map(model.planning.suggestions().map(({ id, document }) => [id, document]));
  for (const { id, name, row } of accepted) {
    const document = documentOf.get(id)!;
    expect(row[made], name).toBeTruthy();
    if (way === 'order') knowOrder(document, 'purchase', row[made]);
    else (way === 'make' ? workOrders : requests).set(document, row[made]);
  }
  if (way === 'request' && accepted.length) {
    const inModel = model.planning.request(as).lines.map(({ line, item, warehouse, quantity, neededBy }) => ({ name: `${as}/${line}`, asks: String([item, warehouse, Number(quantity), neededBy]) }));
    const lines = (await room.rows('erp_purchase_request_line', { purchase_request: requests.get(as) }))
      .map((line) => ({ id: line.id as string, asks: String([room.codeOf(line.item), room.codeOf(line.warehouse), Number(line.quantity), String(line.needed_by).slice(0, 10)]) }));
    expect(lines.map(({ asks }) => asks).sort()).toEqual(inModel.map(({ asks }) => asks).sort());
    for (const { id, asks } of lines) {
      const [{ name }] = inModel.splice(inModel.findIndex((line) => line.asks === asks), 1);
      acceptedLines.set(id, name);
    }
  }
  const reasons: Record<string, number> = {};
  for (const why of left.values()) reasons[LEFT[why] ?? why] = (reasons[LEFT[why] ?? why] ?? 0) + 1;
  if (answer.ok) {
    const { made: _, ...said } = answer.data.result ?? answer.data;
    expect(Object.keys(said).sort(), context).toEqual(Object.keys(reasons).sort());
  }
  return { way, accepted: accepted.length, left: reasons };
};

/** The second calculation knows the requests of the plan beside those of a story (test/oracle/README.md), so the story goes on without them. */
const deleteRequests = async ({ room }: Pick<Stage, 'room'>, model: Model) => {
  const engine = room.stack.kernel.getService<any>('objectql');
  for (const [name, id] of requests) {
    await engine.delete('erp_purchase_request', { where: { id }, context: { isSystem: true } });
    model.planning.deleteRequest(name);
    requests.delete(name);
  }
  acceptedLines.clear();
};
/** As the story knows them, also after two plans that differ: the next story begins with the same items. */
const byLevelAgain = async ({ room }: Pick<Stage, 'room'>, model: Model, places: World) => {
  const engine = room.stack.kernel.getService<any>('objectql');
  for (const { code } of places.items.filter(({ kind = 'stock' }) => kind === 'stock')) {
    await engine.update('erp_item', { id: room.idOf(code), planned_by: 'level' }, beneath);
    model.planning.saveItem({ item: code, planned: 'by level' });
  }
};

/** As the app has them after a run: what is suggested on which days. */
const openIn = async ({ room }: Pick<Stage, 'room'>) =>
  (await room.rows('erp_suggestion')).filter(({ status }) => status === 'open')
    .map((row) => `${suggestionOf(row.item_code, room.codeOf(row.warehouse), row.needed_on)} from ${String(row.start_on).slice(0, 10)}: ${row.kind} ${Number(row.quantity)}`).sort();

/**
 * The plan of both, every so many steps. With `accepting`, a number to choose with, people also accept some of it: at once, after which every other suggestion of the next plan is as it was
 * (rule 265), and again so many steps later, when the story has changed what is there and needed.
 */
export const whenAsked = (everySteps: number, { accepting }: { accepting?: number } = {}): Meanwhile => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  let told: Model | undefined;
  let random = () => 0;
  let press = 0;
  return {
    everySteps,
    look: async (stage, model, places) => {
      const tell = (what: string, said: unknown) => process.env.STORIES && console.log(what, JSON.stringify(said));
      const byItself = places.warehouses[1];
      try {
        if (accepting === undefined) return tell('plan', await planBoth(stage, model, places));
        if (told !== model) {
          [told, random, press] = [model, chooser(accepting), 0];
          await stage.room.stack.kernel.getService<any>('objectql').update('erp_warehouse', { id: stage.room.idOf(byItself), planned: 'by_itself' }, beneath);
          model.planning.saveWarehouse(byItself, 'by itself');
        } else {
          await byNeed(stage, model, places);
          tell('accepted later', await acceptBoth(stage, model, places, random, `A${++press}`));
        }
        tell('plan', await planBoth(stage, model, places));
        expect(model.planning.run()).toMatchObject({ ok: true });
        const before = await openIn(stage);
        const { accepted, ...others } = await acceptBoth(stage, model, places, random, `A${++press}`);
        tell('accepted at once', { accepted, ...others });
        const rest = await openIn(stage);
        expect(before.length - rest.length).toBe(accepted);
        await planBoth(stage, model, places);
        expect(model.planning.run()).toMatchObject({ ok: true });
        expect(await openIn(stage)).toEqual(rest);
        await deleteRequests(stage, model);
      } finally {
        await byLevelAgain(stage, model, places);
      }
    },
  };
};
