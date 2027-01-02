/** Every refusal of the approvals of documents, by rule of docs/stages/07/design.md, part 7C. `people` are names, separated by commas. No message says an amount: not everybody who reads one may see prices. */
export const APPROVAL_REFUSALS = {
  // Rule 341: the rows of Approvals
  APPROVERS_MISSING: { message: 'Name at least one person who approves.', status: 400 },
  NOT_AN_APPROVER: {
    message: 'Nobody who is chosen here can approve. Give {{people}} the position Approver first.',
    status: 409,
    params: ['people'],
    reasons: {
      inactive: { message: '{{people}} can no longer sign in, so they cannot approve. Choose somebody else.' },
      position: { message: '{{people}} cannot approve yet. Give them the position Approver first, or choose somebody else.' },
    },
  },
  APPROVAL_ROW_TAKEN: {
    message: 'There is an active row for this kind of document and this amount already. Change that one, or enter another amount.',
    status: 409,
  },
  NO_AMOUNT_FOR_KIND: { message: 'Requests, issues and transfers have no price, so all of them need the approval. Set Above to zero.', status: 400 },

  // Rules 343 to 345: the asking buttons, and what a document that waits refuses
  WAITS_FOR_APPROVAL: {
    message: '{{document}} waits for the approval of {{people}}, so nothing on it can change. Whoever asked or may change it can press Recall.',
    status: 409,
    params: ['document', 'people'],
  },
  NO_OTHER_APPROVER: {
    message: '{{document}} needs an approval, and nobody is left who can give it: whoever wrote a document or asks for it does not approve it. Have another approver added under Approvals.',
    status: 409,
    params: ['document'],
    reasons: {
      agent: { message: '{{document}} needs your approval, and an assistant cannot give it for you. Press the button yourself.' },
    },
  },
  APPROVAL_NOT_STARTED: {
    message: 'Nobody could be asked to approve {{document}}, and it is as it was before. Press again. If that does not help, tell your administrator.',
    status: 409,
    params: ['document', 'people'],
    reasons: {
      // One of the company's own, which locks nothing: rule 351. The platform opens one request for a document at a time.
      other: { message: '{{document}} needs an approval, but {{people}} is asked about it already, by an approval that your company has set up. Press again once that is answered.' },
    },
  },
  OPEN_TO_APPROVE: { message: '{{document}} needs your approval. Open it, read it, and press the button there.', status: 409, params: ['document'] },
  APPROVED_BY_AN_AGENT: { message: 'An assistant does not approve a document by confirming, submitting or posting it.', status: 403 },
};
