/**
 * The random stories of the other stages in a company whose goods lie on shelves, for the test kit of part 7E: nothing that is asked of a warehouse as a whole may
 * change by it (rule 384). `onShelves` gives a model that puts a shelf on every line that needs one, and otherwise answers as the one it works on.
 *
 * Each warehouse has a first shelf, where everything is brought back to before a step, and two more, over which its goods are scattered with `scatter`.
 */
import type { Answer, Model } from './model';

type Lines = { line?: number; item?: string; hold?: string; shelf?: string | null; toShelf?: string | null }[];
const NAMES = ['1', '2', '3'];
const first = (warehouse: string) => `${warehouse}-1`;
const plain = (answer: Answer) => {
  if (!answer.ok) throw new Error(`Putting goods on shelves: ${JSON.stringify(answer)}`);
};

export function onShelves(model: Model, warehouses: string[], items: { code: string; kind?: string }[]) {
  const { shelves, quality, making, converting } = model;
  for (const warehouse of warehouses) {
    plain(shelves.save({ id: warehouse, warehouse }));
    for (const name of NAMES) plain(shelves.save({ id: `${warehouse}-${name}`, warehouse, standsIn: warehouse }));
    for (const { code, kind } of items) if (kind !== 'service') plain(shelves.setUsual(code, warehouse, first(warehouse)));
  }
  const has = (warehouse?: string | null): warehouse is string => !!warehouse && warehouses.includes(warehouse);
  const on = (warehouse: string | undefined | null, hold?: string) => (has(warehouse) && hold === undefined ? { shelf: first(warehouse) } : {});
  const isGoods = (item: string) => items.find(({ code }) => code === item)?.kind !== 'service';
  const put = <L extends Lines[number]>(lines: L[], warehouse?: string | null) => lines.map((line) => ({ ...line, ...on(warehouse, line.hold) }));
  /** The hold of a line that a decision wrote: `save` learns it from the draft that is there. */
  const holdsOf = (read: () => Lines) => {
    try {
      return new Map(read().flatMap(({ line, hold }) => (hold === undefined ? [] : [[line, hold] as const])));
    } catch {
      return new Map<number | undefined, string>();
    }
  };

  type Saved = Parameters<Model['save']>[0];
  const movement = (one: Saved): Saved => {
    const holds = holdsOf(() => model.movement(one.id).lines);
    return {
      ...one, lines: one.lines.map((line) => ({
        ...line, ...on(one.type === 'receipt' ? one.to : one.from, holds.get(line.line)), ...(one.type === 'transfer' && has(one.to) ? { toShelf: first(one.to) } : {}),
      })),
    };
  };
  const document = (one: Parameters<Model['saveDocument']>[0]) => ({
    ...one, lines: one.lines.map((line) => {
      const ordered = model.order(line.order).lines.find((its) => its.line === line.orderLine);
      return ordered && isGoods(ordered.item) && !('operation' in ordered) ? { ...line, ...on(one.warehouse) } : line;
    }),
  });
  const back = (one: Parameters<Model['saveReturn']>[0]) => {
    const holds = holdsOf(() => model.document(one.id).lines);
    const { lines, warehouse } = model.document(one.of);
    return { ...one, lines: one.lines.map((line) => (isGoods(lines.find((its) => its.line === line.returns)?.item ?? '') ? { ...line, ...on(one.warehouse ?? warehouse, holds.get(line.line)) } : line)) };
  };
  const issue = (one: Parameters<typeof making.saveIssue>[0]) => {
    const holds = holdsOf(() => making.issue(one.id).lines);
    return { ...one, lines: one.lines.map((line) => ({ ...line, ...on(one.warehouse, holds.get(line.line)) })) };
  };

  /** Drafts that a button made have no shelf: a person names it before posting. */
  const lacks = (lines: Lines, warehouse?: string | null) => has(warehouse) && lines.some(({ hold, shelf, item }) => hold === undefined && !shelf && isGoods(item!));
  const place = {
    movement: (id: string) => {
      const one = model.movement(id);
      if (one.status === 'draft' && (lacks(one.lines, one.type === 'receipt' ? one.to : one.from) || (one.type === 'transfer' && has(one.to) && one.lines.some(({ toShelf }) => !toShelf)))) plain(model.save(movement(one)));
    },
    document: (id: string) => {
      const one = model.document(id);
      if (one.status !== 'draft' || !lacks(one.lines, one.warehouse)) return;
      if (one.kind === 'return') plain(model.saveReturn(back({ ...one, of: one.of!, lines: one.lines.map((line) => ({ ...line, returns: line.returns! })) })));
      else plain(model.saveDocument(document({ ...one, kind: one.kind })));
    },
    issue: (id: string) => {
      const one = making.issue(id);
      if (one.status === 'draft' && lacks(one.lines, one.warehouse)) plain(making.saveIssue(issue({ ...one, id, operation: one.operation ?? undefined, lines: one.lines.map((line) => ({ ...line, batch: line.batch ?? undefined })) })));
    },
    conversion: (id: string) => {
      const one = converting.conversion(id)!;
      if (one.status === 'draft' && lacks(one.lines, one.warehouse)) plain(converting.save({ ...one, lines: put(one.lines, one.warehouse) }));
    },
  };
  /** *Fill In* turns a line into the base unit when it finds a shelf for it. Where that is not its unit, the shelf is named before. */
  const inOtherUnits = (lines: { item?: string; unit?: string }[]) => lines.some(({ item, unit }) => unit !== undefined && isGoods(item!) && unit !== model.item(item!).unit);

  const shelved: Model = {
    ...model,
    save: (one, by) => model.save(movement(one), by),
    post: (id, by) => (place.movement(id), model.post(id, by)),
    fillBatches: (id, by) => {
      if (inOtherUnits(model.movement(id).lines)) place.movement(id);
      return model.fillBatches(id, by);
    },
    fillDelivery: (id, by) => {
      if (inOtherUnits(model.document(id).lines)) place.document(id);
      return model.fillDelivery(id, by);
    },
    saveDocument: (one, by) => model.saveDocument(document(one), by),
    saveReturn: (one, by) => model.saveReturn(back(one), by),
    postDocument: (id, by) => (place.document(id), model.postDocument(id, by)),
    enter: (id, item, batch, quantity, by) => {
      const { warehouse } = model.count(id);
      return model.enter(id, item, batch, quantity, by, has(warehouse) ? first(warehouse) : null);
    },
    making: {
      ...making,
      saveIssue: (one, by) => making.saveIssue(issue(one), by),
      postIssue: (id, by) => (place.issue(id), making.postIssue(id, by)),
      fillBatches: (id, by) => {
        if (inOtherUnits(making.issue(id).lines)) place.issue(id);
        return making.fillBatches(id, by);
      },
    },
    converting: {
      ...converting,
      save: (one, by) => converting.save({ ...one, lines: put(one.lines, one.warehouse) }, by),
      post: (id, by) => (place.conversion(id), converting.post(id, by)),
      fillBatches: (id, by) => {
        if (inOtherUnits(converting.conversion(id)!.lines)) place.conversion(id);
        return converting.fillBatches(id, by);
      },
    },
    quality: {
      ...quality,
      holdGoods: (goods, why, by) => quality.holdGoods({ ...goods, ...on(goods.warehouse) }, why, by),
      inspectGoods: (goods, plan, by) => quality.inspectGoods({ ...goods, ...on(goods.warehouse) }, plan, by),
    },
  };

  let carried = 0;
  /** Carries goods to where `target` says, by *Move* and by transfers within the warehouse. Not on a day that is closed. */
  const carry = (target: (row: { item: string; warehouse: string }, index: number) => { shelf: string; quantity: number }[]) => {
    for (const id of [...quality.inspections(), ...quality.holds()]) {
      const one = id.startsWith('IN') ? quality.inspection(id) : quality.hold(id);
      if (!one.isGoods || !has(one.warehouse) || !['open', 'in progress'].includes(one.status)) continue;
      const [{ shelf }] = target(one as { item: string; warehouse: string }, carried);
      if (one.shelf !== shelf && !quality.move(id, shelf).ok) return;
    }
    for (const [index, row] of model.inStock().entries()) {
      if (!has(row.warehouse) || Number(row.usable) <= 0) continue;
      const { usable, warehouse } = row;
      const units = 10 ** items.map((one) => one as { code: string; decimals?: number }).find(({ code }) => code === row.item)!.decimals!;
      let left = Math.round(Number(usable) * units);
      const lines = target(row, index).flatMap(({ shelf, quantity }, at, all) => {
        const given = at === all.length - 1 ? left : Math.round(quantity * left);
        left -= given;
        return given === 0 || shelf === row.shelf ? [] : [{ item: row.item, ...(row.batch === null ? {} : { batch: row.batch }), quantity: given / units, shelf: row.shelf ?? null, toShelf: shelf }];
      });
      if (lines.length === 0) continue;
      const id = `carried ${++carried}`;
      plain(model.save({ id, type: 'transfer', from: warehouse, to: warehouse, lines }));
      if (!model.post(id).ok) return;
    }
  };
  return {
    shelved,
    gather: () => carry(({ warehouse }) => [{ shelf: first(warehouse), quantity: 1 }]),
    scatter: (roll: () => number) => carry(({ warehouse }) => {
      const at = Math.floor(roll() * NAMES.length);
      return NAMES.map((_, index) => ({ shelf: `${warehouse}-${NAMES[(at + index) % NAMES.length]}`, quantity: roll() }));
    }),
  };
}

/** Takes out what only a company with shelves knows, so that the two can be compared. */
export const withoutShelves = <T>(value: T): T => JSON.parse(JSON.stringify(value, (key, one) => (['shelf', 'toShelf', 'says', 'elsewhere'].includes(key) ? undefined : one)) ?? 'null') as T;
