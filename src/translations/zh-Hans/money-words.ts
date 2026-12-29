import type { ObjectTranslationData } from '@objectstack/spec/system';
import { orderOfLine } from './order-words.js';
import { atMostFiveDecimals } from './words.js';

/** What bills, payments and open items of both sides have in common: the Chinese of `src/objects/money.ts`. */
type Fields = NonNullable<ObjectTranslationData['fields']>;
type Side = 'sales' | 'purchase';
const PARTY = { sales: '客户', purchase: '供应商' };
const ORDER = { sales: '销售订单', purchase: '采购订单' };
const BILL = { sales: '账单', purchase: '供应商账单' };
const ITEM = { sales: '应收款', purchase: '应付款' };
/** What the money of a payment is called on either side. */
const PAID = { sales: '收款', purchase: '付款' };

const status = { label: '状态', options: { draft: '草稿', posted: '已过账', reversed: '已冲销', reversal: '冲销单' } };
const reverses = { label: '冲销的单据' };
const forBodies = { last_line_number: { label: '最后行号' }, today: { label: '今天' } };
const EXCHANGE_RATE = { label: '汇率', help: '当天 1 单位公司本币可以兑换多少这种货币。' };
const ACCOUNTING_EXPORT = { label: '财务导出' };
export const TAX_BY_RATE = '各税率的税额';
/** The tabs with the lines of a document and with its reversal, and that of an order's or a movement's line with its bills. */
const LINES = { label: '明细' };
const REVERSED_BY = { label: '冲销单' };
export const BILLS = { label: '账单' };
export const UNDONE_BY = { label: '撤销记录' };
export const WRITE_OFF_REASONS = {
  early_payment_discount: '提前付款折扣', bank_charge: '银行手续费', withheld_tax: '代扣税款', small_difference: '小额差异', will_not_be_paid: '不再收付',
};

/** Rule 95 of docs/stages/03/design.md: on payments and on suppliers' bills. */
export const approvalFields = (help: string) => ({
  approval: { label: '审批', help, options: { not_needed: '不需要', needed: '待批准', given: '已批准' } },
  approved_by: { label: '批准人' },
  approved_at: { label: '批准时间' },
  approved_amount: { label: '批准金额', help: '金额不超过它时，批准有效。' },
}) satisfies Fields;
export const TO_APPROVE = { label: '待批准' };
/** The two buttons, on a document that is called `document`. */
export const approve = (number: string, document: string) => ({
  label: '批准', description: `批准 {{ record.${number} }}。批准对不超过现在的金额有效，${document}改成更高的金额后需要重新批准。`, submitText: '批准',
  params: { updated_at: { label: '最后修改' } },
});
export const APPROVED_PAYMENT = {
  resultDialog: {
    title: '已批准',
    description: '如果与您想批准的不符，请点“撤回批准”。',
    acknowledge: '关闭',
    fields: { document: '单号', amount: '金额', on_hold: '付款已暂停，仍然批准', left_over: '剩余金额（没有对应的账单或订单）', orders: '预付的订单' },
    columns: { orders: { line: '行号', order: '订单', amount: '金额', left: '还可以预付', above: '超出' } },
  },
};
export const takeApprovalBack = (number: string) => ({
  label: '撤回批准', confirmText: `确定撤回 {{ record.${number} }} 的批准？重新批准后才能过账。`, successMessage: `{{ record.${number} }} 的批准已撤回。`,
});

export const billFields = (side: Side) => ({
  bill_number: { label: '单号' },
  status,
  posted_at: { label: '过账时间' },
  kind: {
    label: '类型',
    help: '“期初”是切换系统当天的欠款。“外部已结”是在旧系统中已经开过账单的货物，或赠送的货物。这两种只有财务主管可以过账。',
    options: { bill: '账单', credit: '贷项单', opening: '期初', settled_outside: '外部已结' },
  },
  bill_date: { label: '账单日期', help: '可以早于今天，不能晚于今天。' },
  payment_terms: { label: '付款条件', help: `留空时使用${PARTY[side]}的付款条件。` },
  due_date: { label: '到期日', help: '按账单日期和付款条件算出，可以修改。' },
  currency: { label: '币种', help: `选择${PARTY[side]}时自动填入。留空时使用${PARTY[side]}的币种；${PARTY[side]}没有设置时，使用公司的币种。账单有明细行后不能再修改。` },
  rate_date: { label: '汇率日期' },
  use_deposits: { label: '使用定金', help: '过账时，自动用掉为这张账单上的订单预先支付的款项。' },
  note: { label: '备注' },
  opening_amount: { label: '期初金额', help: side === 'sales' ? '客户欠我们时大于零，我们欠客户时小于零。' : '我们欠供应商时大于零，供应商欠我们时小于零。' },
  net: { label: '不含税金额' },
  tax: { label: '税额' },
  total: { label: '合计', help: '含税。' },
  [side === 'sales' ? 'receivable' : 'payable']: { label: ITEM[side] },
  open_amount: { label: '未结金额', help: '还没有结清的部分。' },
  company_amount: { label: '本币金额', help: '按账单日期的汇率，把合计折算成公司本币。' },
  exchange_rate: EXCHANGE_RATE,
  accounting_export: ACCOUNTING_EXPORT,
  reverses,
  ...forBodies,
}) satisfies Fields;
export const billSections = (side: Side) => ({
  bill: { label: BILL[side] }, lines: { label: '明细' }, totals: { label: '合计' }, more: { label: '其他' },
});

export const billLists = (side: Side) => {
  const bill = side === 'sales' ? 'erp_sales_bill' : 'erp_purchase_bill';
  return { [`${bill}_line`]: LINES, [`${bill}_tax`]: { label: TAX_BY_RATE }, [bill]: REVERSED_BY };
};
/** On a line of a bill. */
export const CREDITS = { label: '贷项单' };

export const billLineFields = (side: Side) => ({
  name: { label: '名称' },
  line_number: { label: '行号' },
  order_line: { label: '订单行' },
  ...orderOfLine(side === 'sales' ? 'sales_order' : 'purchase_order'),
  movement_line: { label: '出入库明细', help: '没有订单的收发货物。' },
  credited_line: { label: '退账的明细行', help: '用于贷项单：它更正的已过账账单上的明细行。' },
  reversed_line: { label: '被冲销的明细行' },
  price_only: { label: '仅退价款', help: '只退钱，不退货：已开账单的数量不变。' },
  category: { label: '费用类别', help: '没有货物的行是什么费用，例如运费。' },
  item: { label: '物料' },
  item_code: { label: '物料编码' },
  description: { label: '说明', help: '打印在明细行上。' },
  quantity: { label: '数量' },
  unit: { label: '单位', help: '物料的基本单位或其他单位之一。' },
  base_units_per_unit: { label: '折合基本单位', help: '订单行确认时，一个这种单位等于多少基本单位。' },
  base_quantity: { label: '基本单位数量' },
  base_unit: { label: '基本单位' },
  price: { label: '价格', help: '本行一个单位的不含税价格。' },
  discount: { label: '折扣' },
  amount: { label: '金额', help: side === 'sales' ? '不含税。' : '不含税。可以改动几分钱，与纸质单据保持一致。' },
  tax_rate: { label: '税率' },
  tax: { label: '税额', help: '用于贷项单：它更正的明细行的税额中，这一行所占的部分。' },
  rate_date: { label: '汇率日期' },
  company_amount: { label: '本币金额', help: '按账单的汇率，把金额折算成公司本币。' },
  exchange_rate: EXCHANGE_RATE,
}) satisfies Fields;
/** The document that a line or a tax row belongs to. */
export const billOfLine = (side: Side) => ({ label: BILL[side] });
export const billLineSections = { line: { label: '明细' }, price: { label: '价格' } };
export const billLineValidations = {
  erp_quantity_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：数量'),
  erp_price_decimals: atMostFiveDecimals('第 {{ record.line_number }} 行：价格'),
  erp_goods_line_above_zero: { message: '第 {{ record.line_number }} 行：货物的数量必须大于零。只有填写费用类别的行可以小于零。' },
};
export const ALL_LINES = { default: { label: '全部明细' } };

export const billTaxFields = (side: Side) => ({
  name: { label: '名称' },
  tax_rate: { label: '税率' },
  percentage: { label: '百分比', help: '这张账单上使用的百分比。' },
  taxed_amount: { label: '计税金额' },
  tax: { label: '税额', ...(side === 'purchase' && { help: '可以改动，与纸质单据保持一致。' }) },
}) satisfies Fields;

export const paymentFields = (side: Side) => ({
  payment_number: { label: '单号' },
  status,
  posted_at: { label: '过账时间' },
  payment_date: { label: '日期', help: '款项实际收付的日期。可以早于今天，不能晚于今天。' },
  money_account: { label: '资金账户' },
  method: { label: '付款方式', options: { transfer: '转账', cash: '现金', cheque: '支票', card: '银行卡', other: '其他' } },
  reference: { label: '参考号', help: '银行对账单或支票上的内容。' },
  currency: { label: '币种', help: `留空时使用${PARTY[side]}的币种。${PAID[side]}单有明细行后不能再修改。` },
  amount: { label: '金额' },
  account_currency: { label: '账户币种' },
  account_amount: { label: '入账金额', help: '银行显示的金额，按资金账户的币种填写。' },
  ...approvalFields('过账前是否需要财务主管批准。'),
  approved_left_over: { label: '批准时的剩余金额', help: '批准时，明细之外没有对应账单或订单的金额。' },
  left_over_now: { label: '剩余金额', help: '明细之外没有对应账单或订单的金额。' },
  note: { label: '备注' },
  accounting_export: ACCOUNTING_EXPORT,
  reverses,
  ...forBodies,
}) satisfies Fields;
export const paymentSections = (side: Side) => ({ payment: { label: PAID[side] }, lines: { label: '明细' }, more: { label: '其他' } });

export const paymentLists = (side: Side) => {
  const payment = side === 'sales' ? 'erp_customer_payment' : 'erp_supplier_payment';
  return { [`${payment}_line`]: LINES, [payment]: REVERSED_BY };
};

export const paymentLineFields = (side: Side) => ({
  name: { label: '名称' },
  [side === 'sales' ? 'customer_payment' : 'supplier_payment']: { label: `${PAID[side]}单` },
  line_number: { label: '行号' },
  [side === 'sales' ? 'receivable' : 'payable']: {
    label: ITEM[side], help: '要结清的账单，或要使用的贷项单、以前的收付款。预先支付的款项留空。',
  },
  order: { label: ORDER[side], help: side === 'sales' ? '客户在开账单之前付款的订单。' : '公司在收到账单之前付款的订单。' },
  amount: { label: '金额' },
  written_off: { label: '冲减金额', help: '剩余金额中不再收付的部分。' },
  write_off_reason: { label: '冲减原因', options: WRITE_OFF_REASONS },
  [side === 'sales' ? 'customer' : 'supplier']: { label: PARTY[side] },
  ...(side === 'sales' ? {} : { approved_above_order: { label: '批准时超出订单的金额', help: '批准时，该行金额比订单还可以预付的金额多出的部分。' }, left_in_advance: { label: '还可以预付' }, above_order_now: { label: '超出' } }),
}) satisfies Fields;

const source = {
  source_object: { label: '来源对象' },
  source_record: { label: '来源记录' },
  source_document_number: { label: '单据' },
};
export const openItemFields = (side: Side) => ({
  [side === 'sales' ? 'customer' : 'supplier']: { label: PARTY[side] },
  ...source,
  reference: { label: '参考号', help: `${PARTY[side]}那边的编号，或银行对账单上的内容。` },
  source_line_number: { label: '行号' },
  kind: { label: '类型', options: { bill: '账单', credit: '贷项单', opening: '期初', payment: PAID[side], deposit: '定金', reversal: '冲销单' } },
  item_date: { label: '日期' },
  due_date: { label: '到期日' },
  currency: { label: '币种' },
  amount: { label: '金额' },
  open_amount: { label: '未结金额', help: '还没有结清的部分。' },
  paid_amount: { label: side === 'sales' ? '已收金额' : '已付金额', help: `${PAID[side]}和定金结清的部分。` },
  credited_amount: { label: '贷项单抵销金额', help: '账单和贷项单互相抵销的部分。' },
  written_off_amount: { label: '冲减金额' },
  payment_state: {
    label: `${PAID[side]}状态`,
    options: side === 'sales'
      ? { open: '未收', partly_paid: '部分收款', paid: '已收清', credited: '已用贷项单抵销', written_off: '已冲减' }
      : { open: '未付', partly_paid: '部分付款', paid: '已付清', credited: '已用贷项单抵销', written_off: '已冲减' },
  },
  order: { label: ORDER[side], help: '预先付款的订单。' },
  deposit_paid: { label: side === 'sales' ? '已收' : '已付' },
  deposit_used: { label: '已使用' },
  deposit_left: { label: '剩余' },
}) satisfies Fields;

type Lists = NonNullable<ObjectTranslationData['_relatedLists']>;
export const openItemLists = (side: Side): Lists =>
  (side === 'sales'
    ? { erp_receivable_entry: { label: '明细账' }, erp_customer_payment_line: { label: '收付款' } }
    : { erp_payable_entry: { label: '明细账' }, erp_supplier_payment_line: { label: '收付款' } });
/** On an order: the money that was paid before its bill. */
export const documentsOfOrder = (side: Side): Lists =>
  (side === 'sales'
    ? { erp_delivery_line: { label: '发货和退货' }, erp_sales_bill_line: { label: '账单和贷项单' } }
    : { erp_purchase_receipt_line: { label: '收货和退货' }, erp_purchase_bill_line: { label: '账单和贷项单' } });
export const paidInAdvance = (side: Side): Lists =>
  (side === 'sales'
    ? { erp_receivable: { label: '定金' } }
    : { erp_payable: { label: '定金' } });

export const entryFields = (side: Side) => ({
  entry_date: { label: '日期' },
  [side === 'sales' ? 'receivable' : 'payable']: { label: ITEM[side] },
  amount: { label: '金额' },
  currency: { label: '币种' },
  kind: { label: '类型', options: { posted: '过账', matched: '核销', written_off: '冲减' } },
  match_number: { label: '核销号' },
  settled_with: { label: '核销对象', help: '与它核销的付款、定金或贷项单，或者账单。' },
  reason: { label: '原因', options: WRITE_OFF_REASONS },
  ...source,
  reverses: { label: '撤销的记录' },
  posted_by: { label: '过账人' },
  posted_at: { label: '过账时间' },
}) satisfies Fields;

/** On customers and suppliers. */
export const partyMoney = {
  payment_terms: { label: '付款条件', help: '账单何时到期。没有付款条件时，账单当天到期。' },
  tax_rate: { label: '税率', help: '用于每一行。留空时使用物料的税率。' },
} satisfies Fields;
export const PARTY_MONEY_SECTION = { money: { label: '账单与收付款' } };

/** On both orders. */
export const orderMoney = {
  billed: { label: '开账单进度', help: '留下的和还要收发的数量全部在已过账的账单上时，就是“全部”。退账的数量已扣除。', options: { nothing: '未开', partly: '部分已开', all: '全部已开' } },
  tax: { label: '税额' },
  total_with_tax: { label: '含税合计' },
  taxed_by_rate: { label: '各税率的计税金额' },
} satisfies Fields;
/** On the lines of both. */
export const orderLineMoney = {
  tax_rate: { label: '税率', help: '不计税时留空。' },
  rate_found: { label: '重新选取税率' },
  confirmed_quantity: { label: '已确认数量' },
  confirmed_unit: { label: '已确认单位' },
  confirmed_price: { label: '已确认价格' },
  confirmed_discount: { label: '已确认折扣' },
  confirmed_tax_rate: { label: '已确认税率' },
  to_bill_quantity: { label: '待开账单数量', help: '已经收发、扣除退回，而还没有开账单的数量。' },
  to_credit_quantity: { label: '待退账数量', help: '已开账单，但已经退回或不再收发的数量。' },
} satisfies Fields;
/** Only of what was bought. */
export const notHere = (help: string) => ({ not_here_quantity: { label: '已开账单未收货', help } }) satisfies Fields;
/** Bill: what the dialog of its buttons shows, and what a list says about a ticked row that it left out. */
export const MAKE_BILLS = {
  resultDialog: {
    title: '账单草稿',
    description: '请核对草稿，补上运费等费用，然后过账。',
    acknowledge: '关闭',
    fields: {
      on_drafts: '未包含：已在草稿上',
      not_confirmed: '未包含：既未确认也未关闭',
      before_tax: '未包含：在订单支持税额之前确认，请重新打开并再确认一次',
      not_traded: '未包含：不是已过账的销售',
      no_party: '未包含：没有填写客户，视为已结清',
    },
    columns: { drafts: { number: '账单', party: '客户', lines: '行数', total: '合计', currency: '币种' } },
  },
  texts: {
    not_confirmed: { message: '既未确认也未关闭。' },
    not_traded: { message: '不是已过账的销售。' },
    no_party: { message: '没有填写客户，视为已结清。' },
    nothing_open: { message: '没有待开账单的内容。' },
    drafts: { message: '已在这些草稿上：{{ drafts }}。' },
    before_tax: { message: '在订单支持税额之前确认。请重新打开并再确认一次，然后重新开账单。' },
  },
};
/** The same for bills from suppliers. */
export const ENTER_BILLS = {
  description: '为已收到而还没有开账单的内容生成草稿，用来与纸质单据核对。',
  resultDialog: {
    ...MAKE_BILLS.resultDialog,
    description: '请把草稿与纸质单据核对，填写对方账单号和单据上的合计，然后过账。',
    fields: { ...MAKE_BILLS.resultDialog.fields, not_settled: '已包含在草稿中，但仍待检或被扣留', not_traded: '未包含：不是已过账的收货或采购', no_party: '未包含：没有填写供应商，视为已结清' },
    columns: { drafts: { ...MAKE_BILLS.resultDialog.columns.drafts, party: '供应商' }, not_settled: { document: '采购订单或出入库单', line: '行号', item: '物料', open: '检验单或扣留单' } },
  },
  texts: { ...MAKE_BILLS.texts, not_traded: { message: '不是已过账的收货或采购。' }, no_party: { message: '没有填写供应商，视为已结清。' } },
};
export const MAKE_CREDITS = {
  label: '退账',
  resultDialog: {
    title: '贷项单草稿',
    description: '请核对草稿，然后过账。',
    acknowledge: '关闭',
    fields: {
      on_drafts: '未包含：已在草稿上',
      not_confirmed: '未包含：既未确认也未关闭',
      deductions: '这些账单上有扣减。如果扣减不再适用，请在新账单上收回',
    },
    columns: { drafts: { number: '贷项单', party: '客户', lines: '行数', total: '合计', currency: '币种' } },
  },
  texts: {
    not_confirmed: { message: '既未确认也未关闭。' },
    nothing_open: { message: '没有待退账的内容。' },
    drafts: { message: '已在这些草稿上：{{ drafts }}。' },
  },
};
/** The same for credits from suppliers. */
export const ENTER_CREDITS = {
  ...MAKE_CREDITS,
  description: '为已开账单而已退回或不再收到的内容生成贷项单草稿，用来与纸质单据核对。',
  resultDialog: {
    ...MAKE_CREDITS.resultDialog,
    fields: { ...MAKE_CREDITS.resultDialog.fields, deductions: '这些账单上有扣减，请查看纸质单据如何处理' },
    columns: { drafts: { ...MAKE_CREDITS.resultDialog.columns.drafts, party: '供应商' } },
  },
};
export const SETTLE = {
  ...MAKE_BILLS,
  label: '外部已结',
  description: '用于在旧系统中已经开过账单或赠送的货物。生成的草稿过账后，这些货物不再出现在这个列表中，也不会产生欠款。',
  submitText: '生成草稿',
  params: { note: { label: '备注', helpText: '在哪里开过账单，或者为什么赠送。' } },
};
export const SETTLE_BOUGHT = {
  ...SETTLE,
  resultDialog: ENTER_BILLS.resultDialog,
  texts: ENTER_BILLS.texts,
  description: '用于在旧系统中已经开过账单或供应商赠送的货物。生成的草稿过账后，这些货物不再出现在这个列表中，也不会产生欠款。',
};
const TO_BILL = '待开账单';
const TO_CREDIT = '待退账';
export const NOT_HERE = { label: '已开账单未收货' };
export const orderLineLists = (bill: string, credit: string, settle: string) => ({
  to_bill: { label: TO_BILL, bulkActions: { [bill]: { label: '开账单' }, [settle]: { label: SETTLE.label } } },
  to_credit: { label: TO_CREDIT, bulkActions: { [credit]: { label: '退账' } } },
});

/** The buttons that both sides have. Of a posted document, `date` is the field that the reversal asks for. */
export const post = (number: string, document: string) => ({
  label: '过账',
  confirmText: `确定过账 {{ record.${number} }}？过账后不能再修改，只能${document === '账单' ? '退账或' : ''}冲销。`,
});
/** What the list says about a ticked bill that was not posted. */
export const NOT_POSTED = {
  refused: { message: '没有过账。请打开它并在那里过账，系统会说明要改正什么。' },
  not_a_draft: { message: '不需要过账：它不是草稿，或者已经不再是草稿。' },
  for_manager: { message: '“期初”和“外部已结”的单据，只有财务主管可以过账。' },
  unexpected: { message: '发生意外错误，没有过账。请打开它并在那里过账。' },
  not_reached: { message: '一次勾选太多，这张还没有过账。请重新勾选。' },
};
/** The same for all ticked rows of the list. */
export const POST_TICKED = { label: '过账', confirmText: '确定过账这 {{ count }} 张单据？过账后不能再修改。' };
export const reverse = (date: string, description: string, document: string) => ({
  label: '冲销', description, submitText: '冲销', params: { [date]: { label: '日期', helpText: `留空表示今天。不能早于${document}日期，也不能晚于今天。` } },
});
export const REVERSE_BILL = '过账一张金额相反的新单据，用于本来就不该有的账单。{{ record.bill_number }} 保持原样，并标记为已冲销。';
export const REVERSE_PAYMENT = '过账一张金额相反的新单据，例如用于退票的支票。{{ record.payment_number }} 结清的内容会重新变为未结。';
export const CHANGE_DUE_DATE = {
  label: '修改到期日', description: '只修改到期日，账单仍为已过账状态。', submitText: '修改到期日', params: { due_date: { label: '到期日', helpText: '不能早于账单日期。' } },
};
export const PROPOSE = {
  label: '自动填入', description: '用未结项填入明细行，先到期的在前，直到金额用完。其他草稿已经包含的不再填入。', successMessage: '明细行已填入。请核对后再过账。',
  outcomeMessages: { used_up: '没有填入新的明细行，因为现有的明细行已经用完全部金额。', full: '这张单据已有 500 行，一次最多过账 500 行。还有其他未结的款项，请另外录入一张。' },
};
export const STATEMENT = {
  label: '对账单', description: '一段时间内的账单、退账和收付款，以及未结金额。',
  params: {
    from_date: { label: '开始日期', helpText: '留空表示从上个月的第一天开始。' }, to_date: { label: '截止日期', helpText: '留空表示今天。' },
    currency: { label: '币种', helpText: '留空时使用平时的币种。每种货币单独一张对账单。' },
  },
};
const AGEING_COLUMNS = { currency: '币种', total: '合计', not_due: '未到期', to_30: '1 到 30 天', to_60: '31 到 60 天', to_90: '61 到 90 天', more: '超过 90 天', not_used: '尚未使用' };
export const ageing = (party: string) => ({
  label: '账龄', description: '某一天的未结金额，按当天已逾期的天数列出。',
  params: { day: { label: '截止日期', helpText: '留空表示今天。填写以后的日期，可以看到届时将逾期的金额。' } },
  resultDialog: {
    title: '账龄', description: '这一天的未结金额，按逾期天数列出。已收付或已退账而尚未使用的金额单独一列。不同币种不会相加。', acknowledge: '关闭',
    fields: { day: '截止日期' }, columns: { rows: { party, ...AGEING_COLUMNS } },
  },
  texts: { total: { message: '合计' }, later: { message: '{{day}}（假设此前没有收付款）' } },
});
export const match = (party: string) => ({ label: '核销', description: `用同一${party}、同一币种中勾选的贷项单和收付款，抵销勾选的账单，先到期的在前。` });
export const WRITE_OFF = {
  label: '冲减',
  description: '把勾选项的未结金额在今天冲减。只勾选一项时，可以只冲减一部分。',
  submitText: '冲减',
  params: { reason: { label: '冲减原因', helpText: '“小额差异”和“不再收付”只有财务主管可以使用。大额付款要先批准时，付出去的款项也只有财务主管可以冲减。', options: WRITE_OFF_REASONS }, amount: { label: '金额', helpText: '留空就冲减全部未结金额。只勾选一项时才能填写金额，我们欠对方的款项也填大于零的数。' } },
};
export const UNDO = { label: '撤销', confirmText: '确定撤销？核销或冲减的金额从今天起重新变为未结。' };
export const UNDO_TICKED = { label: UNDO.label, confirmText: '确定撤销勾选的 {{ count }} 条记录？核销或冲减的金额从今天起重新变为未结。' };

/** On the page of a customer and of a supplier. */
export const whatIsOpen = (whose: string) => ({
  label: '未结款项',
  description: `这个${whose}的未结和逾期金额、定金，以及最近的收付款。`,
  resultDialog: {
    title: '未结款项',
    description: '截至今天，各币种分开列出。定金和还没有用于账单的款项小于零。',
    acknowledge: '关闭',
    fields: { currencies: '未结', payments: '最近的收付款' },
    columns: {
      currencies: { currency: '币种', open: '未结', overdue: '其中逾期', deposits: '定金', not_used: '尚未使用', together: '合计' },
      payments: { date: '日期', amount: '金额', currency: '币种', payment: '单号', reference: '参考号' },
    },
  },
});
export const toMatch = (whose: string) => ({ label: '核销', description: `打开这个${whose}的未结款项。勾选要互相抵销的内容，然后按“核销”。` });
