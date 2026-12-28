/** The refusals of the export for the accounting software, rules 90 to 92 of docs/stages/03/design.md. `export` and `newest` are numbers of exports. */
export const EXPORT_REFUSALS = {
  // One at a time is made or taken back
  EXPORT_BUSY: {
    message: 'Another export is being made or taken back right now. Try again in a minute.',
    status: 409,
    params: ['export'],
    reasons: {
      making: { message: '{{export}} is still being made. Try again when it is done.' },
      stopped: { message: '{{export}} is still being made: it stopped with an error, and HotERP tries again every minute. An accounts manager can take it back.' },
      taking_back: { message: '{{export}} is still being taken back. Try again when it is done.' },
    },
  },
  EXPORT_NOT_MADE: { message: '{{export}} cannot be taken back: it has been taken back already.', status: 409, params: ['export'] },
  EXPORT_NOT_NEWEST: { message: 'Only the newest export can be taken back, and that is {{newest}}. Take that one back first, then {{export}}.', status: 409, params: ['export', 'newest'] },
};
