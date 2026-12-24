import { defineStack } from '@objectstack/spec';
import hoterp from '../../../objectstack.config';
import { CHANGES, changed, MORE_REFUSALS, PROBES } from './probes';

/** The app as it is, with the probes, and with what they change in the buttons of the earlier stages. `defineStack` has already put each action on its object. */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => {
    if (object.name !== 'erp_inspection_check') return object;
    // The app leaves the picture out of this table, for what screens.spec.ts shows.
    const { inspection } = object.fields;
    return { ...object, fields: { ...object.fields, inspection: { ...inspection, inlineColumns: [...inspection.inlineColumns!, { name: 'picture', width: 120 }] } } };
  }),
  actions: [
    ...hoterp.actions!.map((action) =>
      CHANGES[action.name] ? { ...action, refusals: { ...action.refusals, ...MORE_REFUSALS }, body: changed(action.name, action.body as Parameters<typeof changed>[1], CHANGES[action.name]) } : action),
    ...PROBES,
  ],
} as typeof hoterp);
