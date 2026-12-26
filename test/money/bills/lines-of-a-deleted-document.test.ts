import { describe, expect, it } from 'vitest';
import { purchaseBillLineSaved, salesBillLineSaved } from '../../../src/logic/money/bills-as-saved';
import { purchaseCreditLineSaved, salesCreditLineSaved } from '../../../src/logic/money/credits-as-saved';
import { materialSaved, operationSaved } from '../../../src/logic/production/orders-as-saved';

/**
 * A document of hundreds of lines is deleted by the platform line by line, and each line runs its hooks. They have nothing to look at then, and a draft order of 250 lines took 11 seconds to delete
 * when they did.
 */
describe('The hooks of a line whose document is deleted', () => {
  const hooks = { materialSaved, operationSaved, salesBillLineSaved, purchaseBillLineSaved, salesCreditLineSaved, purchaseCreditLineSaved };
  const line = { id: 'line', work_order: 'document', sales_bill: 'document', purchase_bill: 'document' };
  /** What the hook of `line` asks for, up to its first question to the database. */
  const asked = async (hook: (ctx: never) => Promise<unknown>, more: object) => {
    const objects: string[] = [];
    const object = (name: string) => {
      objects.push(name);
      throw new Error('asked');
    };
    await hook({ event: 'beforeDelete', input: { id: line.id }, previous: line, user: { id: 'person' }, session: {}, api: { object }, ...more } as never).catch((error: Error) => {
      if (error.message !== 'asked') throw error;
    });
    return objects;
  };

  it.each(Object.entries(hooks))('%s asks for nothing, and does when a person deletes the line', async (_name, hook) => {
    expect(await asked(hook as never, { referentialCascadeDelete: true })).toEqual([]);
    expect((await asked(hook as never, {})).length).toBeGreaterThan(0);
  });
});
