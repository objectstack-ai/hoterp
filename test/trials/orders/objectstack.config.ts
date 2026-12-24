import { defineStack } from '@objectstack/spec';
import hoterp from '../../../objectstack.config';
import { DELIVER_TICKED, PRICE, PROBES, TOTAL, UNLINK } from './probes';

/** The app as it is, with the probes. `defineStack` has already put each action on its object, and refuses to find it in both places. */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  hooks: hoterp.hooks!.map((hook) => {
    const body = hook.body as { language: 'js'; source: string };
    return hook.name === 'erp_sales_order_line_of_draft' ? { ...hook, body: { ...body, source: body.source + PRICE + TOTAL + UNLINK } } : hook;
  }),
  actions: [...hoterp.actions!.map((action) => (action.name === 'erp_deliver_lines' ? { ...action, ...DELIVER_TICKED } : action)), ...PROBES],
});
