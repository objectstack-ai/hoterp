/**
 * *Delete* above a list, for whoever may delete such records: the platform leaves it out for everybody else. It offers this button by itself only in a list that has no buttons of its own,
 * so a list of all lines that gets buttons names it, or it would be gone.
 */
export const DELETE_TICKED = { name: 'delete', operation: 'delete' as const, label: 'Delete', icon: 'trash-2', variant: 'danger' as const, confirmText: 'Delete {{ count }} records?' };
