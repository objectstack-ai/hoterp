import { defineStack } from '@objectstack/spec';
import hoterp from '../../../objectstack.config';
import { PROBES } from '../orders/probes';
import { MAKING_PROBES, REPORTED } from './probes';

/**
 * The app as it is, with the probes of orders and of production, and with *Report* on an operation doing what its probe does: so its dialog can be tried on a phone.
 * `defineStack` has already put each action on its object, and refuses to find it in both places.
 */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  actions: [
    ...hoterp.actions!.map((action) => (action.name === 'erp_report_operation' ? { ...action, refusals: REPORTED.refusals, body: REPORTED.body } : action)),
    ...PROBES,
    ...MAKING_PROBES,
  ],
});
