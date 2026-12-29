import { rowsOf, type Ctx, type Row } from '../context.js';
import { organizationOf } from '../exchange-rates.js';

/** What the company decided in *HotERP Settings*, in this field. Undefined while there is no row. */
export const decidedOnce = async (ctx: Ctx, field: string): Promise<unknown> => {
  const own = organizationOf(ctx) ?? null;
  const all = (await rowsOf(ctx, 'erp_settings').find({ where: { key: 'settings' }, limit: 1000 })) as Row[];
  const of = (organization: string | null) => all.find(({ organization_id }) => (organization_id ?? null) === organization);
  return (of(own) ?? of(null))?.[field];
};
