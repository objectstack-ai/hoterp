import { definePage } from '@objectstack/spec/ui';
import { WorkOrder } from '../objects/work-order.object.js';
import { linesToRead } from './lines.js';
import { ownFieldsOf } from './own-fields.js';

/** The page of a work order is the platform's, except that Edit opens a form over it: see `linesToRead`. */
export const WorkOrderPage = definePage({
  name: 'erp_work_order',
  label: 'Work Order',
  type: 'record',
  object: 'erp_work_order',
  kind: 'slotted',
  isDefault: true,
  slots: {
    details: [
      { type: 'record:details', properties: { sections: [{ group: 'order' }, { group: 'progress' }] } },
      linesToRead({
        objectName: 'erp_work_order_operation',
        relationshipField: 'work_order',
        columns: ['title', 'work_center', 'good_quantity', 'scrapped_quantity', 'to_inspect_quantity', 'held_quantity', 'ready_quantity', 'left_to_do_quantity', 'planned_minutes', 'minutes_reported', 'supplier'],
        title: { en: 'Operations', 'zh-Hans': '工序' },
        sortBy: 'operation_number',
      }),
      linesToRead({
        objectName: 'erp_work_order_material',
        relationshipField: 'work_order',
        columns: ['line_number', 'item', 'planned_quantity', 'used_quantity', 'still_needed_quantity', 'reserved_quantity', 'owed_quantity', 'more_than_planned_quantity', 'how_taken', 'operation', 'warehouse'],
        title: { en: 'Materials', 'zh-Hans': '用料' },
      }),
      { type: 'record:details', properties: { sections: [{ group: 'more' }] } },
      ownFieldsOf(WorkOrder),
    ],
  },
});
