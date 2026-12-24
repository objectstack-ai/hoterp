/**
 * The messages in the inboxes, for a `from`: one for each notification and person. With several servers the platform may put one
 * notification there twice (objectstack-ai/objectstack#45146). A second notification of the app still counts.
 */
export const INBOX = '(select distinct on (notification_id, user_id) * from sys_inbox_message)';
