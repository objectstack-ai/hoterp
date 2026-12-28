import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Answer } from '../../kit/app';
import { openTheOnly } from '../../../src/logic/only-draft';
import { crediting } from '../credits/acts';
import { creditingFromSuppliers } from '../credits/supplier-acts';
import { billing } from './acts';
import { openBillingFromSuppliers } from './supplier-acts';

/** Where the page goes after a button that made drafts: hoterp#617. What the dialogs say is in the examples; that the page opens is in test/browser/to-the-draft.spec.ts. */
const openBoth = async () => {
  const bought = await openBillingFromSuppliers();
  const billed = billing(bought);
  const sold = { ...bought, ...billed };
  return { office: bought, bought: { ...bought, ...creditingFromSuppliers(bought) }, sold: { ...sold, ...crediting(sold) } };
};
let both: Awaited<ReturnType<typeof openBoth>>;
beforeAll(async () => { both = await openBoth(); });
afterAll(() => both?.office.close());
beforeEach(() => both.office.empty());

const DESK = [{ item: 'DESK', quantity: 10, price: 100 }];
/** What a press answered: how many drafts, and where the page goes. */
const after = ({ ok, message, data }: Answer) => {
  if (!ok) throw new Error(message);
  return [(data.drafts ?? data.made).length, data.redirectUrl ?? null, data.openIn ?? null];
};
const to = (object: string, id: string) => [1, `/apps/app.objectstack.hoterp/${object}/record/${id}`, 'self'];

describe('A draft that is alone opens', () => {
  it.each(['order', 'lines'] as const)('after Bill and Credit for a supplier, from the %s', async (from) => {
    const { bought } = both;
    const order = await bought.bought({ lines: DESK });
    const on = from === 'order' ? order : order.lines;
    const receipt = await bought.came(order.lines[0], 10);
    const billed = await bought.bill(on);
    const [bill] = billed.data.drafts;
    expect(after(billed)).toEqual(to('erp_purchase_bill', bill.id));
    await bought.posted(bill);

    await bought.back(receipt, 2);
    const credited = await bought.credit(on);
    expect(after(credited)).toEqual(to('erp_purchase_bill', credited.data.drafts[0].id));
  });

  it('after Bill and Credit for a customer', async () => {
    const { sold } = both;
    const order = await sold.ordered({ lines: DESK });
    const delivery = await sold.delivered(order.lines[0], 4);
    const billed = await sold.bill(order);
    expect(after(billed)).toEqual(to('erp_sales_bill', billed.data.drafts[0].id));
    await sold.posted(billed.data.drafts[0]);
    await sold.back(delivery, 1);
    const credited = await sold.credit(order);
    expect(after(credited)).toEqual(to('erp_sales_bill', credited.data.drafts[0].id));
  });

  it('after Pay on ticked payables', async () => {
    const { bought } = both;
    for (const quantity of [4, 6]) {
      const order = await bought.bought({ lines: [{ item: 'DESK', quantity, price: 100 }] });
      await bought.came(order.lines[0], quantity);
      await bought.billed(order);
    }
    const paid = await bought.pay((await bought.openItems()).map(({ id }) => id));
    expect(after(paid)).toEqual(to('erp_supplier_payment', paid.data.drafts[0].id));
  });
});

describe('The dialog stays', () => {
  it('with several drafts, and when something was left out', async () => {
    const { bought } = both;
    const [first, second] = [await bought.bought({ lines: DESK }), await bought.bought({ with: 'PAINTCO', lines: DESK })];
    for (const [order, party] of [[first, 'MILL'], [second, 'PAINTCO']] as const) await bought.came(order.lines[0], 5, { with: party });
    expect(after(await bought.bill([first, second]))).toEqual([2, null, null]);

    // What came since is on a new draft, and the dialog names the one that has the rest.
    const third = await bought.bought({ lines: DESK });
    await bought.came(third.lines[0], 5);
    expect(after(await bought.bill([first, third]))).toEqual([1, null, null]);
  });

  it('when one of the ticked rows got nothing, though the dialog has no field for it', () => {
    const made = [{ id: 'a' }];
    expect(openTheOnly('erp_purchase_bill', made, { drafts: made, on_drafts: undefined, succeeded: ['1', '2'], failed: [] }, 'drafts')).toHaveProperty('redirectUrl');
    expect(openTheOnly('erp_purchase_bill', made, { drafts: made, succeeded: ['1'], failed: [{ id: '2', message: 'Nothing is to bill.' }] }, 'drafts')).not.toHaveProperty('redirectUrl');
    expect(openTheOnly('erp_purchase_bill', made, { drafts: made, not_settled: [{ line: 1 }] }, 'drafts')).not.toHaveProperty('redirectUrl');
  });
});
