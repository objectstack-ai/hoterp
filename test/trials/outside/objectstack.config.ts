import { defineStack, F } from '@objectstack/spec';
import hoterp from '../../../objectstack.config';
import { probed } from './probes';

/** The app as it is, with the probes in its buttons, and with a field that a list might filter on. `defineStack` has already put each action on its object. */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) =>
    object.name === 'erp_work_order_operation'
      ? { ...object, fields: { ...object.fields, probe_to_order: { type: 'formula', label: 'To Order', returnType: 'number', expression: F`record.left_to_do_quantity - record.on_order_quantity` } } }
      : object),
  actions: hoterp.actions!.map(probed),
} as typeof hoterp);
