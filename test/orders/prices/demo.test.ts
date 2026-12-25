import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import config from '../../../objectstack.config';
import { masterData } from '../../../src/data/master-data';
import { prices } from '../../../src/data/orders/prices';
import { bootLoaded } from '../../kit/boot';

/** What the demo company charges and is charged. Two warehouses need a keeper, whom `bootStack` does not create, and nothing here names one. */
describe('The prices of Maple Lane Furniture', () => {
  const data = [...masterData.filter(({ object }) => object !== 'erp_warehouse'), ...prices];
  let stack: VerifyStack;
  beforeAll(async () => {
    stack = await bootLoaded({ ...config, data });
  });
  afterAll(() => stack?.stop());

  it('the rules accept every one of them', async () => {
    const count = (object: string) => prices.filter((seed) => seed.object === object).reduce((sum, { records }) => sum + records.length, 0);
    for (const object of ['erp_sales_price', 'erp_supplier_item', 'erp_customer_address']) expect((await stack.rows(object)).length, object).toBe(count(object));
    const items = await stack.rows('erp_item');
    expect(items.filter(({ kind }) => kind === 'service').map(({ code }) => code).sort()).toEqual(['SRV-ASM', 'SRV-CNC', 'SRV-DLV']);
    const codes = new Map(items.map(({ id, code }) => [id, code]));
    for (const object of ['erp_sales_price', 'erp_supplier_item']) for (const row of await stack.rows(object)) expect(row.item_code).toBe(codes.get(row.item));
  });

  it('every item that is sold has a price, and every material somebody who sells it', async () => {
    const of = async (object: string) => new Set((await stack.rows(object)).map(({ item_code }) => item_code));
    const [sold, bought] = [await of('erp_sales_price'), await of('erp_supplier_item')];
    const codes = (await stack.rows('erp_item')).map(({ code }) => String(code));
    expect(codes.filter((code) => /^(DSK|TBL|CHR|SHF|CAB)-/.test(code) && !sold.has(code))).toEqual([]);
    expect(codes.filter((code) => /^(BRD|EDG|SCR|DOW|HNG|RUN|HDL|OIL|GLU|PCK)-/.test(code) && !bought.has(code))).toEqual([]);
  });
});
