import type { TranslationData } from '@objectstack/spec/system';

const item = (description: string) => ({ label: '物料', description });
const warehouse = (description: string) => ({ label: '仓库', description });
const batch = { label: '批次', description: '按批次管理的物料才有批次。' };
const expiresOn = { label: '到期日', description: '该批次可以使用的最后一天。' };
const unit = { label: '单位', description: '物料的基本单位。' };

export const datasets: TranslationData['datasets'] = {
  erp_batch: {
    label: '批次',
    dimensions: { item: item('批次所属的物料。'), expires_on: expiresOn },
    measures: { batches: { label: '批次数', description: '所有物料的批次数。' } },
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
