/**
 * What several objects share. The words of the business, one for each term everywhere: 物料 item, 仓库 warehouse, 批次 batch,
 * 出入库单 stock movement, 入库 receipt, 出库 issue, 调拨 transfer, 盘点单 stock count, 现有库存 on hand, 库存台账 ledger,
 * 过账 post, 冲销 reverse, 关账 closing, 补货设置 reorder level, 仓库负责人 keeper, 仓管员 stock clerk, 库存主管 stock manager,
 * 基础资料 master data. For orders: 销售订单 sales order, 采购订单 purchase order, 发货单 delivery, 收货单 purchase receipt,
 * 退货单 return, 补货 replacement, 预留 reserve, 释放 release, 确认 confirm, 重新打开 reopen, 关闭 close, 取消 cancel.
 */
export const REASONS = {
  purchase: '采购',
  returned_by_customer: '客户退货',
  made: '完工入库',
  brought_back: '领用退回',
  opening_stock: '期初库存',
  found: '账外发现',
  sale: '销售',
  returned_to_supplier: '退回供应商',
  used_in_making: '生产领用',
  own_use: '内部领用',
  sample: '样品',
  scrap: '报废',
  other: '其他',
};

/** The fields and sections that customers and suppliers have in common. */
export const PARTY = {
  fields: {
    code: { label: '编码' },
    name: { label: '名称' },
    tax_number: { label: '税号' },
    contact_person: { label: '联系人' },
    phone: { label: '电话' },
    email: { label: '邮箱' },
    billing_address: { label: '开票地址' },
    delivery_address: { label: '收货地址' },
    currency: { label: '币种', help: '三位字母代码，例如 CNY。' },
    active: { label: '启用' },
  },
  _sections: {
    company: { label: '公司' },
    contact: { label: '联系方式' },
    addresses: { label: '地址' },
  },
};

/** Of every document that is posted. */
export const POSTING_STATUS = { draft: '草稿', posted: '已过账', reversed: '已冲销', reversal: '冲销单' };

export const ORDER_STATUS = { draft: '草稿', confirmed: '已确认', closed: '已关闭', cancelled: '已取消' };

/** The fields that sales orders and purchase orders have in common. */
export const ORDER = {
  order_number: { label: '单号' },
  revision: { label: '版本', help: '订单确认过几次。' },
  first_confirmed_at: { label: '首次确认时间' },
  status: { label: '状态', options: ORDER_STATUS },
  order_date: { label: '订单日期', help: '不能晚于今天。' },
  note: { label: '备注' },
  total: { label: '合计', help: '不含税。' },
  last_line_number: { label: '最后行号' },
  today: { label: '今天' },
};

/** The fields that the lines of sales orders and of purchase orders have in common. */
export const ORDER_LINE = {
  name: { label: '名称' },
  line_number: { label: '行号' },
  item: { label: '物料' },
  item_code: { label: '物料编码' },
  description: { label: '说明', help: '打印在物料下方。' },
  quantity: { label: '数量' },
  unit: { label: '单位', help: '物料的基本单位或其他单位之一。' },
  base_units_per_unit: { label: '折合基本单位', help: '本行首次确认时，一个这种单位等于多少基本单位。' },
  base_quantity: { label: '基本单位数量' },
  base_unit: { label: '基本单位' },
  warehouse: { label: '仓库', help: '留空时自动填入订单的仓库。服务没有仓库。' },
  confirmed: { label: '已确认' },
  unit_changed: { label: '单位已变更' },
  price: { label: '价格', help: '本行一个单位的价格，不含税，按订单币种。' },
  discount: { label: '折扣' },
  amount: { label: '金额' },
  ordered_quantity: { label: '订购数量', help: '订单最近一次确认时本行的数量。' },
  returned_quantity: { label: '退回数量', help: '已经退回的数量。' },
  to_replace_quantity: { label: '待补数量', help: '退回的数量中要求补货的部分。' },
  billed_quantity: { label: '已开票数量', help: '目前始终为零，开票在以后的版本提供。' },
};

/** The lines of orders, deliveries and purchase receipts refuse the sixth decimal in the same words. */
export const LINE_VALIDATIONS = {
  erp_quantity_decimals: { message: '第 {{ record.line_number }} 行：数量的小数位太多，最多保留 5 位小数。' },
};

/** The fields that the lines of deliveries and of purchase receipts have in common. */
export const GOODS_LINE = {
  line_number: { label: '行号' },
  scanned_barcode: { label: '条码', help: '扫描或输入条码，保存时自动填入订单明细和单位。' },
  order_line: { label: '订单明细' },
  item: { label: '物料' },
  item_code: { label: '物料编码' },
  batch: { label: '批次' },
  quantity: { label: '数量' },
  unit: { label: '单位', help: '物料的基本单位或其他单位之一。' },
  base_units_per_unit: { label: '折合基本单位', help: '过账时，一个这种单位等于多少基本单位。' },
  base_quantity: { label: '基本单位数量' },
  base_unit: { label: '基本单位' },
  returned_line: { label: '退回的明细', help: '这些货物原来所在的明细行。' },
  replacement_wanted: { label: '需要补货', help: '这些数量会重新计入订单的未完成数量。' },
};
