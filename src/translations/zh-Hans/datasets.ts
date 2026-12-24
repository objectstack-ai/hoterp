import type { TranslationData } from '@objectstack/spec/system';

const item = (description: string) => ({ label: '物料', description });
const warehouse = (description: string) => ({ label: '仓库', description });
const batch = { label: '批次', description: '按批次管理的物料才有批次。' };
const expiresOn = { label: '到期日', description: '该批次可以使用的最后一天。' };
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
    measures: { standing_still: { label: '停机中的设备', description: '目前不能使用的设备数。' } },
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
  erp_reorder_level: {
    label: '补货设置',
    dimensions: { item: item('设置了最低库存的物料。'), warehouse: warehouse('物料所在的仓库。') },
    measures: { levels: { label: '补货设置数', description: '各仓库中设置了最低库存的物料数。' } },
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
};
