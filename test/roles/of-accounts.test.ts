import { definePermissionSet } from '@objectstack/spec/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SalesHome } from '../../src/dashboards/sales-home.dashboard';
import { Customer } from '../../src/objects/customer.object';
import { ItemGroup } from '../../src/objects/item-group.object';
import { Settings } from '../../src/objects/settings.object';
import { Supplier } from '../../src/objects/supplier.object';
import config from '../fixtures/config';
import { PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from '../money/accounts-office';
import { EVERYBODY, withAdministrators, type Person } from './orders-people';

/** What a customer's own administrator could make: it edits customers and names no field. The second one knows *On Hold* too. */
const ownSet = (name: string, systemPermissions: string[] = []) => definePermissionSet({ name, label: name, objects: { erp_customer: { allowRead: true, allowCreate: true, allowEdit: true } }, systemPermissions });
/** *Orders* of EX-03-217: reads orders and customers, and sees neither credit nor what customers owe. */
const ORDERS = definePermissionSet({ name: 'test_reads_orders', label: 'Orders', objects: Object.fromEntries(['erp_customer', 'erp_sales_order', 'erp_sales_order_line'].map((object) => [object, { allowRead: true, viewAllRecords: true }])) });
/** *Payer* of a customer's own making: enters and posts payments to suppliers, and does not see what Settings says of an approval. */
const PAYER = definePermissionSet({
  name: 'test_pays', label: 'Payer', systemPermissions: ['erp_enter_money'],
  objects: Object.fromEntries(['erp_supplier', 'erp_money_account', 'erp_supplier_payment', 'erp_supplier_payment_line', 'erp_settings'].map((object) => [object, { allowRead: true, viewAllRecords: true, allowCreate: true, allowEdit: true }])),
});
/** The same for suppliers. */
const EDITS_SUPPLIERS = ['erp_see_supplier_hold', undefined].map((sees) => definePermissionSet({
  name: sees ? 'test_edits_suppliers_and_holds' : 'test_edits_suppliers', label: 'Edits suppliers', objects: { erp_supplier: { allowRead: true, allowCreate: true, allowEdit: true } }, systemPermissions: sees ? [sees] : [],
}));
const OWN = [...EDITS_SUPPLIERS, PAYER, ownSet('test_edits_customers'), ownSet('test_edits_customers_and_holds', ['erp_see_customer_hold']), ORDERS];

/** The fields of the four records that master data and the accounts manager share. A new one is added here, to whoever writes it. */
const WRITTEN_BY = {
  erp_customer: {
    masterData: ['code', 'name', 'tax_number', 'contact_person', 'phone', 'email', 'billing_address', 'delivery_address', 'currency', 'payment_terms', 'tax_rate', 'active'],
    accountsManager: ['credit_limit', 'on_hold'],
  },
  erp_supplier: {
    masterData: ['code', 'name', 'tax_number', 'contact_person', 'phone', 'email', 'billing_address', 'delivery_address', 'currency', 'payment_terms', 'tax_rate', 'active'],
    accountsManager: ['payments_on_hold', 'payments_held_because', 'payments_held_at'],
  },
  erp_item_group: { masterData: ['name', 'parent_group'], accountsManager: ['sales_account', 'purchase_account'] },
  erp_settings: {
    masterData: ['key', 'main_warehouse', 'too_early_days', 'less_needed_percent', 'reserve_days_ahead', 'remind_stock_after'],
    accountsManager: [
      'remind_accounts_after', 'approve_payments_above', 'approve_bills_above', 'deliver_after_deposit', 'own_documents_too', 'stock_account', 'cost_of_goods_account', 'received_not_billed_account', 'billed_not_here_account', 'delivered_not_billed_account', 'production_account', 'opening_stock_account', 'count_differences_account',
      'scrap_account', 'own_use_account', 'samples_account', 'brought_back_account',
    ],
  },
};

/** The table of *Who may do what* of docs/stages/03/design.md, as far as orders, customers, item groups, exchange rates and Settings go. Bills and payments: test/roles/matrix.test.ts and test/money. */
describe('EX-03-165 The role table, second part, but for the delivery to a customer on hold (rule 85)', () => {
  let office: AccountsOffice & Awaited<ReturnType<typeof withAdministrators>>;
  const at: Record<'settings' | 'group' | 'north' | 'place' | 'rate' | 'order', string> = { settings: '', group: '', north: '', place: '', rate: '', order: '' };
  beforeAll(async () => {
    office = await withAdministrators(await openAccountsOffice({ ...config, permissions: [...config.permissions!, ...OWN] } as typeof config));
    const seed = async (object: string, values: Record<string, unknown>) => `${object}/${(await office.stack.seed(object, [values]))[0].id}`;
    at.settings = await seed('erp_settings', { key: 'settings' });
    at.group = await seed('erp_item_group', { name: 'Furniture' });
    at.north = `erp_customer/${office.idOf('NORTH')}`;
    await office.write('erp_customer', { id: office.idOf('NORTH'), credit_limit: 5000, on_hold: true });
    at.place = await seed('erp_customer_address', { customer: office.idOf('NORTH'), name: 'Yard', address: { street: 'Dock Road 4' } });
    at.rate = `sys_exchange_rate/${(await office.exchange('EUR', 0.9, '2026-01-01')).id}`;
    at.order = `erp_sales_order/${(await office.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 10, price: 180 }] })).id}`;
  });
  afterAll(() => office?.close());

  const now = async (path: string, field: string) => {
    const [object, id] = path.split('/');
    return (await office.rows(object, { id }))[0][field] ?? null;
  };
  /** Changes one field and says whether it was changed: what somebody may not write is refused, or left out. */
  const writes = async (person: Person, path: string, field: string, value: unknown) => {
    const before = await now(path, field);
    expect(before, `${path} ${field}`).not.toEqual(value);
    const { ok } = await office.ask(person, 'PATCH', path, { [field]: value });
    const after = await now(path, field);
    const [object, id] = path.split('/');
    await office.write(object, { id, [field]: before });
    if (!ok) expect(after).toEqual(before);
    return ok && String(after) === String(value);
  };
  /** Somebody new who holds these sets, and Employee as everybody does. */
  const newcomer = async (...sets: string[]) => {
    const email = `${sets.join('-')}@example.com`;
    (office.tokens as Record<string, string>)[email] = await office.stack.signUp(email);
    const [{ id: user_id }] = await office.rows('sys_user', { email });
    for (const permission_set of sets) await office.stack.seed('sys_user_permission_set', [{ user_id, permission_set }]);
    return email as Person;
  };
  /** Whether the record is there for this person, with a value in the field. */
  const reads = async (person: Person, path: string, field: string) => {
    const { ok, data } = await office.ask(person, 'GET', path);
    return ok && (data.record ?? data)[field] != null;
  };

  it.each<[Person, string, boolean[]]>([
    ['accountsManager', 'the accounts, and nothing else of Settings and of an item group', [true, true, false, false]],
    ['masterData', 'everything but the accounts', [false, false, true, true]],
    ['accounts', 'none of it', [false, false, false, false]],
    ['administrator', 'all of it', [true, true, true, true]],
  ])('%s writes %s', async (person, _what, may) => {
    expect([
      await writes(person, at.settings, 'stock_account', '1200'),
      await writes(person, at.group, 'sales_account', '4000'),
      await writes(person, at.settings, 'main_warehouse', office.idOf('MAIN')),
      await writes(person, at.group, 'name', 'Tables'),
    ]).toEqual(may);
  });

  it('master data makes a group without accounts, and none with one', async () => {
    const made = (values: Record<string, unknown>) => office.ask('masterData', 'POST', 'erp_item_group', values);
    expect(await made({ name: 'Chairs' })).toMatchObject({ ok: true });
    expect(await made({ name: 'Lamps', sales_account: '4100' })).toMatchObject({ ok: false, status: 403 });
    expect(await office.rows('erp_item_group', { name: 'Lamps' })).toEqual([]);
  });

  it('whoever reads Settings and groups reads the accounts', async () => {
    await office.write('erp_settings', { id: at.settings.split('/')[1], stock_account: '1200' });
    await office.write('erp_item_group', { id: at.group.split('/')[1], sales_account: '4000' });
    for (const person of ['sales', 'purchasing', 'manager', 'accounts', 'accountsManager', 'masterData'] as const)
      expect([person, await reads(person, at.settings, 'stock_account'), await reads(person, at.group, 'sales_account')]).toEqual([person, true, true]);
  });

  it('exchange rates are read by Accounts, and kept by the accounts manager', async () => {
    const enters = async (person: Person, currency: string) => (await office.ask(person, 'POST', 'sys_exchange_rate', { currency, rate: 2, effective_date: '2026-01-01' })).ok;
    expect([await reads('accounts', at.rate, 'rate'), await enters('accounts', 'CHF'), await writes('accounts', at.rate, 'rate', 0.8)]).toEqual([true, false, false]);
    expect([await enters('accountsManager', 'JPY'), await writes('accountsManager', at.rate, 'rate', 0.8)]).toEqual([true, true]);
    const removes = async (person: Person) => (await office.ask(person, 'DELETE', at.rate)).ok;
    expect([await removes('accounts'), await reads('accounts', at.rate, 'rate'), await enters('accountsManager', 'SEK')]).toEqual([false, true, true]);
    const [{ id: krona }] = await office.rows('sys_exchange_rate', { currency: 'SEK' });
    expect(await office.ask('accountsManager', 'DELETE', `sys_exchange_rate/${krona}`)).toMatchObject({ ok: true });
    for (const person of ['sales', 'purchasing', 'manager', 'masterData', 'clerk', 'employee'] as const) expect([person, await reads(person, at.rate, 'rate'), await enters(person, 'GBP')]).toEqual([person, false, false]);
  });

  it('an accounts manager corrects and deletes an exchange rate that somebody else entered, and nobody else does', async () => {
    const second = await newcomer('erp_accounts_manager');
    const rateOf = async (person: Person, currency: string) => {
      const { ok, data } = await office.ask(person, 'POST', 'sys_exchange_rate', { currency, rate: 2, effective_date: '2026-02-01' });
      expect([person, currency, ok]).toEqual([person, currency, true]);
      return `sys_exchange_rate/${(data.record ?? data).id}`;
    };
    const others = (Object.keys(PERMISSION_SETS) as Role[]).filter((role) => role !== 'accountsManager');
    // Those of the demo company were entered by nobody.
    const [{ id: nobodys }] = await office.stack.seed('sys_exchange_rate', [{ currency: 'PLN', rate: 2, effective_date: '2026-02-01' }]);
    const rates = [['accountsManager', 'NOK', await rateOf('accountsManager', 'NOK')], ['installer', 'DKK', await rateOf('installer', 'DKK')], ['nobody', 'PLN', `sys_exchange_rate/${nobodys}`]] as const;
    for (const [author, currency, rate] of rates) {
      for (const person of others) {
        expect([person, author, await writes(person, rate, 'rate', 3)]).toEqual([person, author, false]);
        expect([person, author, (await office.ask(person, 'DELETE', rate)).ok]).toEqual([person, author, false]);
      }
      expect([author, await writes(second, rate, 'rate', 3), await writes(second, rate, 'effective_date', '2026-02-02')]).toEqual([author, true, true]);
      expect(await office.ask(second, 'DELETE', rate), author).toMatchObject({ ok: true });
      expect(await office.rows('sys_exchange_rate', { currency })).toEqual([]);
    }
    // *HotERP Administrator* holds the set too.
    const rate = await rateOf('accountsManager', 'NOK');
    expect([await writes('administrator', rate, 'rate', 3), (await office.ask('administrator', 'DELETE', rate)).ok]).toEqual([true, true]);
  });

  it('every member reads payment terms and tax rates, and only the accounts manager keeps them', async () => {
    const values = { erp_payment_terms: { name: '30 days', days: 30 }, erp_tax_rate: { name: 'VAT 20', percentage: 20 } };
    for (const [object, one] of Object.entries(values)) {
      const { data } = await office.ask('accountsManager', 'POST', object, one);
      const path = `${object}/${(data.record ?? data).id}`;
      for (const person of EVERYBODY) {
        const keeps = ['accountsManager', 'administrator', 'installer'].includes(person);
        expect([object, person, await reads(person, path, 'name'), await writes(person, path, 'name', `By ${person}`)]).toEqual([object, person, true, keeps]);
      }
    }
  });

  it('Accounts and its manager open the other addresses of a customer, and change none', async () => {
    for (const person of ['accounts', 'accountsManager'] as const) expect([await reads(person, at.place, 'name'), await writes(person, at.place, 'name', 'Shed')]).toEqual([true, false]);
  });

  it('whoever reads a customer sees that it is on hold, and only the accounts manager says so', async () => {
    for (const person of ['clerk', 'manager', 'masterData', 'sales', 'purchasing', 'production', 'accounts', 'inspector'] as const)
      expect([person, await reads(person, at.north, 'on_hold'), await writes(person, at.north, 'on_hold', false)]).toEqual([person, true, false]);
    expect([await reads('accountsManager', at.north, 'on_hold'), await writes('accountsManager', at.north, 'on_hold', false)]).toEqual([true, true]);
  });

  it('nobody else takes a hold off: not whoever administers the installation, and not with a set of their own', async () => {
    const own = await newcomer('test_edits_customers');
    for (const person of ['installer', own] as const) {
      expect(await writes(person, at.north, 'name', 'North Inc.')).toBe(true);
      expect([person, await reads(person, at.north, 'on_hold'), await writes(person, at.north, 'on_hold', false)]).toEqual([person, false, false]);
    }
    // Beside a set of ours, which says that it only reads *On Hold*.
    for (const set of ['erp_stock_clerk', 'erp_stock_manager', 'erp_master_data', 'erp_sales', 'erp_purchasing', 'erp_production', 'erp_accounts', 'erp_inspector', 'erp_quality_manager']) {
      const person = await newcomer(set, 'test_edits_customers_and_holds');
      expect([person, await reads(person, at.north, 'on_hold'), await writes(person, at.north, 'on_hold', false)]).toEqual([person, true, false]);
    }
  });

  it('whoever reads a supplier sees that payments are on hold and why, and only the accounts manager says so', async () => {
    const mill = `erp_supplier/${office.idOf('MILL')}`;
    await office.write('erp_supplier', { id: office.idOf('MILL'), payments_on_hold: true, payments_held_because: 'Two desks were broken' });
    const may = async (person: Person) => [person, await reads(person, mill, 'payments_on_hold'), await reads(person, mill, 'payments_held_because'), await writes(person, mill, 'payments_held_because', 'Another reason')];
    for (const person of ['clerk', 'manager', 'masterData', 'sales', 'purchasing', 'production', 'accounts', 'inspector'] as const) expect(await may(person)).toEqual([person, true, true, false]);
    expect(await may('accountsManager')).toEqual(['accountsManager', true, true, true]);
    // Every set of ours that reads suppliers, beside a set of the customer's own that edits them and names no field, with the capability and without it.
    const readers = config.permissions!.filter((set) => (set.objects as Record<string, { allowRead?: boolean }>).erp_supplier?.allowRead && set.name !== 'erp_accounts_manager').map((set) => set.name);
    expect(readers.length).toBeGreaterThan(10);
    for (const set of readers) for (const own of ['test_edits_suppliers_and_holds', 'test_edits_suppliers']) {
      const person = await newcomer(set, own);
      expect(await may(person)).toEqual([person, true, true, false]);
    }
    for (const person of ['installer', await newcomer('test_edits_suppliers')] as const) {
      expect(await writes(person, mill, 'name', 'Mill Inc.')).toBe(true);
      expect(await may(person)).toEqual([person, false, false, false]);
      expect(await office.ask(person, 'PATCH', mill, { payments_on_hold: false })).toMatchObject({ ok: false });
    }
    expect((await office.rows('erp_supplier', { id: office.idOf('MILL') }))[0].payments_on_hold).toBe(true);
    // What else the accounts manager may not write of a supplier.
    expect(await writes('accountsManager', mill, 'name', 'Mill Ltd.')).toBe(false);
    await office.write('erp_supplier', { id: office.idOf('MILL'), payments_on_hold: false });
  });

  it('somebody with both sets writes all of it', async () => {
    const both = await newcomer('erp_master_data', 'erp_accounts_manager');
    expect([await writes(both, at.north, 'name', 'North Inc.'), await writes(both, at.north, 'credit_limit', 900), await writes(both, at.north, 'on_hold', false)]).toEqual([true, true, true]);
    expect([await writes(both, at.group, 'name', 'Tables'), await writes(both, at.group, 'sales_account', '4100'), await writes(both, at.settings, 'stock_account', '1300')]).toEqual([true, true, true]);
  });

  it('every field of the four records has one of the two who writes it', () => {
    const sets = Object.fromEntries(config.permissions!.map((set) => [set.name, set.fields ?? {}]));
    for (const [object, { fields }] of Object.entries({ erp_customer: Customer, erp_supplier: Supplier, erp_item_group: ItemGroup, erp_settings: Settings })) {
      const { masterData, accountsManager } = WRITTEN_BY[object as keyof typeof WRITTEN_BY];
      expect(Object.keys(fields).sort(), object).toEqual([...masterData, ...accountsManager].sort());
      const written = (set: string) => Object.keys(fields).filter((field) => sets[set][`${object}.${field}`]?.editable).sort();
      expect([object, written('erp_master_data'), written('erp_accounts_manager')]).toEqual([object, [...masterData].sort(), [...accountsManager].sort()]);
    }
  });

  it('the credit limit is read by Sales and Accounts, and written by the accounts manager', async () => {
    const table = { clerk: [false, false], manager: [false, false], masterData: [false, false], purchasing: [false, false], sales: [true, false], accounts: [true, false], accountsManager: [true, true] };
    for (const [person, answer] of Object.entries(table) as [Role, boolean[]][])
      expect([person, await reads(person, at.north, 'credit_limit'), await writes(person, at.north, 'credit_limit', 900)]).toEqual([person, ...answer]);
  });

  it('whoever reads Settings reads from what amount an approval is needed and whether goods wait for the deposit and whether approvers decide their own documents, and only the accounts manager writes it: not whoever administers the installation', async () => {
    await office.write('erp_settings', { id: at.settings.split('/')[1], approve_payments_above: 5000, approve_bills_above: 5000, deliver_after_deposit: false, own_documents_too: false });
    for (const [field, value] of [['approve_payments_above', 900], ['approve_bills_above', 900], ['deliver_after_deposit', true], ['own_documents_too', true]] as const) {
      for (const person of ['clerk', 'manager', 'masterData', 'sales', 'purchasing', 'production', 'accounts'] as const)
        expect([person, field, await reads(person, at.settings, field), await writes(person, at.settings, field, value)]).toEqual([person, field, true, false]);
      expect([field, await reads('installer', at.settings, field), await writes('installer', at.settings, field, value)]).toEqual([field, false, false]);
      expect([field, await reads('accountsManager', at.settings, field), await writes('accountsManager', at.settings, field, value)]).toEqual([field, true, true]);
    }
    // Nor beside a set of the customer's own that edits Settings and names no field.
    for (const set of ['erp_stock_clerk', 'erp_sales', 'erp_accounts']) expect([set, await writes(await newcomer(set, 'test_pays'), at.settings, 'deliver_after_deposit', true)]).toEqual([set, false]);
  });

  it('a set of a customer that does not see that amount is held by it all the same', async () => {
    await office.write('erp_settings', { id: at.settings.split('/')[1], approve_payments_above: 100 });
    const [{ id: money_account }] = await office.stack.seed('erp_money_account', [{ name: 'Bank', kind: 'bank', currency: 'USD' }]);
    const payer = await newcomer('test_pays');
    expect(await reads(payer, at.settings, 'approve_payments_above')).toBe(false);
    const { data } = await office.ask(payer, 'POST', 'erp_supplier_payment', { supplier: office.idOf('MILL'), money_account, amount: 500 });
    const { id } = data.record ?? data;
    expect(await office.press('erp_supplier_payment', 'erp_post_supplier_payment', id, office.as(payer))).toMatchObject({ ok: false, status: 409, code: 'APPROVAL_NEEDED' });
    expect(await office.press('erp_supplier_payment', 'erp_approve_supplier_payment', id, office.as(payer))).toMatchObject({ ok: false, status: 403 });
    await office.write('erp_settings', { id: at.settings.split('/')[1], approve_payments_above: null });
    // The same of a hold on payments to the supplier (rule 95a), which this set does not see either.
    await office.write('erp_supplier', { id: office.idOf('MILL'), payments_on_hold: true, payments_held_because: 'Two desks were broken' });
    expect(await office.press('erp_supplier_payment', 'erp_post_supplier_payment', id, office.as(payer))).toMatchObject({ ok: false, status: 409, code: 'APPROVAL_NEEDED', message: expect.stringContaining('Two desks were broken') });
    await office.write('erp_supplier', { id: office.idOf('MILL'), payments_on_hold: false });
    expect(await office.press('erp_supplier_payment', 'erp_post_supplier_payment', id, office.as(payer))).toMatchObject({ ok: true });
  });

  it('master data makes a customer, who is not on hold, and does not say so', async () => {
    const make = (values: Record<string, unknown>) => office.ask('masterData', 'POST', 'erp_customer', values);
    expect(await make({ code: 'EAST', name: 'East' })).toMatchObject({ ok: true });
    expect((await office.rows('erp_customer', { code: 'EAST' }))[0].on_hold).toBeFalsy();
    expect(await make({ code: 'WEST', name: 'West', on_hold: true })).toMatchObject({ ok: false });
  });

  describe('EX-03-217 The role table, fifth part, but for Take Approval Back (test/money/credit/limit.test.ts)', () => {
    it('a stored statement is for whoever asked for it, and whoever administers the installation reads it and makes none', async () => {
      const ask = (person: Person) => office.press('erp_customer', 'erp_customer_statement', office.idOf('NORTH'), office.as(person));
      const { ok, data } = await ask('accounts');
      expect(ok).toBe(true);
      const statement = `erp_statement/${data.id}`;
      const other = await newcomer('erp_accounts');
      for (const [person, may] of [['accounts', true], [other, false], ['installer', true]] as const) expect([person, (await office.ask(person, 'GET', statement)).ok]).toEqual([person, may]);
      expect(await ask('installer')).toMatchObject({ ok: false, status: 403 });
    });

    // The console leaves a widget out whose question is refused so (`DashboardWidgetSchema` of the platform), and shows every other refusal as an error.
    it('the Sales overview has no list of what is reserved for customers on hold for whoever sees no credit, and no error', async () => {
      const seen = async (person: Person) => Object.fromEntries(await Promise.all(SalesHome.widgets!.map(async ({ id, dataset, dimensions = [], values, filter }) => {
        const { ok, status, code } = await office.call(office.as(person), 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions, measures: values, runtimeFilter: filter } });
        return [id, ok ? 'there' : `${status} ${code}`];
      })));
      const all = Object.fromEntries(SalesHome.widgets!.map(({ id }) => [id, 'there']));
      expect(await seen('sales')).toEqual(all);
      expect(await seen(await newcomer('test_reads_orders'))).toMatchObject({ reserved_on_hold: '403 PERMISSION_DENIED', late_to_deliver: 'there', sales_orders_reopened: 'there' });
    });
  });

  it('whoever administers the installation reads an order, and no price on it', async () => {
    expect([await reads('installer', at.order, 'order_number'), await reads('installer', at.order, 'total')]).toEqual([true, false]);
  });
});
