import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ChangeSalesBillDueDate, CorrectSalesBill, CreditSalesBill, PostSalesBill, PrintSalesBill, ReceiveForSalesBill, ReverseSalesBill } from '../../../actions/index.js';
import { correct, correctionFields, CORRECTIONS, replacesField } from '../correct-words.js';
import { billFields, billLists, billSections, CHANGE_DUE_DATE, MAKE_CREDITS, NOT_POSTED, post, POST_TICKED, reverse, REVERSE_BILL } from '../money-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_sales_bill: ObjectTranslationData = {
  label: '客户账单',
  pluralLabel: '客户账单',
  description: '向客户开出的账单，以及退给客户的贷项单。',
  fields: {
    ...correctionFields,
    ...replacesField,
    ...billFields('sales'),
    paper_net: { label: '不含税金额' },
    paper_tax: { label: '税额' },
    paper_total: { label: '合计' },
    customer: { label: '客户' },
    billing_address: { label: '开票地址', help: '留空时自动填入客户的地址，可以修改。' },
    reference: { label: '参考号', help: '例如客户的订单号。期初账单填写它在旧系统中的单号。' },
    from_spreadsheet: { label: '来自电子表格' },
    spreadsheet_date: { label: '电子表格中的账单日期' },
  },
  _validations: {
    erp_only_openings_from_spreadsheet: { message: '只能导入期初账单，每一行的 Kind 都要写 Opening。' },
    erp_number_from_spreadsheet: { message: '缺少参考号，每一行都要写。' },
  },
  _actions: {
    erp_correct_sales_bill: { ...correct('bill_number', ['other_prices', 'other_units', 'to_match', 'written_off']), refusals: refusalsOf(CorrectSalesBill) },
    erp_post_sales_bill: { ...post('bill_number', '账单'), successMessage: '{{ record.bill_number }} 已过账。', texts: NOT_POSTED, refusals: refusalsOf(PostSalesBill) },
    erp_reverse_sales_bill: { ...reverse('bill_date', REVERSE_BILL, '账单'), successMessage: '{{ record.bill_number }} 已由 {{ result.bill_number }} 冲销。', refusals: refusalsOf(ReverseSalesBill) },
    erp_receive_for_sales_bill: {
      label: '收款',
      description: '为 {{ record.bill_number }} 的未结金额生成收款单草稿。实际收到的金额不同时，请在草稿上修改，然后过账。',
      submitText: '生成草稿',
      params: { money_account: { label: '资金账户', helpText: '款项进入哪个账户。可以在草稿上修改。' } },
      successMessage: '已生成草稿 {{ result.number }}，请核对后过账。',
      refusals: refusalsOf(ReceiveForSalesBill),
    },
    erp_change_sales_bill_due_date: { ...CHANGE_DUE_DATE, successMessage: '{{ record.bill_number }} 的到期日已修改。', refusals: refusalsOf(ChangeSalesBillDueDate) },
    erp_credit_sales_bill: {
      ...MAKE_CREDITS,
      description: '为这张账单上已退回的货物生成贷项单草稿。',
      submitText: '退账',
      params: { price_only: { label: '仅退价款', helpText: '只退钱，不退货，例如价格开高了。草稿包含账单的每一行：请填写要退的金额，并删除其他行。' } },
      refusals: refusalsOf(CreditSalesBill),
    },
    erp_print_sales_bill: { label: '打印', description: '给客户的账单或贷项单。', refusals: refusalsOf(PrintSalesBill) },
  },
  _views: { default: { label: '全部客户账单' }, drafts: { label: '草稿', bulkActions: { erp_post_sales_bill: POST_TICKED } }, corrections: CORRECTIONS },
  _sections: billSections('sales'),
  _relatedLists: billLists('sales'),
};
