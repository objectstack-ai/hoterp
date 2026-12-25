import type { ObjectTranslationData } from '@objectstack/spec/system';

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
    kind: { label: '类型', options: { price: '价格', added: '附加成本', average: '平均成本' } },
    expected: { label: '暂估', help: '按订单或入库单算出，直到供应商开来账单。' },
    source_object: { label: '来源类型' },
    source_record: { label: '来源记录' },
    source_line: { label: '来源明细' },
    source_line_number: { label: '行号' },
    source_document_number: { label: '单据' },
    posted_by: { label: '过账人', help: '由定时任务算出时为空。' },
    posted_at: { label: '过账时间' },
  },
  _views: { default: { label: '全部成本记录', emptyState: { title: '没有成本记录', message: '货物入库时、成本变化时会自动写入。' } } },
};
