import { defineAction } from '@objectstack/spec/ui';
import { whatLiesHere } from '../logic/shelves/what-lies-here.js';
import { refusals } from '../posting/refusals.js';

/** *Screens* of part 7E of docs/stages/07/design.md: what lies on a shelf and on every shelf in it. The page of a shelf by itself lists only what lies on that one. */
export const WhatLiesHere = defineAction({
  name: 'erp_what_lies_here',
  label: 'What Lies Here',
  objectName: 'erp_shelf',
  icon: 'package-search',
  type: 'script',
  order: 1,
  locations: ['record', 'record_row'],
  description: 'Shows what lies on this shelf and on all that stand in it, in walking order.',
  resultDialog: {
    title: 'What Lies Here',
    description: 'In the base unit of each item.',
    acknowledge: 'Close',
    fields: [
      {
        path: 'here',
        format: 'table',
        columns: [
          { path: 'shelf', label: 'Shelf' }, { path: 'code', label: 'Item' }, { path: 'name', label: 'Name' }, { path: 'batch', label: 'Batch' }, { path: 'on_hand', label: 'On hand' }, { path: 'unit', label: 'Unit' },
          { path: 'waiting', label: 'Waiting' }, { path: 'held', label: 'Held' },
        ],
      },
      { path: 'more', label: 'Rows Not Shown: Open a Shelf in It', format: 'text' },
    ],
  },
  refusals: refusals('DOCUMENT_NOT_FOUND'),
  handler: whatLiesHere,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});
