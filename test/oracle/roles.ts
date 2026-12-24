/** The role table of docs/stages/01/design.md, as far as the model and the worked examples ask about it. */
export type PermissionSet = 'employee' | 'clerk' | 'manager' | 'master data' | 'sees costs';

const TABLE = {
  'read on hand': ['employee', 'clerk', 'manager', 'master data'],
  'read the ledger': ['clerk', 'manager'],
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
  'create a batch': ['clerk', 'manager', 'master data'],
  'edit a batch': ['manager', 'master data'],
  'write a reorder level': ['manager'],
  'see and write unit costs': ['manager', 'sees costs'],
  // Only the actions do these, whoever presses the button.
  'write a ledger row': [],
  'write a balance': [],
  "set a document's status": [],
} satisfies Record<string, PermissionSet[]>;

export type Act = keyof typeof TABLE;

/** The administrator holds every set of the role table. */
export const ADMINISTRATOR: PermissionSet[] = ['employee', 'clerk', 'manager', 'master data'];

export const may = (sets: PermissionSet[], act: Act): boolean =>
  (TABLE[act] as PermissionSet[]).some((set) => sets.includes(set));
