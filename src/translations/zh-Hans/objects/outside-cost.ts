import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_outside_cost: ObjectTranslationData = {
  label: '外协成本',
  pluralLabel: '外协成本',
  description: '供应商为生产工单加工的成本，账单到来以前按预计金额。',
  fields: {
    value_date: { label: '日期', help: '从这一天起计入。' },
    item: { label: '服务' },
    item_code: { label: '物料编码' },
    order_number: { label: '生产工单号' },
    work_order: { label: '生产工单' },
    work_order_operation: { label: '工序' },
    receipt_line: { label: '收货行' },
    quantity: { label: '数量', help: '金额对应多少件。只是成本变动时为零。' },
    unit: { label: '单位' },
    amount: { label: '金额', help: '按公司本位币。' },
    expected: { label: '预计', help: '供应商还没有开账单，所以按采购订单的价格计算。' },
    source_object: { label: '来源类型' },
    source_record: { label: '来源记录' },
    source_line: { label: '来源行' },
    source_line_number: { label: '行号' },
    source_document_number: { label: '单据' },
    posted_by: { label: '过账人', help: '由定时任务算出时为空。' },
    posted_at: { label: '过账时间' },
  },
  _views: { default: { label: '全部外协成本', emptyState: { title: '还没有外协成本', message: '供应商加工的产品收货后，加工的成本会列在这里。' } } },
};
