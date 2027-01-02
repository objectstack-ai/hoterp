import { afterAll, beforeAll, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { demoCompany } from '../../../src/data';
import { openJobs } from '../work-orders/jobs';
import { issueRoom } from './issues';

/** The draft issues and the draft return of Maple Lane Furniture as a development server loads them. */
const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
const open = async () => {
  const jobs = await openJobs({ ...config, data: [staff, ...demoCompany] } as typeof config);
  return { ...jobs, ...issueRoom(jobs) };
};
/** What *Correct* left: test/mixed/maple-lane-quality.ts. */
const CORRECTION = 'maple_lane_mi_000024';
let shop: Awaited<ReturnType<typeof open>>;
beforeAll(async () => {
  shop = await open();
});
afterAll(() => shop?.close());

it('are drafts with their lines, and all of them can be posted', async () => {
  const drafts = await shop.rows('erp_material_issue', { status: 'draft' });
  expect(drafts.map(({ id, status, issue_number }) => [id, status, Boolean(issue_number)]).sort()).toEqual([['demo-issue-late', 'draft', true], ['demo-issue-library', 'draft', true], ['demo-issue-tops', 'draft', true], ['demo-return-waiting', 'draft', true], [CORRECTION, 'draft', true]]);
  expect((await shop.lines('demo-issue-tops')).map(({ line_number, material }) => [line_number, material ?? null])).toEqual([[1, null], [2, null]]);
  expect(await shop.post('demo-issue-library')).toMatchObject({ code: 'BATCH_MISSING' });
  expect(await shop.fillIn('demo-issue-library')).not.toHaveProperty('code');
  for (const id of ['demo-issue-library', 'demo-issue-late', 'demo-issue-tops', 'demo-return-waiting', CORRECTION]) expect(await shop.post(id), id).not.toHaveProperty('code');
  await shop.workAddsUp();
  const numbers = async (order: string) => (await shop.materials(`demo-work-order-${order}`)).filter((line) => Number(line.issued_quantity)).map((line) => [line.item, Number(line.issued_quantity), Number(line.still_needed_quantity)]);
  const itemOf = new Map((await shop.rows('erp_item')).map(({ id, code }) => [id, code]));
  const said = async (order: string) => (await numbers(order)).map(([item, ...rest]) => [itemOf.get(item as string), ...rest]);
  expect(await said('library')).toEqual([['OIL-NAT', 1.6, 0]]);
  expect(await said('late')).toEqual([['GLU-CONT', 0.65, 0], ['OIL-WHT', 0.8, 0]]);
  // The edging is taken when reported: what is handed out by hand comes on top.
  expect(await said('tops')).toEqual([['EDG-OAK-22', 2.7, 5.67], ['GLU-CONT', 0.4, 0]]);
  // Why the first draft has no glue: the school's order holds all of it.
  expect(await shop.issueMaterials('demo-work-order-library')).toMatchObject({ code: 'NOTHING_TO_ISSUE', message: expect.stringContaining('GLU-WOOD') });
});
