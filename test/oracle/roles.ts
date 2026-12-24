/** The role tables of docs/stages/01/design.md, docs/stages/02/design.md and docs/stages/04/design.md, as far as the model and the worked examples ask about them. */
export type PermissionSet =
  | 'employee' | 'clerk' | 'manager' | 'master data' | 'sees costs' | 'sales' | 'purchasing'
  | 'production' | 'shop floor' | 'fetches materials';

const TABLE = {
  'read on hand': ['employee', 'clerk', 'manager', 'master data', 'production', 'shop floor', 'fetches materials'],
  'read the ledger': ['clerk', 'manager', 'production'],
  'write a movement': ['clerk', 'manager'],
  'post a movement': ['clerk', 'manager'],
  'post a correction': ['manager'],
  'post an issue of a batch that has expired since': ['manager'],
  'reverse a movement': ['manager'],
  'write a count': ['clerk', 'manager'],
  "read a count's system quantity": ['manager'],
  'post a count': ['manager'],
  'add a closing': ['manager'],
  'write master data': ['master data'],
  'create a batch': ['clerk', 'manager', 'master data', 'production'],
  'edit a batch': ['manager', 'master data'],
  'write a reorder level': ['manager'],
  'see and write unit costs': ['manager', 'sees costs'],
  // Stage 2
  'read a sales order': ['sales', 'purchasing', 'clerk', 'manager'],
  'write a sales order': ['sales'],
  'reserve and release': ['sales', 'manager'],
  'see sales prices': ['sales', 'master data'],
  'write a sales price': ['master data'],
  'read a purchase order': ['sales', 'purchasing', 'clerk', 'manager'],
  'write a purchase order': ['purchasing'],
  'see purchase prices': ['purchasing', 'manager', 'sees costs'],
  'write a supplier item': ['purchasing'],
  // Returns to suppliers and from customers are among the receipts and deliveries.
  'write a receipt': ['purchasing', 'clerk', 'manager'],
  'post a receipt': ['clerk', 'manager'],
  'write a delivery': ['sales', 'clerk', 'manager'],
  'post a delivery': ['clerk', 'manager'],
  'post a delivery of services only': ['sales', 'clerk', 'manager'],
  'reverse a receipt or delivery': ['manager'],
  // Stage 4, part 4A
  'read a bill': ['production', 'manager'],
  'write a bill': ['production'],
  'read a work center': ['shop floor', 'production', 'clerk', 'manager', 'sales', 'purchasing'],
  'write a work center': ['production'],
  'see hourly rates': ['sees costs'],
  'read a work order': ['shop floor', 'fetches materials', 'production', 'clerk', 'manager', 'sales', 'purchasing'],
  'write a work order': ['production'],
  'write a material issue': ['fetches materials', 'production', 'clerk', 'manager'],
  'post a material issue': ['fetches materials', 'clerk', 'manager'],
  'reverse a material issue': ['manager'],
  'write a report': ['shop floor', 'production'],
  "stop somebody else's work": ['production'],
  'reverse a report': ['production'],
  'follow a batch': ['production', 'clerk', 'manager'],
  // Only the actions do these, whoever presses the button.
  'write a ledger row': [],
  'write a balance': [],
  "set a document's status": [],
  "set an order line's delivered or reserved quantity": [],
  "set a work order's made or good quantity": [],
} satisfies Record<string, PermissionSet[]>;

export type Act = keyof typeof TABLE;

/** The administrator holds every set of the role table. */
export const ADMINISTRATOR: PermissionSet[] = [
  'employee', 'clerk', 'manager', 'master data', 'sales', 'purchasing', 'production', 'shop floor', 'fetches materials',
];

export const may = (sets: PermissionSet[], act: Act): boolean =>
  (TABLE[act] as PermissionSet[]).some((set) => sets.includes(set));
