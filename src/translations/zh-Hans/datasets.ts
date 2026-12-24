import type { TranslationData } from '@objectstack/spec/system';

const item = (description: string) => ({ label: '物料', description });
const warehouse = (description: string) => ({ label: '仓库', description });
const batch = { label: '批次', description: '按批次管理的物料才有批次。' };
const expiresOn = { label: '到期日', description: '该批次可以使用的最后一天。' };
const customer = (description: string) => ({ label: '客户', description });
const supplier = (description: string) => ({ label: '供应商', description });
const orderStatus = { label: '状态', description: '草稿、已确认、已关闭或已取消。' };
const orderDate = { label: '订单日期', description: '下单的日期。' };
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
