import type { TranslationData } from '@objectstack/spec/system';

const ORDER_STATUS = '草稿、已下达、已完工或已取消。';
const product = { label: '产品', description: '生产的产品。' };
const unit = (description: string) => ({ label: '单位', description });
const ofOrder = {
  order_number: { label: '生产工单', description: '生产工单的单号。' },
  order_status: { label: '状态', description: ORDER_STATUS },
  finished_on: { label: '完工日期', description: '工单完工的日期。' },
};

/** The Chinese of `src/datasets/making.dataset.ts`. */
export const makingDatasets: TranslationData['datasets'] = {
  erp_work_order: {
    label: '生产工单',
    dimensions: {
      product,
      status: { label: '状态', description: ORDER_STATUS },
      start_on: { label: '计划开工日期', description: '计划开始的日期。' },
      due_on: { label: '计划完工日期', description: '计划完成的日期。' },
      unit: unit('产品的基本单位。'),
    },
    measures: {
      orders: { label: '工单数', description: '生产工单的数量。' },
      made: { label: '已完成数量', description: '已入库的合格数量，按产品的基本单位。' },
      open: { label: '未完成数量', description: '还需要生产的数量，按产品的基本单位。' },
    },
  },
  erp_work_order_material: {
    label: '工单用料',
    dimensions: {
      ...ofOrder,
      item: { label: '物料', description: '使用的物料。' },
      item_code: { label: '物料编码', description: '使用的物料的编码。' },
      unit: unit('物料的基本单位。'),
    },
    measures: {
      orders: { label: '工单数', description: '生产工单的数量。' },
      required: { label: '计划用量', description: '工单最近一次下达时的计划用量。' },
      used: { label: '已用数量', description: '已领和报工扣减的数量，减去已退数量。' },
      more: { label: '差异', description: '已用数量减去计划用量。' },
    },
  },
  erp_work_order_operation: {
    label: '工单工序',
    dimensions: {
      ...ofOrder,
      operation_number: { label: '序号', description: '工序在工单中的序号。' },
      operation: { label: '工序', description: '做什么。' },
      work_center: { label: '工作中心', description: '在哪里做。' },
    },
    measures: {
      operations: { label: '工序数', description: '工单工序的数量。' },
      planned_minutes: { label: '计划分钟数', description: '按工单数量计算的准备和加工时间。' },
      reported_minutes: { label: '已报分钟数', description: '有效报工单上的分钟数。' },
      more: { label: '差异', description: '已报分钟数减去计划分钟数。' },
    },
  },
  erp_production_report: {
    label: '报工单',
    dimensions: {
      scrap_reason: { label: '原因', description: '报废的原因：用料、机器、操作或其他。' },
      product,
      status: { label: '状态', description: '草稿、已过账、已冲销或冲销单。只有已过账的才有效。' },
      report_date: { label: '日期', description: '实际完成的日期。' },
      unit: unit('产品的基本单位。'),
    },
    measures: {
      reports: { label: '报工单数', description: '报工单的数量。' },
      scrapped: { label: '报废数量', description: '损失的数量，按产品的基本单位。' },
      good: { label: '合格数量', description: '转出的数量，按产品的基本单位。' },
    },
  },
};
