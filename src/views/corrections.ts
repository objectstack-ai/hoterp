/** Rules 408 and 410 of docs/stages/07/design.md: the list *Corrections Not Posted*, whose number stands on the *Stock Overview* and on the *Accounts Overview*. Until such a draft is posted, its goods or its money are missing in the books. */
export const CORRECTS = { field: 'corrects', operator: 'is_not_null' as const };
