/**
 * The numbers that a check compares with their source: rule 401 of docs/stages/07/design.md. ⛔ A later design that keeps another number that can be worked out adds it here and in src/logic/checks/looking.ts.
 */
export type Whose = 'stock' | 'money';
export interface Kind {
  value: string;
  label: string;
  /** Who may rebuild it. */
  whose: Whose;
  /** The field that keeps it, on the object of its family. None for a line of a document, which is no sum. */
  field?: string;
  /** Whether it is an amount of money, and not a quantity. */
  isAmount?: true;
}
export const KINDS = [
  { value: 'on_hand', label: 'On Hand', whose: 'stock', field: 'on_hand' },
  { value: 'waiting', label: 'Waiting', whose: 'stock', field: 'waiting' },
  { value: 'held', label: 'Held', whose: 'stock', field: 'held' },
  { value: 'delivered', label: 'Delivered or Received', whose: 'stock', field: 'delivered_quantity' },
  { value: 'returned', label: 'Returned', whose: 'stock', field: 'returned_quantity' },
  { value: 'to_replace', label: 'To Be Replaced', whose: 'stock', field: 'to_replace_quantity' },
  { value: 'taken', label: 'Taken of a Blanket Order', whose: 'stock', field: 'taken_quantity' },
  { value: 'billed', label: 'Billed', whose: 'money', field: 'billed_quantity' },
  { value: 'open_amount', label: 'Open Amount', whose: 'money', field: 'open_amount', isAmount: true },
  { value: 'paid', label: 'Paid', whose: 'money', field: 'paid_amount', isAmount: true },
  { value: 'credited', label: 'Credited', whose: 'money', field: 'credited_amount', isAmount: true },
  { value: 'written_off', label: 'Written Off', whose: 'money', field: 'written_off_amount', isAmount: true },
  { value: 'cost_quantity', label: 'Quantity in the Costs', whose: 'money', field: 'quantity' },
  { value: 'cost_value', label: 'Value in the Costs', whose: 'money', field: 'value', isAmount: true },
  { value: 'document_line', label: 'Line of a Document', whose: 'stock' },
] as const satisfies Kind[];
export type KindName = (typeof KINDS)[number]['value'];

/** Which of what a line of a document and its rows of the ledger both say is another. */
export const SAID = [
  { value: 'item', label: 'Item' }, { value: 'batch', label: 'Batch' }, { value: 'quantity', label: 'Quantity' }, { value: 'warehouse', label: 'Warehouse' },
] as const;
export type Said = (typeof SAID)[number]['value'];
