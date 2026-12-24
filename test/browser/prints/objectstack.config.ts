import { defineStack } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import hoterp from '../../../objectstack.config';

/**
 * The app as it is, with one button more: it writes what Confirm, Post and the pricing of lines write, so that an order can be printed before those
 * are built. ⛔ Nothing else is tested with it.
 */
const write = defineAction({
  name: 'erp_test_write',
  label: 'Write',
  objectName: 'erp_sales_order',
  type: 'script',
  locations: ['list'],
  params: [{ name: 'rows', label: 'Rows', type: 'json', required: true }],
  body: {
    language: 'js',
    source: 'for (const { object, ...values } of input.rows) await ctx.api.object(object).update(values);',
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 30_000,
  },
});

export default defineStack({
  ...hoterp,
  // `defineStack` has already put each action on its object, and refuses to find it in both places.
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  actions: [...hoterp.actions!, write],
});
