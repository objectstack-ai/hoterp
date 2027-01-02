import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_production_loss: ObjectTranslationData = {
  label: '生产损失',
  pluralLabel: '生产损失',
  description: '生产工单花掉、但没有计入任何货物的成本。',
  fields: {
    loss_date: { label: '日期' },
    kind: { label: '类型', options: { nothing_made: '没有产出', used_again: '用掉了自己做的产品', reversed: '冲销后的差额', taken_off: '冲去余值', at_no_cost: '按零成本出库' } },
    work_order: { label: '生产工单' },
    order_number: { label: '生产工单号' },
    amount: { label: '金额', help: '按公司本位币。小于零表示盈余。' },
    item: { label: '物料' },
    quantity: { label: '数量', help: '有多少物料是按零成本用掉的。' },
    unit: { label: '单位' },
    stock_ledger: { label: '台账记录' },
    source_object: { label: '来源类型' },
    source_record: { label: '来源记录' },
    source_document_number: { label: '单据' },
  },
  _views: { default: { label: '全部生产损失', emptyState: { title: '没有损失', message: '工单完工后，没有计入任何货物的成本会列在这里。' } } },
};
