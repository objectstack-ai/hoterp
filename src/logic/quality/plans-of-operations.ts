import type { AppObjectName } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from '../context.js';
import { refuseAll } from '../refusals.js';

interface Naming {
  /** Whose operations: the object, and its field that names the bill or the order. */
  operations: AppObjectName;
  field: string;
  /** The bills or the orders, and the text one is known by. */
  parents: AppObjectName;
  known: string;
  where?: Record<string, unknown>;
  /** Whether this bill or order keeps its plan active. */
  keeps: (parent: Record<string, any>) => boolean;
}

/** What names the plan, by the text it is known by: eleven at most, because ten are told. A finished order keeps its operations, so there may be many. */
const naming = async (ctx: Ctx, plan: string, { operations, field, parents, known, where, keeps }: Naming) => {
  const found = new Set<string>();
  for (let page: Record<string, any>[] | undefined; found.size < 11 && (!page || page.length === 500); ) {
    page = await rowsOf(ctx, operations).find({
      where: { plan, ...where, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) }, orderBy: [{ field: 'id', order: 'asc' }], fields: ['id', field], limit: 500,
    });
    const ids = [...new Set(page.map((operation) => operation[field]))];
    for (let i = 0; i < ids.length; i += 100)
      for (const parent of await rowsOf(ctx, parents).find({ where: { id: { $in: ids.slice(i, i + 100) } }, limit: 100 })) if (keeps(parent)) found.add(parent[known]);
  }
  return [...found].sort();
};

/**
 * For the hook of a plan, while the plan is taken: refuses with INSPECTION_PLAN_OF_OPERATIONS (rule 201 of docs/stages/06-quality/design.md). A plan stays active as long as a
 * bill that is not retired or a live work order names it, and is not deleted as long as any bill or order does. A draft order that was never released does not keep it active: its
 * Release is refused instead.
 */
export const operationsKeepPlan = async (ctx: Ctx, plan: { id: string; name: string }, deleted: boolean) => {
  const bills = await naming(ctx, plan.id, {
    operations: 'erp_bill_of_materials_operation', field: 'bill', parents: 'erp_bill_of_materials', known: 'name', keeps: ({ status }) => deleted || status !== 'retired',
  });
  const orders = await naming(ctx, plan.id, {
    operations: 'erp_work_order_operation', field: 'work_order', parents: 'erp_work_order', known: 'order_number', where: deleted ? {} : { finished_on: null },
    keeps: ({ status, first_released_at }) => deleted || status === 'released' || (status === 'draft' && first_released_at != null),
  });
  const found = Object.entries({ bills, orders }).filter(([, names]) => names.length).map(([kind, names]) => (
    { reason: (deleted ? 'delete_' : '') + kind, params: { [kind]: [...names.slice(0, 10), ...(names.length > 10 ? ['…'] : [])].join(', ') } }
  ));
  if (found.length) refuseAll('INSPECTION_PLAN_OF_OPERATIONS', found, { plan: plan.name });
};
