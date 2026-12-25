import { defineStack } from '@objectstack/spec';
import hoterp from '../../../objectstack.config';
import { CHANGES, changed, MORE_REFUSALS, PROBES } from './probes';

/** The app as it is, with the probes, and with what they change in the buttons of the earlier stages. `defineStack` has already put each action on its object. */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => {
    if (object.name !== 'erp_inspection') return object;
    // The app leaves the picture out of the table of checks, for what screens.spec.ts shows.
    const withPicture = (group: NonNullable<typeof object.fieldGroups>[number]) =>
      group.key === 'checks' && 'formColumns' in group ? { ...group, formColumns: [...group.formColumns!, { name: 'picture', width: 120 }] } : group;
    return { ...object, fieldGroups: object.fieldGroups!.map(withPicture) };
  }),
  actions: [
    ...hoterp.actions!.map((action) =>
      CHANGES[action.name] ? { ...action, refusals: { ...action.refusals, ...MORE_REFUSALS }, body: changed(action.name, action.body as Parameters<typeof changed>[1], CHANGES[action.name]) } : action),
    ...PROBES,
  ],
} as typeof hoterp);
