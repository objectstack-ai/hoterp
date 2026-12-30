import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../../fixtures/config';
import type { Role } from '../../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from '../accounts-office';

/** Rules 58 and 69 of docs/stages/03/design.md: the program works out the tax by rate. A person only types a tax over, on a supplier's bill. */
describe('The rows of the tax by rate are written by the program', () => {
  let office: AccountsOffice;
  let any: Role;
  beforeAll(async () => {
    // A set of a company's own that gives every right on the rows.
    const set = (config.permissions as Record<string, any>[]).find(({ name }) => name === 'erp_accounts')!;
    const all = { allowRead: true, allowCreate: true, allowEdit: true, allowDelete: true };
    const own = { ...set, name: 'own_tax', label: 'Own Tax', isDefault: false, objects: { ...set.objects, erp_sales_bill_tax: all, erp_purchase_bill_tax: all } };
    office = await openAccountsOffice({ ...config, permissions: [...config.permissions!, own] } as unknown as typeof config);
    any = 'own-tax@example.com' as Role;
    (office.tokens as Record<string, unknown>)[any] = await office.stack.signUp(any);
    const [{ id: user_id }] = await office.rows('sys_user', { email: any });
    await office.stack.seed('sys_user_permission_set', [{ user_id, permission_set: 'own_tax' }]);
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());

  it.each(['sales', 'purchase'] as const)('nobody makes, moves or deletes one of a %s bill over the API, whatever their set gives', async (side) => {
    const [bill, object] = [`${side}_bill`, `erp_${side}_bill_tax`];
    const lines = [{ price: 5, tax: await office.rate(10) }];
    const draft = side === 'sales' ? await office.draftSalesBill({ lines }) : await office.draftPurchaseBill({ lines });
    const before = await office.rows(object);
    expect(before).toHaveLength(1);
    const [{ id, tax_rate }] = before;
    const row = { [bill]: draft.id, tax_rate, tax: 100 };
    const ask = (method: string, path: string, values?: unknown) => office.call(any, method, `/data/${object}${path}`, values as Record<string, unknown>);
    const tries: [string, string, unknown?][] = [
      ['POST', '', row], ['POST', '/createMany', [row]], ['POST', '/batch', { operation: 'create', records: [{ data: row }] }], ['POST', '/batch', { operation: 'upsert', records: [{ data: row }] }],
      ['POST', '/import', { format: 'json', rows: [row] }], ['DELETE', `/${id}`], ['POST', '/deleteMany', { ids: [id] }], ['POST', '/batch', { operation: 'delete', records: [{ id }] }],
      ...(side === 'sales' ? [['PATCH', `/${id}`, { tax: 0.6 }], ['POST', '/updateMany', { records: [{ id, data: { tax: 0.6 } }] }]] as [string, string, unknown][] : []),
    ];
    for (const [method, path, values] of tries) {
      expect.soft(await ask(method, path, values), `${method} ${path}`).toMatchObject({ ok: false, status: 405 });
      expect.soft(await office.rows(object), `${method} ${path}`).toEqual(before);
    }
    expect(await ask('GET', `/${id}`)).toMatchObject({ ok: true });
  });
});
