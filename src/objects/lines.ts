import { P } from '@objectstack/spec';

/**
 * A line is made on its document. A list that collects lines of many documents, such as *To Deliver* or *Credited Short*, has no record that this could look at, and so it offers to add none, on a computer, on a phone or while
 * it is empty. The page of the document has one: there it goes on by who may add a line.
 */
export const MADE_ON_ITS_DOCUMENT = { userActions: { create: { visibleWhen: P`record.id != null` } } };
