import type { TranslationData } from '@objectstack/spec/system';

const item = { label: '物料', description: '检验或扣留的货物。' };
const item_code = { label: '物料编码', description: '物料的编码。' };
const supplier = { label: '供应商', description: '送来货物的供应商。' };
const unit = { label: '单位', description: '物料的基本单位。' };

/** The Chinese of `src/datasets/quality.dataset.ts`. */
export const qualityDatasets: TranslationData['datasets'] = {
  erp_inspection: {
    label: '检验单',
    dimensions: {
      supplier,
      item,
      item_code,
      unit,
      operation_number: { label: '序号', description: '生产这些产品的工序的序号。' },
      operation: { label: '工序', description: '生产这些产品的工序。' },
      month: { label: '月份', description: '完成检验的月份。' },
      finished_at: { label: '完成日期', description: '完成检验的日期。' },
      status: { label: '状态', description: '待检验、检验中、已完成或已取消。' },
      kind: { label: '类型', description: '收货、客户退货、生产或库存。' },
    },
    measures: {
      inspections: { label: '检验单数', description: '检验单的数量。' },
      inspected: { label: '已检验数量', description: '检验了多少货物。' },
      not_ok: { label: '不合格数量', description: '不合格数量减去复判合格的数量。' },
      not_ok_share: { label: '不合格率', description: '不合格数量占已检验数量的百分比。' },
    },
  },
  erp_hold: {
    label: '扣留货物',
    dimensions: {
      reason: { label: '原因', description: '为什么扣留。' },
      kind: { label: '类型', description: '库存货物，或工序中的产品。' },
      item,
      item_code,
      supplier,
      unit,
      month: { label: '月份', description: '扣留的月份。' },
      status: { label: '状态', description: '待处理、已处理或已取消。' },
    },
    measures: {
      holds: { label: '扣留次数', description: '扣留过多少次。' },
      held: { label: '数量', description: '扣留的数量减去复判合格的数量。' },
    },
  },
  erp_hold_decision: {
    label: '扣留货物的处理决定',
    dimensions: {
      reason: { label: '原因', description: '为什么扣留。' },
      product: { label: '产品', description: '被扣留的货物。' },
      unit,
      decision: { label: '处理决定', description: '怎样处理：让步接收、重新检验、报废、退回或返工。' },
      decided_on: { label: '日期', description: '作出决定的日期。' },
    },
    measures: {
      decisions: { label: '决定次数', description: '作出过多少次决定。' },
      quantity: { label: '数量', description: '决定涉及的数量，按物料的基本单位。' },
    },
  },
};
