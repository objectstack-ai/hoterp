import type { RefusalCode } from '../posting/refusals.js';

/** Rule 271 of docs/stages/05/design.md. What makes an operation an outside one is in src/logic/outside/operations.ts. What its `outsideOnOrder` refuses with: */
export const OUTSIDE_OPERATION_REFUSALS = ['OUTSIDE_WORK_STAYS'] satisfies RefusalCode[];
