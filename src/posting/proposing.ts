/** What a list says about a ticked line that is on no draft, by the `why` of `LeftOut`: the `texts` of the actions for ticked lines. */
const leftOutTexts = {
  not_confirmed: { message: 'The order is not confirmed.' },
  nothing_open: { message: 'Nothing is open.' },
  drafts: { message: 'Already on these drafts: {{ drafts }}.', params: ['drafts'] },
  with_goods: { message: 'Goes with the goods of its order, and those are still open.' },
};
export const LEFT_OUT = {
  receive: leftOutTexts,
  deliver: {
    ...leftOutTexts,
    not_on_hand: { message: 'Not on hand.' },
    aside: { message: 'Waits for inspection, is held or is of a blocked batch: {{ by }}.', params: ['by'] },
    changed: { message: 'The stock has just changed. Press again.' },
    reserved: { message: 'Reserved for {{ holders }}.', params: ['holders'] },
    drafts_and_reserved: { message: 'Already on these drafts: {{ drafts }}. The rest is reserved for {{ holders }}.', params: ['drafts', 'holders'] },
  },
};
