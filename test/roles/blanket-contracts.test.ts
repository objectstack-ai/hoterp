import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uploaded } from '../kit/uploaded';
import { openBlanketroom } from '../orders/blanket/acts';
import { EVERYBODY as WITH_ORDERS, withAdministrators, type Person } from './orders-people';

/**
 * The role table of docs/stages/07/design.md, part 7B: a contract has the prices in it, so whoever may not see those of its side gets neither its row nor its file, in every way there is in this process. MCP and the server that customers
 * run: test/postgres/blanket-orders.test.ts.
 */
const EVERYBODY: Person[] = [...WITH_ORDERS, 'production', 'shopFloor', 'fetchesMaterials', 'inspector', 'qualityManager'];
const SIDES = {
  sales: { by: 'sales', with: 'NORTH', object: 'erp_blanket_sales_order', reads: ['sales', 'accounts', 'accountsManager', 'administrator', 'installer'], prices: ['sales', 'accounts', 'accountsManager', 'administrator'] },
  purchase: { by: 'purchasing', with: 'MILL', object: 'erp_blanket_purchase_order', reads: ['manager', 'purchasing', 'accounts', 'accountsManager', 'administrator', 'installer'], prices: ['manager', 'purchasing', 'accounts', 'accountsManager', 'administrator'] },
} as const;
const FILE = 'secret-terms-83917.pdf';
const NOTE = 'Rebate of 83917 when all is taken';

describe.each(Object.keys(SIDES) as (keyof typeof SIDES)[])('The contract of a blanket %s order', (side) => {
  const { by, object, reads, prices } = SIDES[side];
  const contracts = `${object}_contract`;
  let room: ReturnType<typeof open> extends Promise<infer Room> ? Room : never;
  const open = async () => withAdministrators(await openBlanketroom());
  let blanket: { id: string; number: string };
  let contract: string;
  let file: string;
  beforeAll(async () => {
    room = await open();
    await room.start();
    blanket = await room.blanket(side, { with: SIDES[side].with, lines: [{ item: 'DESK', quantity: 100, price: 77.13 }] });
    file = await uploaded(room, by, FILE);
    contract = (await room.create(by, contracts, { [object.slice(4)]: blanket.id, file, note: NOTE })).id;
  });
  afterAll(() => room?.close());
  const tells = (text: string) => text.includes(FILE) || text.includes(NOTE) || text.includes(contract) || text.includes(file);

  it.each([[side === 'sales' ? 'EX-07-46' : 'EX-07-54', EVERYBODY]] as const)('%s who sees what', async (_example, people) => {
    for (const person of people) {
      const page = await room.words(person, 'GET', `/data/${object}/${blanket.id}`);
      const mayRead = !['employee', 'masterData', 'seesCosts', 'shopFloor', 'fetchesMaterials', 'inspector', 'qualityManager'].includes(person);
      expect([person, page.status]).toEqual([person, mayRead ? 200 : 403]);
      expect([person, 'total' in (JSON.parse(page.text).record ?? {})]).toEqual([person, (prices as readonly Person[]).includes(person)]);
      expect([person, (await room.words(person, 'GET', `/data/${contracts}/${contract}`)).status]).toEqual([person, (reads as readonly Person[]).includes(person) ? 200 : 403]);
    }
  });

  it('reaches nobody else, whatever they ask', async () => {
    const paths = [
      `/data/${contracts}`, `/data/${contracts}/${contract}`, `/data/${contracts}?select=id,file`, `/data/${contracts}/export?format=csv`, `/data/${contracts}/${contract}/history`,
      `/data/${object}?expand=${contracts}`, `/data/${object}/${blanket.id}?expand=${contracts}`, `/data/sys_file/${file}`, '/data/sys_file?limit=500', '/data/sys_attachment?limit=500', '/data/sys_audit_log?limit=500',
      '/data/sys_activity?limit=500', '/data/recycle-bin', '/search?q=secret-terms', '/search?q=Rebate', `/search?q=${blanket.number}`,
    ];
    const files = [`/storage/files/${file}`, `/storage/files/${file}/url`, `/storage/files/${file}/preview`, `/storage/files/${file}/preview/url`];
    for (const person of EVERYBODY.filter((one) => !(reads as readonly Person[]).includes(one))) {
      for (const path of [...paths, ...files]) {
        const { status, text } = await room.words(person, 'GET', path);
        expect(status, `${person} ${path}: ${text.slice(0, 200)}`).toBeLessThan(500);
        // An answer may name what was asked for, when it says that it is not there.
        expect([person, path, status < 400 && tells(text)]).toEqual([person, path, false]);
        if (files.includes(path)) expect([person, path, status >= 400]).toEqual([person, path, true]);
      }
      const { status } = await room.words(person, 'POST', `/data/${object}/query`, { expand: { [contracts]: { object: contracts, fields: ['id', 'file'] } } });
      expect([200, 400, 403]).toContain(status);
      expect((await room.words(person, 'POST', `/data/${contracts}`, { [object.slice(4)]: blanket.id, note: 'Mine' })).status, person).toBe(403);
    }
    // Who may, does: the address of the file is the one that was asked for.
    const url = await room.words(by, 'GET', `/storage/files/${file}/url`);
    expect(url.status, url.text).toBe(200);
  });

  it('is removed and added in every state, and goes with a blanket order that is deleted', async () => {
    const draft = await room.blanket(side, { with: SIDES[side].with, confirm: false, lines: [{ item: 'DESK', quantity: 1, price: 1 }] });
    const added = await room.create(by, contracts, { [object.slice(4)]: draft.id, file: await uploaded(room, by, FILE) });
    expect(await room.call(by, 'DELETE', `/data/${object}/${draft.id}`)).toMatchObject({ ok: true });
    expect(await room.rows(contracts, { id: added.id })).toEqual([]);
    for (const press of [undefined, 'close', 'reopen', 'cancel'] as const) {
      if (press) await room.didBlanket(side, press, blanket);
      const { id } = await room.create(by, contracts, { [object.slice(4)]: blanket.id, file: await uploaded(room, by, FILE) });
      expect(await room.call(by, 'DELETE', `/data/${contracts}/${id}`), String(press)).toMatchObject({ ok: true });
    }
  });
});
