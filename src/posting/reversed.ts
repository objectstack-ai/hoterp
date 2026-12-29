/** What *Reverse* of a receipt answers besides that it is done: `reversedAnswer` in src/logic/stock/right-receipt.ts. An outcome names what was found, and `reversed` stands in front of each. */
export const reversedReceipt = (reversed: string, { count_again, date }: { count_again: string; date: string }) => ({
  count_again: reversed + count_again, date: reversed + date, count_again_and_date: reversed + count_again + date,
});
