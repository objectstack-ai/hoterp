import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/**
 * Card 8: rules 122 and 123. Both lists are worked out when the button is pressed, and shown as a table (`resultDialog`). How a table of 800 rows looks there, and
 * how fast the trail is: docs/stages/04/trials.md.
 */
export const WhereDidItGo = defineAction({
  name: 'erp_where_did_it_go',
  label: 'Where Did It Go',
  objectName: 'erp_batch',
  icon: 'move-right',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_trace_batches'],
  description: 'Lists the work orders that used this batch, what they made, and so on, and to whom it was sold.',
  ai: {
    exposed: true,
    requiresConfirmation: false,
    description: 'Lists level by level which work orders used a batch, what they made of it, and where that went. Changes nothing.',
  },
  // Card 8 adds the table. Without its own word the button would say "I have saved this".
  resultDialog: { title: 'Where Did It Go', acknowledge: 'Close' },
  ...notBuiltYet(['erp_trace_batches']),
});

export const WhatIsInIt = defineAction({
  name: 'erp_what_is_in_it',
  label: 'What Is in It',
  objectName: 'erp_batch',
  icon: 'move-left',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_trace_batches'],
  description: 'Lists the work orders that made this batch, what they used, and so on, and which supplier it came from.',
  ai: {
    exposed: true,
    requiresConfirmation: false,
    description: 'Lists level by level which work orders made a batch, what they used, and which supplier that came from. Changes nothing.',
  },
  // Card 8 adds the table. Without its own word the button would say "I have saved this".
  resultDialog: { title: 'What Is in It', acknowledge: 'Close' },
  ...notBuiltYet(['erp_trace_batches']),
});
