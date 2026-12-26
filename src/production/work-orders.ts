import type { RefusalCode } from '../posting/refusals.js';

export const WORK_ORDER_REFUSALS = ['DOCUMENT_NOT_FOUND', 'WORK_ORDER_NOT_RELEASED'] satisfies RefusalCode[];
export const WORK_ORDER_BUTTON_REFUSALS = [
  ...WORK_ORDER_REFUSALS,
  'NOT_ALLOWED',
  'DOCUMENT_BUSY',
  'WORK_ORDER_IS_DRAFT',
  'WORK_ORDER_ALREADY_RELEASED',
  'WORK_ORDER_IS_FINISHED',
  'WORK_ORDER_IS_CANCELLED',
] satisfies RefusalCode[];
