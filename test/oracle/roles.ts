/** The role tables of docs/stages/01 to 04/design.md, docs/stages/06-quality/design.md and docs/stages/07/design.md, as far as the model and the worked examples ask about them. */
export type PermissionSet =
  | 'employee' | 'clerk' | 'manager' | 'master data' | 'sees costs' | 'sales' | 'purchasing'
  | 'accounts' | 'accounts manager' | 'production' | 'shop floor' | 'fetches materials' | 'inspector' | 'quality manager' | 'approver'
  /** The owner and the administrators of the organization, a role of the platform and no position (part 7F). */
  | 'administers';

const TABLE = {
  'read on hand': ['employee', 'clerk', 'manager', 'master data', 'production', 'shop floor', 'fetches materials', 'inspector', 'quality manager'],
  'read the ledger': ['clerk', 'manager', 'accounts', 'accounts manager', 'production'],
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
  'read a movement': ['clerk', 'manager', 'accounts', 'accounts manager', 'production', 'approver'],
  'see unit costs': ['manager', 'sees costs', 'approver'],
  'see and write unit costs': ['manager', 'sees costs'],
  // Stage 2
  // *Production* reads the orders of both kinds and everybody's requests with part 4B.
  'read a sales order': ['sales', 'purchasing', 'clerk', 'manager', 'accounts', 'accounts manager', 'production', 'approver'],
  'write a sales order': ['sales'],
  'reserve and release': ['sales', 'manager'],
  'see sales prices': ['sales', 'master data', 'accounts', 'accounts manager', 'approver'],
  'write a sales price': ['master data'],
  'read a purchase order': ['sales', 'purchasing', 'clerk', 'manager', 'accounts', 'accounts manager', 'production', 'approver'],
  'write a purchase order': ['purchasing'],
  'see purchase prices': ['purchasing', 'manager', 'sees costs', 'accounts', 'accounts manager', 'approver'],
  'write a supplier item': ['purchasing'],
  // Everybody writes, submits and withdraws their own requests and reads no others.
  'write a request': ['employee', 'sales', 'purchasing', 'clerk', 'manager', 'master data', 'production'],
  "read everybody's requests": ['purchasing', 'production', 'approver'],
  // Set item and warehouse, reject, close.
  'decide on a request': ['purchasing'],
  // Returns to suppliers and from customers are among the receipts and deliveries.
  'write a receipt': ['purchasing', 'clerk', 'manager'],
  'post a receipt': ['clerk', 'manager'],
  'write a delivery': ['sales', 'clerk', 'manager'],
  'post a delivery': ['clerk', 'manager'],
  'post a delivery of services only': ['sales', 'clerk', 'manager'],
  'reverse a receipt or delivery': ['manager'],
  // Stage 3, parts 3A and 3B
  'read a sales bill': ['sales', 'accounts', 'accounts manager'],
  'write a sales bill': ['accounts', 'accounts manager'],
  'read a purchase bill': ['purchasing', 'accounts', 'accounts manager'],
  'write a purchase bill': ['accounts', 'accounts manager'],
  'accept a difference': ['purchasing', 'accounts manager'],
  'post an opening or settled outside': ['accounts manager'],
  'reverse a bill or payment': ['accounts manager'],
  'read receivables': ['sales', 'accounts', 'accounts manager'],
  'read payables': ['purchasing', 'accounts', 'accounts manager'],
  'write a payment': ['accounts', 'accounts manager'],
  'match and undo': ['accounts', 'accounts manager'],
  'change a due date': ['accounts', 'accounts manager'],
  'write off a discount, bank charge or withheld tax': ['accounts', 'accounts manager'],
  'write off for any reason': ['accounts manager'],
  'set a credit limit': ['accounts manager'],
  'approve credit': ['accounts manager'],
  'take an approval back': ['accounts manager'],
  'approve a payment or bill': ['accounts manager'],
  'deliver only after the deposit': ['accounts manager'],
  'let an order through without its deposit': ['accounts manager'],
  'see whether a deposit is in': ['sales', 'accounts', 'accounts manager'],
  'set the amounts for approvals': ['accounts manager'],
  'hold payments to a supplier': ['accounts manager'],
  'undo and write off money that a payment took out': ['accounts manager'],
  'close the accounts': ['accounts manager'],
  'make an export': ['accounts', 'accounts manager'],
  'take back an export': ['accounts manager'],
  'write terms, rates and accounts': ['accounts manager'],
  // Stage 3, part 3C
  'export the stock summary': ['manager'],
  'export the stock summary at cost': ['manager', 'accounts', 'accounts manager'],
  'read what goods cost': ['manager', 'sees costs', 'accounts', 'accounts manager'],
  'read margins': ['accounts manager'],
  'set a cost': ['manager', 'accounts manager'],
  'add a cost': ['accounts', 'accounts manager'],
  'reverse a cost entry': ['accounts manager'],
  // Stage 4, part 4A
  'read a bill': ['production', 'manager'],
  'write a bill': ['production'],
  'read a work center': ['shop floor', 'production', 'clerk', 'manager', 'sales', 'purchasing'],
  'write a work center': ['production'],
  'see hourly rates': ['sees costs', 'approver'],
  'read a work order': ['shop floor', 'fetches materials', 'production', 'clerk', 'manager', 'sales', 'purchasing', 'inspector', 'quality manager'],
  'write a work order': ['production'],
  'write a material issue': ['fetches materials', 'production', 'clerk', 'manager'],
  'post a material issue': ['fetches materials', 'clerk', 'manager'],
  'reverse a material issue': ['manager'],
  // *Reserve* and *Free Materials*, with part 4B.
  'reserve for a work order': ['production', 'manager'],
  // *Make*, *Make What Is Missing*, and *Request What Is Missing* on a work order, with part 4B.
  'make what is missing': ['production'],
  'write a report': ['shop floor', 'production'],
  "stop somebody else's work": ['production'],
  'reverse a report': ['production'],
  'follow a batch': ['production', 'clerk', 'manager'],
  // Stage 5
  'read the plan': ['purchasing', 'production', 'manager'],
  'calculate the plan': ['purchasing', 'production'],
  'read what is late for customers': ['purchasing', 'production', 'manager', 'sales'],
  'order suggestions': ['purchasing'],
  'request suggestions': ['purchasing', 'production'],
  'make suggestions': ['production'],
  'write how an item is planned': ['purchasing', 'production', 'master data'],
  'write how a warehouse is planned': ['master data'],
  'order outside work': ['purchasing'],
  // Stage 6, the quality half
  'write an inspection plan': ['quality manager'],
  'set the plans of an item and trust a supplier': ['quality manager'],
  'inspect goods': ['inspector', 'quality manager'],
  'choose another plan': ['quality manager'],
  'hold goods': ['inspector', 'quality manager', 'clerk', 'manager', 'fetches materials'],
  'decide on held goods': ['quality manager'],
  'block a batch': ['quality manager'],
  // Stage 7, part 7B. The prices and the files of a contract are for those who see the prices of that side.
  'read a blanket sales order': ['sales', 'purchasing', 'clerk', 'manager', 'accounts', 'accounts manager', 'production'],
  'write a blanket sales order': ['sales'],
  'read a blanket purchase order': ['sales', 'purchasing', 'clerk', 'manager', 'accounts', 'accounts manager', 'production'],
  'write a blanket purchase order': ['purchasing'],
  // Not whoever sees purchase prices by *Sees Costs* or as an approver.
  'read a contract of a blanket purchase order': ['purchasing', 'manager', 'accounts', 'accounts manager'],
  // Stage 7, part 7C. *Approver* is held beside other positions, or alone.
  'write a row of approvals': ['accounts manager'],
  // The switch in Settings. Master data keeps the rest of Settings, and not this.
  'let approvers approve their own documents': ['accounts manager'],
  // Stage 7, part 7D. *Sees costs* there is the capability of stage 3, which purchasing and both sets of accounts have too.
  'read a conversion': ['clerk', 'manager', 'purchasing', 'sees costs', 'accounts', 'accounts manager'],
  'write a conversion': ['clerk', 'manager'],
  'post a conversion': ['clerk', 'manager'],
  'reverse a conversion': ['manager'],
  // Stage 7, part 7E. *Put Away* is for whoever writes movements, *Move* also for whoever inspects or decides.
  'write a shelf': ['manager', 'master data'],
  'delete a shelf': ['master data'],
  'write a usual shelf': ['clerk', 'manager', 'master data'],
  'move what waits or is held': ['clerk', 'manager', 'inspector', 'quality manager'],
  // Stage 7, part 7F. *Correct* is for whoever reverses the document and writes one like it.
  'read the checks': ['manager', 'accounts manager', 'accounts', 'administers'],
  'check now': ['manager', 'accounts manager', 'administers'],
  'read differences of stock': ['manager', 'accounts manager', 'accounts', 'clerk', 'administers'],
  'read differences of money': ['accounts manager', 'accounts', 'administers'],
  'rebuild stock': ['manager'],
  'rebuild money': ['accounts manager'],
  // Only the actions do these, whoever presses the button.
  'write a ledger row': [],
  'write a balance': [],
  "set a document's status": [],
  "set an order line's delivered or reserved quantity": [],
  "set a request line's ordered quantity": [],
  'write a value row': [],
  "set an open amount or an order line's billed quantity": [],
  "set a work order's made or good quantity": [],
  'set what waits or is held': [],
} satisfies Record<string, PermissionSet[]>;

export type Act = keyof typeof TABLE;

/** The administrator holds every set of the role table. */
export const ADMINISTRATOR: PermissionSet[] = [
  'employee', 'clerk', 'manager', 'master data', 'sales', 'purchasing', 'accounts', 'accounts manager', 'production', 'shop floor', 'fetches materials',
  'inspector', 'quality manager',
];

export const may = (sets: PermissionSet[], act: Act): boolean =>
  (TABLE[act] as PermissionSet[]).some((set) => sets.includes(set));
