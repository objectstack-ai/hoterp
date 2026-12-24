/**
 * Source texts for the buttons of purchase requests, because a body cannot import. ⛔ Never copy them by hand.
 */

/** A request is submitted, withdrawn, changed and deleted by nobody but its writer. For a button of the request itself, after `ctx.record` was checked. */
export const WRITER_ONLY = "if (ctx.record.owner_id !== ctx.user.id) throw { code: 'NOT_YOUR_REQUEST', params: { document: ctx.record.request_number } };";
