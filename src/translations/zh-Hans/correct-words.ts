/** Rules 408 to 410 of docs/stages/07/design.md: the button *Correct*, the two fields that it writes, and the list of what it left as a draft. */
export const correctionFields = {
  corrects: { label: '更正的单据', help: '本单据所替代的已冲销单据。' },
  corrected_by: { label: '更正后的单据', help: '替代本单据的单据，过账后才生效。' },
};
export const replacesField = { replaces: { label: '替代' } };
export const CORRECTIONS = { label: '未过账的更正' };

const TOLD = {
  dated_today: '日期为今天，因为不能按原单据的日期冲销',
  other_prices: '这些行的价格、折扣或税率与原来不同',
  other_units: '这些行的单位换算已经改变，请核对数量',
  to_match: '重新变为未结：新单据过账后，请再与它们核销',
  written_off: '原来有冲减：如果仍然需要，请再次冲减',
  cost_entries: '引用了它的成本单：请冲销后重新录入',
  left_since: '这些货物之后已有出库，出库的成本会改变。过账之前，请先把草稿的日期改为正确日期',
  right_date: '正确日期',
  count_again: '请重新盘点这些货物',
};

/** `number` is the field with the document's number. `told` is what the answer can say beside the new draft. */
export const correct = (number: string, told: (keyof typeof TOLD)[]) => ({
  label: '更正',
  description: `用于有录入错误、但确实发生过的业务。系统会冲销它，并生成一张内容相同的草稿：请在草稿里改正错误，然后过账。在此之前，{{ record.${number} }} 不计入任何数字。`,
  submitText: '冲销并生成草稿',
  preflight: { fields: { proposed_date: '建议日期', ...(told.includes('left_since') ? { left_since: '之后已有出库：用这个日期，出库的成本会改变', left_since_closed: '之后已有出库，而那一天已经关账，所以不能更正' } : {}), ...(told.includes('count_again') ? { counted: '之后已盘点过，盘点可能已经发现这个错误' } : {}) } },
  params: { date: { label: '日期', helpText: '冲销单和草稿的日期。留空表示用建议日期。' } },
  resultDialog: {
    title: '已冲销，并生成了新草稿', description: '草稿已在这个窗口后面打开：请改正错误，然后过账。', acknowledge: '关闭',
    fields: Object.fromEntries((['dated_today', ...told] as const).map((one) => [one, TOLD[one]])),
    columns: { drafts: { number: '草稿', date: '日期', reversal: '冲销单' } },
  },
});
