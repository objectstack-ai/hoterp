import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EVERYBODY as ALL, openWithEverybody, type Company, type Person } from './orders-people';

// Purchase requests in the role table of docs/stages/02/design.md, *Who may do what*: everybody writes their own and changes its drafts, Purchasing and Production read all.
// They are private, so matrix.test.ts, where one table holds for whoever wrote the record, leaves them out. Their buttons: orders-buttons.test.ts and
// test/requests/skeleton.test.ts.
/** The installer is left out: whoever administers the installation has the platform's right to every record, and may pass one on. */
const EVERYBODY: Person[] = [...ALL.filter((person) => person !== 'installer'), 'production'];

describe('Who may do what with purchase requests', () => {
  let room: Company;
  const people = {} as Record<Person, string>;
  beforeAll(async () => {
    room = await openWithEverybody();
    for (const person of EVERYBODY) people[person] = (await write(person)).writer;
  });
  afterAll(() => room?.close());

  const made = async (person: Person, object: string, values: Record<string, unknown>): Promise<string> => {
    const answer = await room.ask(person, 'POST', object, values);
    expect(answer, `${person} writes ${object}`).toMatchObject({ ok: true });
    return (answer.data.record ?? answer.data).id;
  };
  const write = async (person: Person) => {
    const request = await made(person, 'erp_purchase_request', {});
    const line = await made(person, 'erp_purchase_request_line', { purchase_request: request, item: room.idOf('DESK'), quantity: 1 });
    const [{ owner_id }] = await room.rows('erp_purchase_request', { id: request });
    return { request, line, writer: owner_id as string };
  };
  const READS_ALL: Person[] = ['purchasing', 'administrator', 'production'];

  it.each(EVERYBODY)('%s', async (person) => {
    const [mine, theirs] = [await write(person), await write(person === 'employee' ? 'clerk' : 'employee')];
    expect(mine.writer).not.toBe(theirs.writer);
    for (const [object, my, their, change] of [
      ['erp_purchase_request', mine.request, theirs.request, { note: 'Soon' }],
      ['erp_purchase_request_line', mine.line, theirs.line, { quantity: 2 }],
    ] as const) {
      const status = async (method: string, path = '', body?: unknown) => (await room.words(person, method, `/data/${object}${path}`, body)).status;
      const others = await status('GET', `/${their}`);
      expect({
        list: await status('GET'), open: await status('GET', `/${my}`), edit: await status('PATCH', `/${my}`, change), others: others === 200,
        export: await status('GET', '/export?format=csv'), deletes: [await status('DELETE', `/${my}`), [403, 404].includes(await status('DELETE', `/${their}`))],
        editsOthers: (await status('PATCH', `/${their}`, change)) === 200,
      }, `${person}, ${object}`).toEqual({ list: 200, open: 200, edit: 200, others: READS_ALL.includes(person), export: 403, deletes: [403, true], editsOthers: false });
      expect(await room.rows(object, { id: my })).toHaveLength(1);
      expect(await room.rows(object, { id: their })).toHaveLength(1);
    }
  });

  it.each(EVERYBODY)('%s changes no request by hand once it is submitted, neither their own nor another', async (person) => {
    const theirs = await write('employee');
    const submitted = await write(person);
    for (const [writer, { request }] of [['employee', theirs], [person, submitted]] as const)
      expect(await room.ask(writer, 'POST', `../actions/erp_purchase_request/erp_submit_request/${request}`, { params: {} })).toMatchObject({ ok: true });
    for (const { request, line } of [theirs, submitted]) {
      const kept = async () => [await room.rows('erp_purchase_request', { id: request }), await room.rows('erp_purchase_request_line', { id: line })];
      const before = await kept();
      await room.ask(person, 'PATCH', `erp_purchase_request/${request}`, { note: 'Sooner', status: 'closed' });
      await room.ask(person, 'PATCH', `erp_purchase_request_line/${line}`, { quantity: 9 });
      expect(await kept()).toEqual(before);
    }
  });

  it.each(EVERYBODY)('%s writes no request in the name of somebody else, and passes none on', async (person) => {
    const other = people[person === 'employee' ? 'clerk' : 'employee'];
    const { request, writer } = await write(person);
    const owner = async (id: string) => (await room.rows('erp_purchase_request', { id }))[0].owner_id;
    await room.ask(person, 'PATCH', `erp_purchase_request/${request}`, { owner_id: other });
    expect(await owner(request)).toBe(writer);
    const before = (await room.rows('erp_purchase_request', { owner_id: other })).length;
    const answer = await room.ask(person, 'POST', 'erp_purchase_request', { owner_id: other });
    if (answer.ok) expect(await owner((answer.data.record ?? answer.data).id)).toBe(writer);
    expect(await room.rows('erp_purchase_request', { owner_id: other })).toHaveLength(before);
  });
});
