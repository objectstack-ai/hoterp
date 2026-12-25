import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { allAtOnce, outcomes } from '../../kit/concurrency';
import { runAccountsOffice } from '../../money/accounts-office';

// What the skeleton of stage 3 asked the platform. The answers are in docs/stages/03/trials.md; what is checked here is what the cards rely on.
describe('bills and payments on the platform', () => {
  let office: Awaited<ReturnType<typeof runAccountsOffice>>;
  beforeAll(async () => {
    office = await runAccountsOffice('test/money/objectstack.config.ts');
  }, 300_000);
  afterAll(() => office?.close());
  const [today, yesterday, longAgo] = [day(), day(-1), day(-40)];
  const said = async (id: string) => {
    const [{ status, total, company_amount, exchange_rate }] = await office.rows('erp_sales_bill', { id });
    return { status, total: Number(total), company_amount: company_amount === null ? null : Number(company_amount), exchange_rate: exchange_rate === null ? null : Number(exchange_rate) };
  };
  const press = async (action: string, id: string) => {
    const answer = await office.press('erp_sales_bill', action, id, 'accountsManager');
    expect(answer.ok, `${action}: ${answer.code} ${answer.message}`).toBe(true);
  };

  it('the accounts manager enters exchange rates by the permission set of the app, and Accounts does not', async () => {
    const enter = (by: 'accounts' | 'accountsManager', currency: string) => office.call(by, 'POST', '/data/sys_exchange_rate', { currency, rate: 0.9, effective_date: longAgo });
    const answers = { accounts: await enter('accounts', 'CHF'), manager: await enter('accountsManager', 'CHF') };
    console.log('exchange rate:', answers.accounts.status, answers.accounts.code, '|', answers.manager.status);
    expect(answers.accounts).toMatchObject({ ok: false, status: 403 });
    expect(answers.manager).toMatchObject({ ok: true });
    const id = (await office.rows('sys_exchange_rate', { currency: 'CHF' }))[0].id;
    const others = {
      read: await office.call('accounts', 'GET', `/data/sys_exchange_rate/${id}`),
      changed: await office.call('accountsManager', 'PATCH', `/data/sys_exchange_rate/${id}`, { rate: 0.95 }),
      deleted: await office.call('accountsManager', 'DELETE', `/data/sys_exchange_rate/${id}`),
    };
    console.log('Accounts reads it:', others.read.status, '| the manager changes it:', others.changed.status, '| and deletes it:', others.deleted.status);
  });

  it('the home amount follows the total that a hook writes, and is left alone after that', async () => {
    const answers: Record<string, unknown> = {};
    const missing = await office.call('accounts', 'POST', '/data/erp_sales_bill', { customer: office.idOf('NORTH'), currency: 'EUR', bill_date: today });
    answers['no rate, a bill without lines'] = missing.ok ? 'saved' : `${missing.status} ${missing.code} ${missing.message}`;
    await office.exchange('EUR', 0.8, longAgo);
    const bill = await office.draftSalesBill({ currency: 'EUR', bill_date: today, lines: [{ quantity: 1, price: 80 }] });
    answers['one line of 80 at 0.8'] = await said(bill.id);
    expect(await said(bill.id)).toMatchObject({ total: 80, company_amount: 100 });
    await office.create('accounts', 'erp_sales_bill_line', { sales_bill: bill.id, category: office.idOf('Freight'), quantity: 1, price: 40 });
    expect(await said(bill.id)).toMatchObject({ total: 120, company_amount: 150 });
    await press('probe_post_bill', bill.id);
    await office.exchange('EUR', 0.5, yesterday);
    await press('probe_mark_reversed', bill.id);
    answers['posted, a new rate of 0.5, then marked reversed'] = await said(bill.id);
    expect(await said(bill.id)).toMatchObject({ status: 'reversed', company_amount: 150 });
    await press('probe_write_total_again', bill.id);
    answers['the same total written again'] = await said(bill.id);
    for (const [what, answer] of Object.entries(answers)) console.log(`${what}:`, JSON.stringify(answer));
  });

  it("the platform's command that recomputes company amounts, on posted bills", async () => {
    await office.exchange('SEK', 10, longAgo);
    const posted = await office.draftSalesBill({ currency: 'SEK', bill_date: today, lines: [{ quantity: 1, price: 100 }] });
    await press('probe_post_bill', posted.id);
    const draft = await office.draftSalesBill({ currency: 'SEK', bill_date: today, lines: [{ quantity: 1, price: 100 }] });
    await office.exchange('SEK', 5, yesterday);
    /** Fails the test when the command does. */
    const run = async (object: string, ...more: string[]) => {
      const env = { ...process.env, NODE_ENV: 'production', OS_DATABASE_URL: office.app.database.url };
      const { stdout } = await promisify(execFile)('npx', ['os', 'migrate', 'recompute-home-amounts', '--object', object, '--json', '--yes', ...more], { env, maxBuffer: 1e8 });
      return stdout.split('\n').filter((line) => line.trim() && !/^(\d{4}-|\[)/.test(line)).join('\n');
    };
    const before = { posted: await said(posted.id), draft: await said(draft.id) };
    console.log('dry run:', (await run('erp_sales_bill')).slice(-6000));
    console.log('apply:', (await run('erp_sales_bill', '--apply')).slice(-6000));
    console.log('apply on lines:', (await run('erp_sales_bill_line', '--apply')).slice(-6000));
    const after = { posted: await said(posted.id), draft: await said(draft.id) };
    const line = async (id: string) => Number((await office.rows('erp_sales_bill_line', { id }))[0].company_amount);
    console.log('line of the posted bill:', await line(posted.lines[0]), '| of the draft:', await line(draft.lines[0]));
    console.log('before:', JSON.stringify(before), 'after:', JSON.stringify(after));
    expect(before).toMatchObject({ posted: { company_amount: 10 }, draft: { company_amount: 10 } });
    expect(after).toMatchObject({ posted: { company_amount: 10 }, draft: { company_amount: 20 } });
    expect([await line(posted.lines[0]), await line(draft.lines[0])]).toEqual([10, 20]);
  });

  it('40 people take 3.00 each off one open item of 50.00', async () => {
    const people: User[] = await office.app.users(40, 'erp_accounts');
    for (let round = 1; round <= 3; round++) {
      const bill = await office.draftSalesBill({ lines: [{ quantity: 1, price: 50 }] });
      await press('probe_post_bill', bill.id);
      const [{ id }] = await office.rows('erp_receivable', { source_record: bill.id });
      const start = performance.now();
      const answers = await allAtOnce(people, (by) => by.action('erp_receivable', 'probe_match', {}, id));
      console.log(`round ${round}: ${JSON.stringify(outcomes(answers))}, the last answered after ${Math.round(performance.now() - start)} ms`);
      expect(outcomes(answers)).toEqual({ ok: 16, NOT_MATCHED: 24 });
    }
  });
});
