import { P } from '@objectstack/spec';
import { defineHook, type AppObjectName } from '@objectstack/spec/data';
import { correctionRestored, showCorrection } from '../logic/correct/proposing.js';

/** Rules 408 and 409 of docs/stages/07/design.md: what the window of *Correct* proposes. It asks as the reader. ⛔ As the system it would answer for a document that they may not open. */
export const ShowCorrection = defineHook({
  name: 'erp_correction_shown', label: 'What Correct proposes for a document', object: 'erp_correction', events: ['afterFind'],
  onError: 'log', handler: showCorrection, capabilities: ['api.read'], timeoutMs: 10_000,
});

/** Rule 410: a draft that comes back from the recycle bin is again what its document is *corrected by*. The platform emptied that when the draft was deleted. */
const isBack = <O extends AppObjectName>(object: O) => ({
  name: `${object}_correction_is_back`, label: 'A correction that is restored is named by the document it corrects', object, events: ['afterRestore'] as 'afterRestore'[], condition: P`record.corrects != null`,
  runAs: 'system' as const, onError: 'abort' as const, capabilities: ['api.read' as const, 'api.write' as const], timeoutMs: 10_000, handler: correctionRestored,
});
export const MovementCorrectionIsBack = defineHook(isBack('erp_stock_movement'));
export const ReceiptCorrectionIsBack = defineHook(isBack('erp_purchase_receipt'));
export const DeliveryCorrectionIsBack = defineHook(isBack('erp_delivery'));
export const IssueCorrectionIsBack = defineHook(isBack('erp_material_issue'));
export const SalesBillCorrectionIsBack = defineHook(isBack('erp_sales_bill'));
export const PurchaseBillCorrectionIsBack = defineHook(isBack('erp_purchase_bill'));
export const CustomerPaymentCorrectionIsBack = defineHook(isBack('erp_customer_payment'));
export const SupplierPaymentCorrectionIsBack = defineHook(isBack('erp_supplier_payment'));
