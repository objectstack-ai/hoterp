import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_statement_line: ObjectTranslationData = {
  label: '对账单明细',
  pluralLabel: '对账单明细',
  description: '对账单上的一张账单、贷项单、收付款或一笔冲减，或期末未结的款项。',
  fields: {
    statement: { label: '对账单' },
    line_number: { label: '行号' },
    part: { label: '部分', options: { moved: '期间发生', open: '期末未结', both: '期间发生且期末未结' } },
    open_number: { label: '未结部分的行号' },
    line_date: { label: '日期' },
    document_number: { label: '单据' },
    reference: { label: '参考号' },
    kind: { label: '类型', options: { bill: '账单', credit: '贷项单', opening: '期初', payment: '收付款', reversal: '冲销单', written_off: '冲减', write_off_undone: '撤销冲减' } },
    currency: { label: '币种' },
    amount: { label: '金额' },
    balance: { label: '余额' },
    due_date: { label: '到期日' },
    open_amount: { label: '未结金额' },
    days_overdue: { label: '逾期天数' },
  },
  _views: { default: { label: '全部明细' } },
};
