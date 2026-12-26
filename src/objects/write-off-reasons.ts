/** Why less was paid than was open. The last two are for the accounts manager only (rule 64). */
export const WRITE_OFF_REASONS = [
  { value: 'early_payment_discount', label: 'Early Payment Discount' },
  { value: 'bank_charge', label: 'Bank Charge' },
  { value: 'withheld_tax', label: 'Withheld Tax' },
  { value: 'small_difference', label: 'Small Difference' },
  { value: 'will_not_be_paid', label: 'Will Not Be Paid' },
];
export const MANAGERS_REASONS = ['small_difference', 'will_not_be_paid'];
