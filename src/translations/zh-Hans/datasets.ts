import type { TranslationData } from '@objectstack/spec/system';
import { makingDatasets } from './making-datasets.js';
import { planningDatasets } from './planning-datasets.js';
import { moneyDatasets } from './money-datasets.js';
import { qualityDatasets } from './quality-datasets.js';

const item = (description: string) => ({ label: '物料', description });
const warehouse = (description: string) => ({ label: '仓库', description });
const batch = { label: '批次', description: '按批次管理的物料才有批次。' };
const expiresOn = { label: '到期日', description: '该批次可以使用的最后一天。' };
const customer = (description: string) => ({ label: '客户', description });
const supplier = (description: string) => ({ label: '供应商', description });
const orderStatus = { label: '状态', description: '草稿、已确认、已关闭或已取消。' };
const orderDate = { label: '订单日期', description: '下单的日期。' };
const unit = { label: '单位', description: '物料的基本单位。' };

const machine = (description: string) => ({ label: '设备', description });
const machineCode = { label: '设备编码', description: '设备的编码。' };
const jobs = {
  equipment: machine('工单对应的设备。'),
  equipment_code: machineCode,
  kind: { label: '类型', description: '维护或维修。' },
  status: { label: '状态', description: '待处理、进行中、已完成或已取消。' },
  done_on: { label: '完成日期', description: '工作完成的日期。' },
};
const numberOfJobs = { label: '工单数', description: '工单的数量。' };
const parts = {
  equipment: machine('备件用在哪台设备上。'),
  maintenance_job: { label: '工单', description: '备件用在哪张维护工单上。' },
  item: item('备件。'),
  item_code: { label: '物料编码', description: '备件的编码。' },
  unit,
  movement_date: { label: '日期', description: '出入库的日期。' },
};

export const datasets: TranslationData['datasets'] = {
  erp_batch: {
    label: '批次',
    dimensions: { item: item('批次所属的物料。'), expires_on: expiresOn },
    measures: { batches: { label: '批次数', description: '所有物料的批次数。' } },
  },
  erp_equipment: {
    label: '设备',
    dimensions: {
      equipment_group: { label: '设备组', description: '设备所属的组。' },
      responsible: { label: '维护负责人', description: '接收这台设备报障的人。' },
      active: { label: '启用', description: '设备是否仍在使用。' },
    },
    measures: {
      standing_still: { label: '停机中的设备', description: '目前不能使用的设备数。' },
      meters: { label: '表计数', description: '有表计的设备数。' },
    },
  },
  erp_equipment_standstill: {
    label: '停机记录',
    dimensions: {
      equipment: machine('停机的设备。'),
      equipment_code: machineCode,
      month: { label: '月份', description: '停机开始的月份。' },
      started_at: { label: '开始日期', description: '停机开始的日期。' },
      cause: { label: '原因', description: '故障、维护或其他。' },
    },
    measures: {
      hours: { label: '小时数', description: '实际经过的时间，包括夜间和周末。' },
      standstills: { label: '停机次数', description: '停机的次数。' },
      breakdowns: { label: '故障次数', description: '因故障停机的次数。' },
    },
  },
  erp_maintenance_job: {
    label: '维护工单',
    dimensions: jobs,
    measures: { jobs: numberOfJobs, hours_worked: { label: '工时', description: '工单上填写的工时。' } },
  },
  erp_maintenance_cost: {
    label: '外协费用',
    dimensions: jobs,
    measures: { jobs_with_cost: { label: '工单数', description: '填写了外协费用的工单数。' }, outside_cost: { label: '外协费用', description: '外协单位收取的费用，不含税。' } },
  },
  erp_parts_taken: {
    label: '领用的备件',
    dimensions: parts,
    measures: { taken: { label: '领用数量', description: '为设备或工单从库存领用的数量。减去退回数量就是实际用量。' } },
  },
  erp_parts_brought_back: {
    label: '退回的备件',
    dimensions: parts,
    measures: { brought_back: { label: '退回数量', description: '为设备或工单领用后未使用而退回的数量。领用数量减去它就是实际用量。' } },
  },
  erp_last_counting: {
    label: '最近盘点',
    dimensions: {
      item: item('盘点过的物料。'),
      batch,
      warehouse: warehouse('盘点所在的仓库。'),
      last_count: { label: '最近盘点单', description: '最近一张已过账盘点单的单号。' },
    },
    measures: { last_counted: { label: '最近盘点时间', description: '最近一次盘点的时间，只算已过账的盘点单。' } },
  },
  erp_purchase_order: {
    label: '采购订单',
    dimensions: { supplier: supplier('向谁订购。'), status: orderStatus, order_date: orderDate },
    measures: { purchase_orders: { label: '采购订单数', description: '向供应商下的订单数，包括各种状态。' } },
  },
  erp_purchase_order_line: {
    label: '采购订单行',
    dimensions: {
      item: item('订购的物料。'),
      supplier: supplier('由谁供货。订单确认前为空。'),
      warehouse: warehouse('收货的仓库。'),
      expected_on: { label: '预计到货日期', description: '供应商预计到货的日期。' },
    },
    measures: { purchase_lines: { label: '订单行数', description: '采购订单的明细行数。' } },
  },
  erp_purchase_request_line: {
    label: '采购申请行',
    dimensions: {
      item: item('需要的物料。只写了说明的行为空。'),
      warehouse: warehouse('需要送到的仓库。'),
      needed_by: { label: '需要日期', description: '最晚什么时候需要。' },
    },
    measures: { request_lines: { label: '申请行数', description: '采购申请的明细行数。' } },
  },
  erp_reorder_level: {
    label: '补货设置',
    dimensions: { item: item('设置了最低库存的物料。'), warehouse: warehouse('物料所在的仓库。') },
    measures: { levels: { label: '补货设置数', description: '各仓库中设置了最低库存的物料数。' } },
  },
  erp_sales_order: {
    label: '销售订单',
    dimensions: { customer: customer('下单的客户。'), status: orderStatus, order_date: orderDate },
    measures: { sales_orders: { label: '销售订单数', description: '客户的订单数，包括各种状态。' } },
  },
  erp_sales_order_line: {
    label: '销售订单行',
    dimensions: {
      item: item('订购的物料。'),
      customer: customer('下单的客户。订单确认前为空。'),
      warehouse: warehouse('发货的仓库。'),
      promised_on: { label: '承诺日期', description: '答应客户到货的日期。' },
      reserve_stock: { label: '预留库存', description: '订单在确认时预留库存，还是手动预留。' },
    },
    measures: { sales_lines: { label: '订单行数', description: '销售订单的明细行数。' } },
  },
  erp_reserved_beyond_notice: {
    label: '超额预留',
    dimensions: { item: item('预留数量超过可用数量的物料。'), warehouse: warehouse('超额预留所在的仓库。') },
    measures: { found_at: { label: '发现时间', description: '每小时检查首次发现超额预留的时间。' } },
  },
  erp_stock_balance: {
    label: '现有库存',
    dimensions: { item: item('有库存的物料。'), warehouse: warehouse('库存所在的仓库。'), batch, batch_expires_on: expiresOn, unit },
    measures: {
      batches: { label: '批次数', description: '有库存的批次数。同一批次在两个仓库只算一次。' },
      on_hand: { label: '现有库存', description: '当前库存数量，按各物料的基本单位。' },
    },
  },
  erp_stock_count: {
    label: '盘点单',
    dimensions: { warehouse: warehouse('盘点的仓库。'), status: { label: '状态', description: '草稿或已过账。' } },
    measures: { counts: { label: '盘点单数', description: '仓库盘点单的数量。' } },
  },
  erp_stock_summary: {
    label: '库存期间汇总',
    dimensions: {
      item: item('发生变动的物料。'),
      item_code: { label: '物料编码', description: '发生变动的物料的编码。' },
      item_group: { label: '物料组', description: '物料所属的组。' },
      warehouse: warehouse('发生变动的仓库。'),
      batch: { label: '批次', description: '发生变动的批次。不按批次管理的物料为空。' },
      unit,
      ledger_date: { label: '日期', description: '单据的日期。' },
    },
    measures: {
      at_start: { label: '期初', description: '期间第一天之前的库存。' },
      bought: { label: '采购', description: '采购入库，减去退回供应商的。' },
      made: { label: '完工入库', description: '自己生产的。' },
      other_in: { label: '其他入库', description: '期初库存、账外发现、领用退回、其他原因的入库，以及盘点多出的。' },
      sold: { label: '销售', description: '销售出库，减去客户退回的。' },
      used_in_making: { label: '生产领用', description: '生产工单领用，减去从工单退回的。' },
      other_out: { label: '其他出库', description: '内部领用、样品、报废、其他原因的出库，以及盘点缺少的。' },
      moved_in: { label: '调入', description: '调拨进这个仓库的。' },
      moved_out: { label: '调出', description: '从这个仓库调拨走的。' },
      at_end: { label: '期末', description: '期间最后一天结束时的库存。' },
    },
  },
  erp_stock_summary_at_cost: {
    label: '库存期间汇总（成本）',
    dimensions: {
      item: item('价值所属的物料。'),
      item_code: { label: '物料编码', description: '物料的编码。' },
      item_group: { label: '物料组', description: '物料所属的组。' },
      unit,
      value_date: { label: '日期', description: '金额从这一天起计算。' },
    },
    measures: {
      quantity_at_start: { label: '期初数量', description: '期间第一天之前的数量。' },
      value_at_start: { label: '期初价值', description: '期间第一天之前的库存价值。' },
      quantity_in: { label: '入库数量', description: '入库的数量，减去其中冲销和退回的。不含调拨。' },
      value_in: { label: '入库价值', description: '入库货物的成本，包括运费和关税，以及后来的账单带来的变化。' },
      quantity_out: { label: '出库数量', description: '出库的数量，减去其中退回的。不含调拨。' },
      value_out: { label: '出库价值', description: '出库货物的成本。' },
      quantity_at_end: { label: '期末数量', description: '期间最后一天结束时的数量。' },
      value_at_end: { label: '期末价值', description: '期间最后一天结束时的库存价值。' },
    },
  },
  erp_stock_ledger: {
    label: '库存台账',
    dimensions: {
      item: item('发生变动的物料。'),
      item_code: { label: '物料编码', description: '发生变动的物料的编码。' },
      warehouse: warehouse('发生变动的仓库。'),
      unit,
      ledger_date: { label: '日期', description: '单据的日期。' },
      reason: { label: '原因', description: '入库或出库的原因。' },
    },
    measures: {
      quantity: { label: '数量', description: '入库减去出库，按各物料的基本单位。算到某一天为止，就是当天结束时的库存。' },
    },
  },
  erp_stock_movement: {
    label: '出入库单',
    dimensions: {
      movement_type: { label: '类型', description: '入库、出库或调拨。' },
      status: { label: '状态', description: '草稿、已过账、已冲销，或冲销单（用来冲销另一张单据）。只有已过账的才算实际出入库。' },
    },
    measures: { movements: { label: '出入库单数', description: '入库、出库和调拨单的数量。' } },
  },
  ...makingDatasets,
  ...planningDatasets,
  ...moneyDatasets,
  ...qualityDatasets,
};
