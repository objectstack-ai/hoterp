import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { cancelWorkOrder, changeWorkOrderDates, copyWorkOrder, finishWorkOrder, freeMaterialLines, freeMaterials, loadBill, releaseWorkOrder, reopenWorkOrder, reserveMaterials } from '../logic/production/work-order-buttons.js';
import { NAMED_OPERATION_REFUSALS } from '../outside/ordering.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { WORK_ORDER_BUTTON_REFUSALS } from '../production/work-orders.js';
import { TICKED_ROWS } from './ticked.js';

/** What a button here may refuse with: these codes, and those of the functions that all of them use. */
const mayRefuse = (...codes: RefusalCode[]) => refusals(...new Set([...POSTING_REFUSALS, ...WORK_ORDER_BUTTON_REFUSALS, ...codes]));

/** Rules 104 to 108. A live order is one that is released, or that was released and is a draft again. */
const onOrder = { objectName: 'erp_work_order', type: 'script' as const, locations: ['record' as const], requiredPermissions: ['erp_keep_work_orders'], refreshAfter: true };

export const LoadBill = defineAction({
  ...onOrder,
  name: 'erp_load_bill',
  // Not *Load Bill*: a bill alone is what a supplier sends.
  label: 'Load Bill of Materials',
  icon: 'list-restart',
  order: 5,
  visible: P`record.status == 'draft' && record.first_released_at == null && record.bill != null`,
  confirmText: 'Replace the materials and operations of {{ record.order_number }} by those of its bill of materials?',
  successMessage: 'The materials and operations are those of the bill of materials.',
  refusals: mayRefuse('BILL_NOT_LOADED', ...NAMED_OPERATION_REFUSALS),
  handler: loadBill,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ReleaseWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_release_work_order',
  // Not *Release*: on a sales order that gives a reservation back.
  label: 'Release Order',
  icon: 'play',
  variant: 'primary',
  order: 1,
  visible: P`record.status == 'draft'`,
  confirmText: 'Release {{ record.order_number }}? Materials can then be issued and pieces reported. To change it afterwards, reopen it.',
  successMessage: '{{ record.order_number }} is released.',
  outcomeMessages: {
    short: '{{ record.order_number }} is released. This much is not in the stock: {{ result.missing }}.',
    reserved: '{{ record.order_number }} is released. This much is in the stock, but reserved for other orders: {{ result.reserved }}.',
    short_reserved:
      '{{ record.order_number }} is released. This much is not in the stock: {{ result.missing }}. This much is in the stock, but reserved for other orders: {{ result.reserved }}.',
    later: '{{ record.order_number }} is released. Its materials are reserved from {{ result.from }} on, because its day is still far ahead.',
    short_later:
      '{{ record.order_number }} is released. This much is not in the stock: {{ result.missing }}. Its materials are reserved from {{ result.from }} on, because its day is still far ahead.',
    reserved_later:
      '{{ record.order_number }} is released. This much is in the stock, but reserved for other orders: {{ result.reserved }}. Its materials are reserved from {{ result.from }} on, because its day is still far ahead.',
    short_reserved_later:
      '{{ record.order_number }} is released. This much is not in the stock: {{ result.missing }}. This much is in the stock, but reserved for other orders: {{ result.reserved }}. Its materials are reserved from {{ result.from }} on, because its day is still far ahead.',
    no_materials: '{{ record.order_number }} is released. It has no materials, so nothing is taken from the stock for it.',
  },
  texts: { operation: { message: 'Make' } },
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Releases a draft work order: from then on materials can be issued and production reported for it, and what is free of its materials is reserved for it, or later when it starts far ahead. Answers which materials are short, which does not stop it. To change a released order, reopen it and release it again.',
  },
  refusals: mayRefuse('WORK_ORDER_NOT_READY'),
  handler: releaseWorkOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

const onStock = { ...onOrder, requiredPermissions: ['erp_reserve_materials'] };

/** Production and the stock manager. */
export const ReserveMaterials = defineAction({
  ...onStock,
  name: 'erp_reserve_materials',
  label: 'Reserve',
  icon: 'lock',
  order: 5,
  visible: P`record.status == 'released'`,
  description: 'Takes what is free of the materials that this order still needs, and from now on the rest when its turn comes.',
  successMessage: '{{ record.order_number }} has what was free.',
  refusals: mayRefuse(),
  handler: reserveMaterials,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const FreeMaterials = defineAction({
  ...onStock,
  name: 'erp_free_materials',
  label: 'Free Materials',
  icon: 'lock-open',
  order: 8,
  visible: P`record.status == 'released' || (record.status == 'draft' && record.first_released_at != null)`,
  confirmText: 'Give back everything that is reserved for {{ record.order_number }}? It takes nothing by itself any more.',
  successMessage: 'Nothing is reserved for {{ record.order_number }} any more.',
  refusals: mayRefuse(),
  handler: freeMaterials,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const FreeMaterialLines = defineAction({
  name: 'erp_free_material_lines',
  label: 'Free Materials',
  objectName: 'erp_work_order_material',
  icon: 'lock-open',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_reserve_materials'],
  visible: P`record.reserved_quantity > 0`,
  description: 'Gives back what is reserved for the ticked materials.',
  successMessage: 'What was reserved for these materials is free.',
  refreshAfter: true,
  refusals: mayRefuse(),
  handler: freeMaterialLines,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ReopenWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_reopen_work_order',
  label: 'Reopen',
  icon: 'rotate-ccw',
  order: 6,
  visible: P`record.status in ['released', 'finished']`,
  confirmText: 'Reopen {{ record.order_number }}? Until it is released again, nothing can be issued or reported for it.',
  successMessage: '{{ record.order_number }} can be changed. Release it afterwards.',
  refusals: mayRefuse(),
  handler: reopenWorkOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

/** The answer of Finish names up to four things, and each combination of them is an outcome of its own. The first sentence stands in front of every one. */
const LEFT_BEHIND = ['waiting', 'beyond', 'drafts', 'purchase_orders'] as const;
export const finishOutcomes = (finished: string, sentences: Record<(typeof LEFT_BEHIND)[number], string>) =>
  Object.fromEntries(
    Array.from({ length: 2 ** LEFT_BEHIND.length - 1 }, (_, i) => i + 1).map((set) => {
      const named = LEFT_BEHIND.filter((_, i) => set & (1 << i));
      return [named.join('_'), [finished, ...named.map((what) => sentences[what])].join('')];
    }),
  );

export const FinishWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_finish_work_order',
  label: 'Finish',
  icon: 'flag',
  order: 4,
  visible: P`record.status == 'released' || (record.status == 'draft' && record.first_released_at != null)`,
  description: 'What is still open on {{ record.order_number }} will not be made.',
  submitText: 'Finish',
  params: [
    {
      name: 'finish_anyway',
      label: 'Finish Anyway',
      type: 'boolean',
      defaultValue: false,
      helpText: 'Also when materials are still owed, or when none of a material was issued.',
    },
  ],
  successMessage: '{{ record.order_number }} is finished.',
  outcomeMessages: finishOutcomes('{{ record.order_number }} is finished.', {
    waiting: ' These pieces waited at an operation and are not made any more: {{ result.waiting }}.',
    beyond: ' More was taken than the pieces needed: {{ result.beyond }}.',
    drafts: ' These are still drafts and cannot be posted now: {{ result.drafts }}.',
    purchase_orders: ' These purchase orders still have something open for it. Close them, or lower their quantities: {{ result.purchase_orders }}.',
  }),
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Finishes a released work order: what is open is not made any more. It is refused while a material is owed or none of a material was issued, unless finish_anyway is set. Set that only when the user says it is right.',
  },
  refusals: mayRefuse('WORK_ORDER_NOT_FINISHED', 'PIECES_NOT_PASSED_ON'),
  handler: finishWorkOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const CancelWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_cancel_work_order',
  label: 'Cancel Order',
  icon: 'ban',
  order: 9,
  visible: P`record.status in ['draft', 'released']`,
  confirmText: 'Cancel {{ record.order_number }}? That is for good.',
  successMessage: '{{ record.order_number }} is cancelled.',
  outcomeMessages: {
    purchase_orders: '{{ record.order_number }} is cancelled. These purchase orders still have something open for it. Close them, or lower their quantities: {{ result.purchase_orders }}.',
  },
  refusals: mayRefuse('WORK_ORDER_HAS_POSTINGS'),
  handler: cancelWorkOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const CopyWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_copy_work_order',
  label: 'Copy',
  icon: 'copy',
  order: 10,
  description: 'Makes a new draft with the same product, quantity, materials and operations, without dates.',
  successMessage: '{{ result.order_number }} is a new draft with the same materials and operations.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_work_order/record/${result.id}' },
  refusals: mayRefuse(),
  handler: copyWorkOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ChangeWorkOrderDates = defineAction({
  ...onOrder,
  name: 'erp_change_work_order_dates',
  label: 'Change Dates',
  icon: 'calendar',
  order: 7,
  visible: P`record.status == 'released'`,
  description: 'Sets the dates and the note of {{ record.order_number }} without reopening it.',
  submitText: 'Save',
  params: [
    { field: 'start_on', defaultFromRow: true },
    { field: 'due_on', defaultFromRow: true },
    { field: 'note', defaultFromRow: true },
  ],
  successMessage: 'The dates of {{ record.order_number }} are changed.',
  refusals: mayRefuse('DUE_BEFORE_START'),
  handler: changeWorkOrderDates,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
