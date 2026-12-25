/**
 * What the quantities of all objects have in common: at most ten digits before the point and five after it, which a JavaScript number holds
 * exactly (src/posting/quantities.ts).
 *
 * They declare no `scale`, because the platform fills a number up with zeros to its scale. An item is kept in 0 to 5 decimals, so 3 pieces
 * would be shown as 3.00000. Without it a number is shown as it is. `atMostFiveDecimals` refuses the sixth decimal instead, for the
 * quantities that a person enters. Those that posting
 * writes come out of whole hundred-thousandths and cannot have one, and the difference on a count is rounded to them.
 */
export const QUANTITY = { type: 'number', precision: 15, max: 9_999_999_999.99999 } as const;
/** Prices and unit costs, for the same reason: on the paper of a customer, 100 is not 100.00000. */
export const PRICE = { ...QUANTITY, min: 0 } as const;

/** The validation of a quantity or a price that a person enters. `subject` begins the message. */
export const atMostFiveDecimals = (field: string, subject: string) => ({
  name: `erp_${field}_decimals`,
  type: 'script' as const,
  condition: {
    dialect: 'cel' as const,
    source: `has(record.${field}) && record.${field} != null && !matches(string(double(record.${field})), '^-?[0-9]+([.][0-9]{1,5})?$')`,
  },
  message: `${subject} has more than 5 decimals. Enter at most 5.`,
});

/** The same for what has two decimals at most, such as the run of a machine. */
export const atMostTwoDecimals = (field: string, subject: string) => ({
  name: `erp_${field}_decimals`,
  type: 'script' as const,
  condition: {
    dialect: 'cel' as const,
    source: `has(record.${field}) && record.${field} != null && !matches(string(double(record.${field})), '^-?[0-9]+([.][0-9]{1,2})?$')`,
  },
  message: `${subject} has more than 2 decimals. Enter at most 2.`,
});
