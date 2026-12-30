/**
 * Where the page goes after a button that makes drafts and has a dialog: to the draft, when it made just one and has nothing else to say. The console reads `redirectUrl` from the answer.
 *
 * `made` are the drafts with their ids, `answer` is what the dialog shows, `named` the field of it that lists the drafts. The dialog stays over the draft until somebody closes it. ⛔ Not when something was
 * left out or waits for something: that is about the rows of the list, which should still be behind the dialog. There, as with several drafts, the number of a draft in the dialog opens it (`recordLink`).
 */
export const openTheOnly = <Answer extends object>(object: string, made: { id: string }[], answer: Answer, named: 'drafts' | 'made'): Answer & { redirectUrl?: string; openIn?: 'self' } => {
  const says = (value: unknown) => (Array.isArray(value) ? value.length > 0 : value != null && value !== '');
  const more = Object.entries(answer).some(([field, value]) => field !== named && field !== 'succeeded' && says(value));
  return made.length === 1 && !more ? { ...answer, redirectUrl: `/apps/app.objectstack.hoterp/${object}/record/${made[0].id}`, openIn: 'self' } : answer;
};
