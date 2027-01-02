/**
 * *Delete* above a list, for whoever may delete such records: the platform leaves it out for everybody else. It offers this button by itself only in a list that has no buttons of its own,
 * so a list of all lines that gets buttons names it, or it would be gone.
 */
export const DELETE_TICKED = { name: 'delete', operation: 'delete' as const, label: 'Delete', icon: 'trash-2', variant: 'danger' as const, confirmText: 'Delete {{ count }} records?' };

/** The buttons of several lists, for the list of all rows beside them: without any, a second tick there takes the first away without a word. */
export const buttonsOf = <Button>(lists: Record<string, { bulkActionDefs?: Button[] }>) => Object.values(lists).flatMap(({ bulkActionDefs = [] }) => bulkActionDefs);
