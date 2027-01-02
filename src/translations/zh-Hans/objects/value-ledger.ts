import type { ObjectTranslationData } from '@objectstack/spec/system';
import { BilledNotHereOnADay, DeliveredNotBilledOnADay, ReceivedNotBilledOnADay } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

const ASKED = { submitText: '查看', params: { day: { label: '日期' }, supplier: { label: '供应商', helpText: '选择后列出这家供应商的全部明细。留空则包括全部供应商，并列出最早的 200 行。' } } };
const SHOWN = {
  acknowledge: '关闭',
  fields: { day: '日期', total: '合计', suppliers: '按供应商', goods: '货物', not_shown: '未列出的较新行数' },
  columns: {
    suppliers: { supplier: '供应商', amount: '金额', lines: '行数' },
    goods: { date: '日期', document: '单据', item: '物料', amount: '金额', quantity: '数量', supplier: '供应商', line: '行号' },
  },
};
const ofCustomer = { date: '日期', document: '单据', item: '物料', amount: '金额', quantity: '数量', customer: '客户', line: '行号' };
/** Here and on a closing. */
export const DELIVERED = {
  customer: { label: '客户', helpText: '选择后列出这家客户的全部明细。留空则包括全部客户，并列出最早的 200 行。' },
  resultDialog: {
    title: '已发未开票',
    description: '按成本计算，金额按公司本位币，按截至当天的单据算出。单据是销售订单；没有订单的货物则是出入库单。「已退回未冲减」是客户已经退回、既没有开贷项单也没有补发的货物。列出全部客户，以及每个列表最早的 200 行。选择一家客户，就能看到它的全部明细。',
    acknowledge: '关闭',
    fields: { day: '日期', total: '合计', came_back: '已退回未冲减', customers: '按客户', goods: '货物', goods_back: '已退回未冲减的货物', not_shown: '未列出的较新行数' },
    columns: { customers: { customer: '客户', amount: '金额', came_back: '已退回未冲减', lines: '行数' }, goods: ofCustomer, goods_back: ofCustomer },
  },
};

export const erp_value_ledger: ObjectTranslationData = {
  label: '成本记录',
  pluralLabel: '成本台账',
  description: '货物的成本：库存每次变动、成本每次变化，各有一条记录。',
  fields: {
    value_date: { label: '日期', help: '金额从这一天起计入。' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    stock_ledger: { label: '库存台账记录', help: '这笔金额属于哪一次库存变动。' },
    ledger_date: { label: '出入库日期' },
    quantity: { label: '数量', help: '这笔金额对应多少货物。只是成本变化时为零。' },
    unit: { label: '单位' },
    amount: { label: '金额', help: '按公司本币。入库的货物大于零。' },
    kind: { label: '类型', options: { price: '价格', added: '附加成本', average: '平均成本', converted: '转换', material: '用料', work: '工时', outside: '外协', taken_off: '冲去余值' } },
    expected: { label: '暂估', help: '在知道实际成本以前算出：直到供应商开来账单，或工单完工。' },
    source_object: { label: '来源类型' },
    source_record: { label: '来源记录' },
    source_line: { label: '来源明细' },
    source_line_number: { label: '行号' },
    source_document_number: { label: '单据' },
    posted_by: { label: '过账人', help: '由定时任务算出时为空。' },
    posted_at: { label: '过账时间' },
  },
  _actions: {
    erp_received_not_billed_on: {
      label: '某日已收未开票',
      description: '列出某一天结束时已经收到、供应商还没有开票的货物及其成本。',
      ...ASKED,
      resultDialog: {
        title: '已收未开票',
        description: '金额按公司本位币，按截至当天的单据算出。「按平均成本」表示还不知道这些货物的成本，金额是它们入库时的成本。列出全部供应商，以及最早的 200 行。选择一家供应商，就能看到它的全部明细。',
        ...SHOWN,
        columns: { ...SHOWN.columns, goods: { ...SHOWN.columns.goods, no_cost: '按平均成本' } },
      },
      refusals: refusalsOf(ReceivedNotBilledOnADay),
    },
    erp_billed_not_here_on: {
      label: '某日已开票未到货',
      description: '列出某一天结束时供应商已经开票、而货物不在的金额：货物还没有到，或者已经退回。',
      ...ASKED,
      resultDialog: { title: '已开票未到货', description: '金额按公司本位币，按截至当天的单据算出。单据是采购订单；没有订单的货物则是出入库单。列出全部供应商，以及最早的 200 行。选择一家供应商，就能看到它的全部明细。', ...SHOWN },
      refusals: refusalsOf(BilledNotHereOnADay),
    },
    erp_delivered_not_billed_on: {
      label: '某日已发未开票',
      description: '列出某一天结束时已经发给客户、还没有开票的货物及其成本。',
      submitText: '查看',
      params: { day: { label: '日期' }, customer: DELIVERED.customer },
      resultDialog: DELIVERED.resultDialog,
      refusals: refusalsOf(DeliveredNotBilledOnADay),
    },
  },
  _views: { default: { label: '全部成本记录', emptyState: { title: '没有成本记录', message: '货物入库时、成本变化时会自动写入。' } } },
};
