import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import type { Bill } from '../../oracle/making';
import { createModel, type Model } from '../../oracle/model';
import { dice, nameOnFailure, settle, world } from '../../oracle/story';
import { BILL, LINE, OPERATION, openBench } from './bench';

/** How many stories, and from which seed: `STORIES=40 FROM_SEED=100 pnpm vitest run test/making/bills/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 3) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
const LENGTH = 100;
/** Few, so that they get several versions and lead back to each other. */
const PRODUCTS = ['FRAM', 'TABL', 'VARN', 'LAMP'];

/**
 * Random bills of materials, typed in and changed one record at a time, activated and made anew, while units and items change under them. After every step the
 * app and the second calculation (test/oracle/README.md) have given the same answer and hold the same bills.
 */
describe('Random bills of materials come out as the second calculation has them', () => {
  const today = day();
  const places = world(today, false, true);
  const items = places.items.filter(({ kind }) => kind !== 'service');
  const unitOf = (name: string) => `STORY_${name.toUpperCase()}`;
  const nameOfUnit = (code: string) => code.slice('STORY_'.length).toLowerCase();
  let bench: Awaited<ReturnType<typeof openBench>>;

  beforeAll(async () => {
    bench = await openBench();
    const admin = await bench.stack.signIn();
    for (const name of new Set(items.flatMap(({ unit, units = {} }) => [unit, ...Object.keys(units)])))
      expect((await bench.stack.apiAs(admin, 'POST', '/data/sys_unit', { code: unitOf(name), label: name, dimension: 'package' })).status).toBe(201);
    for (const { code, unit, decimals, batches = false } of items)
      bench.know(code, (await bench.create('masterData', 'erp_item', { code, name: code, base_unit: unitOf(unit), decimals, batch_tracked: batches })).id);
  });
  afterAll(() => bench?.close());
  beforeEach(async () => {
    await bench.empty();
    for (const { code, units = {} } of items) {
      expect(await bench.item(code, { active: true })).toMatchObject({ ok: true });
      for (const { id } of await bench.rows('erp_item_unit', { item: bench.idOf(code) })) await bench.call('masterData', 'DELETE', `/data/erp_item_unit/${id}`);
      for (const [unit, holds] of Object.entries(units)) await bench.create('masterData', 'erp_item_unit', { item: bench.idOf(code), unit: unitOf(unit), base_units_per_unit: Number(holds) });
    }
  });

  /** The bills of the app and of the model, written alike. */
  const inApp = async (names: Map<string, string>) => {
    const [bills, lines, operations] = [await bench.rows(BILL), await bench.rows(LINE), await bench.rows(OPERATION)];
    const numbers = new Map(operations.map(({ id, operation_number }) => [id, operation_number]));
    return Object.fromEntries(bills.map((bill) => [names.get(bill.id), {
      item: bench.codeOf(bill.item), version: bill.version, status: bill.status, makes: Number(bill.makes), mayExceed: Number(bill.may_exceed_percent),
      lines: lines.filter((line) => line.bill === bill.id).sort((a, b) => a.line_number - b.line_number).map((line) => [
        line.line_number, bench.codeOf(line.item), Number(line.quantity), nameOfUnit(line.unit), Number(line.waste_percent), line.how_taken, line.operation ? numbers.get(line.operation) : null,
        line.base_quantity == null ? null : Number(line.base_quantity),
      ]),
      operations: operations.filter((one) => one.bill === bill.id).map((one) => JSON.stringify([one.operation_number, one.name, Number(one.setup_minutes), Number(one.minutes), Boolean(one.reported)])).sort(),
    }]));
  };
  const inModel = ({ making }: Model) => Object.fromEntries(making.bills().map((id) => {
    const { item, version, status, makes, mayExceed, lines, operations } = making.bill(id);
    return [id, {
      item, version, status, makes: Number(makes), mayExceed: Number(mayExceed),
      lines: [...lines].sort((a, b) => a.line - b.line).map((line) => [
        line.line, line.item, Number(line.quantity), line.unit, Number(line.waste), line.how.replaceAll(' ', '_'), line.operation, line.baseQuantity === null ? null : Number(line.baseQuantity),
      ]),
      operations: operations.map((one) => JSON.stringify([one.number, one.name, Number(one.setup), Number(one.minutes), one.reported])).sort(),
    }];
  }));

  it.each(SEEDS)('seed %i', async (seed) => {
    nameOnFailure({ seed }, 'bills');
    const { between, chance, pick } = dice(seed);
    const model = createModel({ now: () => Date.now() });
    settle(model, { ...places, workshop: undefined });
    const { making } = model;
    /** By the name that the story gives a bill: its id in the app, and the ids of its lines and operations by their numbers in the model. */
    const known = new Map<string, { id: string; lines: Map<number, string>; operations: Map<number, string> }>();
    const units = new Map(items.map(({ code, unit, units = {} }) => [code, { base: unit, others: { ...units } as Record<string, string> }]));
    let [accepted, refused] = [0, 0];

    const compare = async (ok: boolean, expected: { ok: boolean }, step: string) => {
      expect(ok, `${step}: the second calculation says ${JSON.stringify(expected)}`).toBe(expected.ok);
      expect(await inApp(new Map([...known].map(([name, { id }]) => [id, name]))), step).toEqual(inModel(model));
      if (ok) accepted++;
      else refused++;
    };
    const post = (object: string, values: Record<string, unknown>) => bench.call('production', 'POST', `/data/${object}`, values);
    const amount = (code: string) => {
      const { decimals } = items.find((item) => item.code === code)!;
      return chance(0.08) ? pick(['0', '0.5', '0.00001', '1.333']) : String(between(1, 40) / (decimals > 0 ? 8 : 1));
    };
    const newLine = () => {
      const code = chance(0.3) ? pick(PRODUCTS) : pick(items).code;
      const others = Object.keys(units.get(code)!.others);
      const unit = others.length > 0 && chance(0.4) ? pick(others) : chance(0.03) ? 'piece' : undefined;
      return { item: code, quantity: amount(code), unit, waste: String(between(0, 2000) / 100), how: chance(0.2) ? pick(['by hand', 'when reported'] as const) : undefined };
    };
    const lineInApp = ({ item, quantity, unit, waste, how }: ReturnType<typeof newLine>) => ({
      item: bench.idOf(item), quantity: Number(quantity), waste_percent: Number(waste), ...(unit ? { unit: unitOf(unit) } : {}), ...(how ? { how_taken: how.replaceAll(' ', '_') } : {}),
    });
    /** The bill as it would be saved again. */
    const again = (name: string): Bill & Required<Pick<Bill, 'operations'>> => {
      const { item, makes, mayExceed, lines, operations } = making.bill(name);
      return {
        id: name, item, makes, mayExceed,
        lines: lines.map(({ line, item: code, quantity, unit, waste, how, operation }) => ({ line, item: code, quantity, unit, waste, how, operation: operation ?? undefined })),
        operations: operations.map(({ line, number, name: called, setup, minutes, reported }) => ({ line, number, name: called, setup, minutes, reported })),
      };
    };

    for (let i = 0; i < LENGTH; i++) {
      const names = making.bills();
      const drafts = names.filter((name) => making.bill(name).status === 'draft');
      const steps: [weight: number, step: () => Promise<void>][] = [
        [names.length < 25 ? 10 : 0, async () => {
          const [name, item] = [`B${i}`, pick(PRODUCTS)];
          const bill = { id: name, item, makes: chance(0.05) ? pick(['0', '0.5', '-1']) : String(between(1, 48)), mayExceed: String(between(0, 500) / 100), lines: [] };
          const answer = await post(BILL, { item: bench.idOf(item), makes: Number(bill.makes), may_exceed_percent: Number(bill.mayExceed) });
          if (answer.ok) known.set(name, { id: answer.data.record?.id ?? answer.data.id, lines: new Map(), operations: new Map() });
          await compare(answer.ok, making.saveBill(bill), `${i} a bill of ${item} that makes ${bill.makes}`);
        }],
        [names.length > 0 ? 25 : 0, async () => {
          const name = pick(names);
          const { id } = known.get(name)!;
          await compare((await bench.activate(id)).ok, making.activate(name), `${i} activate ${name}`);
        }],
        [names.length > 0 ? 8 : 0, async () => {
          const name = pick(names);
          const answer = await bench.newVersion(known.get(name)!.id);
          const as = `V${i}`;
          if (answer.ok) {
            const [lines, operations] = [await bench.linesOf(answer.data.id), await bench.operationsOf(answer.data.id)];
            known.set(as, { id: answer.data.id, lines: new Map(lines.map((line) => [line.line_number, line.id])), operations: new Map() });
            const expected = making.newVersion(name, as);
            // The model numbers operations as they were added, the app has only the number that a person gives. An activated bill has none twice.
            const { operations: copied } = making.bill(as);
            for (const one of operations) known.get(as)!.operations.set(copied.find(({ number }) => number === one.operation_number)!.line, one.id);
            await compare(true, expected, `${i} ${name} as ${as}`);
          } else await compare(false, making.newVersion(name, as), `${i} ${name} as ${as}`);
        }],
        [drafts.length > 0 ? 45 : 0, async () => {
          const name = pick(drafts);
          const { id, lines, operations } = known.get(name)!;
          const bill = again(name);
          // A unit holds something else since: the model checks every line whenever a bill is saved, the app only the one that is saved.
          if (!making.saveBill(bill).ok) return compare((await bench.activate(id)).ok, making.activate(name), `${i} activate ${name}, a line of which does not fit any more`);
          const line = bill.lines.length > 0 ? pick(bill.lines) : undefined;
          const operation = bill.operations.length > 0 ? pick(bill.operations) : undefined;
          let added: string | undefined;
          const isNamed = (number: number) => bill.lines.some((one) => one.operation === number);
          const [does, call] = pick<[string, () => Promise<{ ok: boolean }>]>([
            ...Array<[string, () => Promise<{ ok: boolean }>]>(4).fill(['a new line', async () => {
              const another = newLine();
              bill.lines.push(another);
              const answer = await post(LINE, { bill: id, ...lineInApp(another) });
              if (answer.ok) {
                const [last] = (await bench.linesOf(id)).slice(-1);
                lines.set(last.line_number, last.id);
              }
              return answer;
            }]),
            ['a new operation', async () => {
              const another = { number: chance(0.1) && operation ? operation.number : (Math.max(0, ...bill.operations.map(({ number }) => number)) || 0) + 10, name: `Step ${i}`, setup: between(0, 9), minutes: between(0, 90) / 4, reported: chance(0.4) };
              bill.operations.push(another);
              const { number: operation_number, name: called, setup: setup_minutes, minutes, reported } = another;
              const answer = await post(OPERATION, { bill: id, operation_number, name: called, setup_minutes, minutes, reported });
              if (answer.ok) added = answer.data.record?.id ?? answer.data.id;
              return answer;
            }],
            ...(line ? [
              ['another quantity', () => {
                line.quantity = amount(line.item);
                return bench.edit(LINE, lines.get(line.line!)!, { quantity: Number(line.quantity) });
              }],
              ['another item', () => {
                const { item, quantity, unit, waste } = newLine();
                Object.assign(line, { item, quantity, unit, waste });
                return bench.edit(LINE, lines.get(line.line!)!, { ...lineInApp({ item, quantity, unit, waste, how: undefined }), unit: unit ? unitOf(unit) : null });
              }],
              ['how it is taken', () => {
                line.how = pick(['by hand', 'when reported'] as const);
                return bench.edit(LINE, lines.get(line.line!)!, { how_taken: line.how.replaceAll(' ', '_') });
              }],
              ['a line less', () => {
                bill.lines.splice(bill.lines.indexOf(line), 1);
                return bench.call('production', 'DELETE', `/data/${LINE}/${lines.get(line.line!)}`);
              }],
              ...(operation && bill.operations.filter(({ number }) => number === operation.number).length === 1 ? [['the operation that uses it', () => {
                line.operation = operation.number;
                return bench.edit(LINE, lines.get(line.line!)!, { operation: operations.get(operation.line!) });
              }]] : []),
            ] as [string, () => Promise<{ ok: boolean }>][] : []),
            ...(operation ? [
              ['the mark of an operation', () => {
                operation.reported = !operation.reported;
                return bench.edit(OPERATION, operations.get(operation.line!)!, { reported: operation.reported });
              }],
              ...(isNamed(operation.number) ? [] : [['an operation less', () => {
                bill.operations.splice(bill.operations.indexOf(operation), 1);
                return bench.call('production', 'DELETE', `/data/${OPERATION}/${operations.get(operation.line!)}`);
              }]]),
            ] as [string, () => Promise<{ ok: boolean }>][] : []),
            ['what it makes', () => {
              bill.makes = chance(0.1) ? '0.5' : String(between(1, 60));
              return bench.edit(BILL, id, { makes: Number(bill.makes) });
            }],
          ]);
          const { ok } = await call();
          const expected = making.saveBill(bill);
          if (added) operations.set(making.bill(name).operations.find(({ line: number }) => !operations.has(number))!.line, added);
          await compare(ok, expected, `${i} ${name}, ${does}: ${JSON.stringify(bill)}`);
        }],
        [4, async () => {
          const { code } = pick(items);
          const active = chance(0.7);
          await compare((await bench.item(code, { active })).ok, model.saveItem({ ...items.find((item) => item.code === code)!, active }), `${i} ${code} is ${active ? 'active' : 'inactive'}`);
        }],
        [4, async () => {
          const { code } = pick(items.filter(({ units: others = {} }) => Object.keys(others).length > 0));
          const { others } = units.get(code)!;
          const unit = pick(Object.keys(items.find((item) => item.code === code)!.units!));
          const [row] = await bench.rows('erp_item_unit', { item: bench.idOf(code), unit: unitOf(unit) });
          if (row && chance(0.4)) {
            delete others[unit];
            return compare((await bench.call('masterData', 'DELETE', `/data/erp_item_unit/${row.id}`)).ok, model.deleteUnit(code, unit), `${i} ${code} loses ${unit}`);
          }
          const holds = pick(['8', '50', '2.5']);
          others[unit] = holds;
          const answer = row
            ? await bench.call('masterData', 'PATCH', `/data/erp_item_unit/${row.id}`, { base_units_per_unit: Number(holds) })
            : await bench.call('masterData', 'POST', '/data/erp_item_unit', { item: bench.idOf(code), unit: unitOf(unit), base_units_per_unit: Number(holds) });
          await compare(answer.ok, model.saveUnit(code, unit, holds), `${i} ${unit} of ${code} holds ${holds}`);
        }],
      ];
      let roll = between(1, steps.reduce((sum, [weight]) => sum + weight, 0));
      await steps.find(([weight]) => (roll -= weight) <= 0)![1]();
    }
    // It was a story of something.
    expect(accepted).toBeGreaterThan(LENGTH / 2);
    expect(refused).toBeGreaterThan(5);
    await bench.holds();
  }, 120_000);
});
