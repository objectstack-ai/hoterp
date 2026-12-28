import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { openJobs, type Jobs } from '../work-orders/jobs';

type Row = Record<string, any>;
/** A line as the examples write it: an item, or the material of the order by its line number. */
export interface IssueLineOf {
  item?: string;
  material?: number;
  batch?: string | null;
  quantity?: number;
  unit?: string;
  [field: string]: unknown;
}
export interface IssueOf {
  kind?: 'issue' | 'return';
  warehouse?: string;
  date?: string;
  lines: IssueLineOf[];
}

/** Days from today, as YYYY-MM-DD: "T−1" is `day(-1)`. */
export const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** What the buttons of an issue answered, or why they refused. */
export const answered = async (answer: Promise<{ ok: boolean; code?: string; message?: string; data?: any }>) => {
  const { ok, code, message, data } = await answer;
  return ok ? (data?.result ?? data ?? {}) : { code, message };
};

/** Issues and returns as the examples write them, for work orders as `openJobs` has them. */
export const issueRoom = (jobs: Pick<Jobs, 'rows' | 'create' | 'call' | 'press' | 'idOf' | 'codeOf'>) => {
  const { rows, create, call, press, idOf, codeOf } = jobs;
  const byNumber = (lines: Row[]): Row[] => lines.map((line) => ({ ...line, line_number: Number(line.line_number) })).sort((a, b) => a.line_number - b.line_number);
  const materialAt = async (work_order: string, line_number: number) => (await rows('erp_work_order_material', { work_order })).find((line) => Number(line.line_number) === line_number)!.id;
  const values = async (work_order: string, { item, material, batch, ...line }: IssueLineOf) => ({
    ...(item ? { item: idOf(item) } : {}), ...(material ? { material: await materialAt(work_order, material) } : {}), ...(batch ? { batch: idOf(batch) } : {}), ...line,
  });
  const room = {
    addIssueLine: async (issue: string, line: IssueLineOf, by: Role | User = 'clerk') => {
      const [{ work_order }] = await rows('erp_material_issue', { id: issue });
      return call(by, 'POST', '/data/erp_material_issue_line', { material_issue: issue, ...(await values(work_order, line)) });
    },
    /** Saves a draft with its lines. */
    async draftIssue(work_order: string, { kind = 'issue', warehouse = 'MAIN', date, lines }: IssueOf, by: Role | User = 'clerk') {
      const issue = await create(by, 'erp_material_issue', { work_order, kind, warehouse: idOf(warehouse), ...(date ? { issue_date: date } : {}) });
      for (const line of lines) {
        const { ok, message } = await room.addIssueLine(issue.id, line, by);
        assert.ok(ok, message);
      }
      return issue.id as string;
    },
    post: (issue: string, by: Role | User = 'clerk') => answered(press('erp_material_issue', 'erp_post_material_issue', issue, by)),
    /** Saves an issue and posts it. Fails the test when it is refused. */
    async issued(work_order: string, lines: IssueLineOf[], others: Partial<IssueOf> = {}, by: Role | User = 'clerk') {
      const issue = await room.draftIssue(work_order, { lines, ...others }, by);
      const answer = await room.post(issue, by);
      assert.ok(!answer.code, answer.message);
      return issue;
    },
    returned: (work_order: string, lines: IssueLineOf[], others: Partial<IssueOf> = {}) => room.issued(work_order, lines, { ...others, kind: 'return' }),
    tryReturn: async (work_order: string, lines: IssueLineOf[]) => room.post(await room.draftIssue(work_order, { kind: 'return', lines })),
    reverse: (issue: string, by: Role | User = 'manager', params: Row = {}) => answered(press('erp_material_issue', 'erp_reverse_material_issue', issue, by, params)),
    fillIn: (issue: string, by: Role | User = 'clerk') => answered(press('erp_material_issue', 'erp_fill_in_issue_batches', issue, by)),
    issueMaterials: (order: string, by: Role | User = 'clerk') => answered(press('erp_work_order', 'erp_issue_materials', order, by)),
    returnMaterials: (order: string, by: Role | User = 'clerk') => answered(press('erp_work_order', 'erp_return_materials', order, by)),
    /** The lines of an issue: material line, item, batch, quantity. */
    async linesOf(issue: string) {
      const materials = new Map((await rows('erp_work_order_material')).map(({ id, line_number }) => [id, Number(line_number)]));
      return byNumber(await rows('erp_material_issue_line', { material_issue: issue })).map(({ material, item, batch, quantity }) => [materials.get(material) ?? null, codeOf(item), codeOf(batch), Number(quantity)]);
    },
    issue: async (id: string) => (await rows('erp_material_issue', { id }))[0],
    lines: async (issue: string) => byNumber(await rows('erp_material_issue_line', { material_issue: issue })),
    drafts: async (work_order: string) => (await rows('erp_material_issue', { work_order })).filter(({ status }) => status === 'draft'),
    /** Some numbers of a material, by its line number. */
    async numbersAt(work_order: string, line_number: number, ...fields: string[]) {
      const material = (await rows('erp_work_order_material', { work_order })).find((line) => Number(line.line_number) === line_number)!;
      return fields.map((field) => Number(material[`${field}_quantity`]));
    },
  };
  return room;
};

export const openIssues = async () => issuesIn(await openJobs());
/** The same in a room that is open already. */
export const issuesIn = <R extends Jobs>(jobs: R) => ({ ...jobs, tryPostMovement: jobs.post, ...issueRoom(jobs) });
export type Issues = Awaited<ReturnType<typeof openIssues>>;
