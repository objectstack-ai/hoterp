import { expect, it } from 'vitest';
import { createModel, type Model } from '../../oracle/model';
import { play, settle, story, world } from '../../oracle/story';
import { numbers } from './jobs';

const TODAY = '2026-12-23';

/** What `ORDER_NUMBERS` works out for an order of the model from what was released, reported, issued, returned and taken, beside what the model shows. */
const workedOut = (shown: ReturnType<Model['making']['order']>, places: Map<string, number>) => {
  // The model keeps a draft of less than nothing and plans nothing for it. The app never saves one, so there the numbers start from nothing.
  const quantity = Math.max(0, Number(shown.quantity));
  const order = { id: shown.id, status: shown.status, first_released_at: shown.revision > 0 ? TODAY : null, to_make_quantity: shown.toMake, quantity, bill_makes: shown.makes };
  const operations = shown.operations.map(({ line, number, reported, good, scrapped }) => ({ id: `${line}`, operation_number: number, reported, good_quantity: good, scrapped_quantity: scrapped }));
  const materials = shown.materials.map((one) => ({
    id: `${one.line}`, item: one.item, how_taken: one.how.replace(' ', '_'), operation: operations.find(({ operation_number }) => operation_number === one.operation)?.id ?? null,
    base_quantity: one.quantity, waste_percent: one.waste, required_quantity: one.required, issued_quantity: one.issued, returned_quantity: one.returned, taken_quantity: one.taken,
  }));
  // Nothing is on the records yet, so every number is answered.
  const { order: head, operations: steps, materials: lines } = numbers.numbersOf({ order, operations, materials, decimals: places } as never);
  return {
    app: {
      made: head.made_quantity, open: head.open_quantity,
      operations: shown.operations.map((operation, i) => [steps[i].ready_quantity, steps[i].left_to_do_quantity, numbers.plannedMinutesOf({ setup_minutes: operation.setup, minutes: operation.minutes } as never, order as never)]),
      materials: materials.map((material, i) => [
        numbers.plannedOf(material as never, order as never, places.get(material.item)!), lines[i].used_quantity, lines[i].owed_quantity, lines[i].still_needed_quantity, lines[i].more_than_planned_quantity,
      ]),
    },
    model: {
      made: Number(shown.made), open: Number(shown.open),
      operations: shown.operations.map(({ ready, leftToDo, planned }) => [Number(ready), Number(leftToDo), planned]),
      materials: shown.materials.map(({ planned, used, owed, stillNeeded, moreThanPlanned }) => [planned, used, owed, stillNeeded, moreThanPlanned].map(Number)),
    },
  };
};

/** Issues, returns, reports and their reversals are in these stories too, which the app gets from other cards. */
it.each(Array.from({ length: 30 }, (_, i) => i + 1))('seed %i: the numbers of every order after every step are those of the second calculation', (seed) => {
  const moments: number[] = [];
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment });
  const company = world(TODAY, false, true);
  settle(model, company);
  const places = new Map(company.items.map(({ code, decimals }) => [code, decimals]));
  let looked = 0;
  for (const step of story({ seed, today: TODAY, length: 250, making: true })) {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    if (!play(model, step, moments, company).ok) continue;
    for (const id of model.making.orders()) {
      const { app, model: expected } = workedOut(model.making.order(id), places);
      expect(app, `${id} after ${JSON.stringify(step)}`).toEqual(expected);
      looked++;
    }
  }
  expect(looked).toBeGreaterThan(50);
});
