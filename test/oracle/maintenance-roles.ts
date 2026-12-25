/** The role table of docs/stages/06-equipment/design.md, as far as the model and the worked examples ask about it. */
import { ADMINISTRATOR, type PermissionSet } from './roles';

export type WorkshopSet = PermissionSet | 'technician' | 'maintenance manager';

const TECHNICIANS: WorkshopSet[] = ['technician', 'maintenance manager'];
const TABLE = {
  'write equipment and plans': ['maintenance manager'],
  'report a fault': ['employee', ...TECHNICIANS],
  'write a job': TECHNICIANS,
  'start and finish a job': TECHNICIANS,
  'make a job now': TECHNICIANS,
  'ask for parts': TECHNICIANS,
  'cancel a job without a plan': TECHNICIANS,
  'cancel a job with a plan': ['maintenance manager'],
  'reopen a job': ['maintenance manager'],
  'begin and end a standstill': TECHNICIANS,
  'enter a reading': ['employee', ...TECHNICIANS],
  'delete an own reading': TECHNICIANS,
  'delete a reading of somebody else': ['maintenance manager'],
  'correct a reading': ['maintenance manager'],
  'replace a meter': ['maintenance manager'],
  'copy a plan': ['maintenance manager'],
  'enter, correct and delete a standstill': ['maintenance manager'],
  'see and enter the cost of outside work': ['maintenance manager'],
  'read stock movements': ['clerk', 'manager', ...TECHNICIANS],
} satisfies Record<string, WorkshopSet[]>;

export type WorkshopAct = keyof typeof TABLE;

export const WORKSHOP_ADMINISTRATOR: WorkshopSet[] = [...ADMINISTRATOR, ...TECHNICIANS];

export const mayInWorkshop = (sets: WorkshopSet[], act: WorkshopAct): boolean =>
  (TABLE[act] as WorkshopSet[]).some((set) => sets.includes(set));
