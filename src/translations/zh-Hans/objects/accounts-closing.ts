import type { ObjectTranslationData } from '@objectstack/spec/system';
import { CloseAccounts, DeliveredNotBilledAtClosing, ShowClosedMonth, ShowRunningMonth } from '../../../actions/index.js';
import type { MONTH_TEXTS } from '../../../money/closing.js';
import { CLOSED_ANYWAY, PASSED_OVER } from '../check-words.js';
import { WRITE_OFF_REASONS } from '../money-words.js';
import { refusalsOf } from '../refusals.js';
import { DELIVERED } from './value-ledger.js';

const say = (messages: Record<string, string>) => Object.fromEntries(Object.entries(messages).map(([key, message]) => [key, { message }]));
const texts = say({
  period: '从 {{ from }} 到 {{ through }}，金额单位为 {{ currency }}',
  from_the_beginning: '从第一张单据到 {{ through }}，金额单位为 {{ currency }}',
  start_differs: '上一次关账时的期末为 {{ ended_before }}，现在为 {{ start }}。',
  counts_no_more: '这次关账之后，财务又重新打开到 {{ opened }}。这些日期的数字已计入之后的关账，或将计入下一次关账。',
  start: '期初库存价值',
  bought: '采购',
  sent_back: '退回供应商',
  sold: '销售，已扣除退货',
  own_use: '领用',
  samples: '样品',
  scrap: '报废',
  opening_stock: '期初库存录入',
  brought_back: '领用退回',
  counts: '盘点差异',
  production: '完工入库，已扣除生产用料',
  added_cost: '追加的运费、关税等成本',
  other: '其他',
  end: '期末库存价值',
  received_not_billed: '已收货未开账单',
  billed_not_here: '已开账单未到货',
  outside_work_not_billed: '外协已收回未开账单',
  outside_work_not_received: '外协已开账单未收回',
  delivered_not_billed_at_cost: '已发货未开账单，按成本',
  came_back_still_billed: '已退回未冲减，按成本',
  delivered_not_billed_at_price: '已发货未开账单，按价格',
  billed: '已开账单，已扣除贷项单',
  credited: '贷项单',
  credited_for_goods: '其中货物的退账',
  opening: '期初账单',
  settled_outside: '外部已结的货物和外协成本',
  ...WRITE_OFF_REASONS,
} satisfies Record<keyof typeof MONTH_TEXTS, string>);
const amounts = { what: '项目', amount: '金额' };
const sides = { customers: '客户', suppliers: '供应商' };
const fields = {
  period: '期间', counts_no_more: '这次关账已不再有效', start_differs: '期初有变化', stock: '库存价值', goods: '未开账单的货物，未到货的账单', billed: '已开账单，不含税', taxes: '税额', money: '收付款', written_off: '冲减', open: '期末未结',
};
const columns = {
  stock: amounts, goods: amounts, billed: { what: '项目', ...sides }, taxes: { tax: '税率', ...sides }, money: { account: '资金账户', currency: '币种', received: '收款', paid: '付款' },
  written_off: { reason: '原因', currency: '币种', ...sides }, open: { currency: '币种', customers: '客户欠款', customers_deposits: '客户定金', suppliers: '欠供应商', suppliers_deposits: '付给供应商的定金' },
};
const drafts = (party: string) => ({ number: '编号', party, date: '日期', amount: '金额', currency: '币种' });

export const erp_accounts_closing: ObjectTranslationData = {
  label: '财务关账',
  pluralLabel: '财务关账',
  description: '截至哪一天，账单、收付款和成本都不再变化。以最新一条记录为准。',
  fields: {
    closed_through: { label: '关账截止日', help: '日期在这一天及以前的单据不能过账。' },
    from_day: { label: '数字起始日', help: '月度数字的第一天。从第一张单据算起时为空；重新打开时没有月度数字，也为空。' },
    reopens: { label: '重新打开', help: '这条记录重新打开了之后的日期，没有月度数字。' },
    ...PASSED_OVER,
    turn: { label: '顺序' },
    note: { label: '备注' },
    figures: { label: '月度数字' },
  },
  _actions: {
    erp_close_accounts: {
      label: '财务关账',
      description: '日期在这一天及以前的账单、收付款和成本不能再过账，当月的数字保持不变。要重新打开，就填写更早的日期。',
      submitText: '关账',
      params: { closed_through: { label: '关账截止日', helpText: '早于今天，并且库存也已关账到这一天。' }, close_anyway: { label: '仍然关账', helpText: CLOSED_ANYWAY }, note: { label: '备注' } },
      resultDialog: {
        title: '财务关账',
        description: '日期在已关账期间的草稿，要改成更晚的日期才能过账。',
        acknowledge: '关闭',
        fields: {
          closed: '财务已关账至', already: '没有变化，财务之前已关账至', reopened: '已重新打开，现在只关账至',
          sales_bills: '仍是草稿：客户账单', purchase_bills: '仍是草稿：供应商账单', customer_payments: '仍是草稿：收款单', supplier_payments: '仍是草稿：付款单',
        },
        columns: { sales_bills: drafts('客户'), purchase_bills: drafts('供应商'), customer_payments: drafts('客户'), supplier_payments: drafts('供应商') },
      },
      refusals: refusalsOf(CloseAccounts),
    },
    erp_running_month: {
      label: '本期数字',
      description: '显示上次财务关账以后的数字。',
      resultDialog: { title: '本期数字', description: '上次财务关账以后到今天的全部单据。旁边没有写币种的金额，都是公司本币。“已发货未开账单”的明细在“成本 › 报表 › 某日已发未开票”中。', acknowledge: '关闭', fields, columns },
      texts,
      refusals: refusalsOf(ShowRunningMonth),
    },
    erp_month_of_closing: {
      label: '月度数字',
      description: '显示关账当时的数字。',
      resultDialog: {
        title: '月度数字',
        description: '关账当时的数字。“已发货未开账单”按订单最近一次确认的价格计算，所以现在重新计算这一天，结果可能不同；它的明细用关账记录上的“已发未开票”查看。旁边没有写币种的金额，都是公司本币。',
        acknowledge: '关闭', fields, columns,
      },
      texts,
      refusals: refusalsOf(ShowClosedMonth),
    },
    erp_delivered_not_billed_at_closing: {
      label: '已发未开票',
      description: '列出关账截止日结束时已经发给客户、还没有开票的货物及其成本，按现在重新计算的结果。',
      submitText: '查看',
      params: { customer: DELIVERED.customer },
      resultDialog: DELIVERED.resultDialog,
      refusals: refusalsOf(DeliveredNotBilledAtClosing),
    },
  },
  _views: { default: { label: '全部关账记录', emptyState: { title: '没有关账记录', message: '点击“财务关账”后，日期在那一天及以前的账单、收付款和成本就不能再过账。' } } },
};
