import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ItemReservedBeyondStock, StockByWarehouse } from '../../../actions/index.js';
import { RESERVED_BEYOND_STOCK } from '../order-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_item: ObjectTranslationData = {
  label: '物料',
  pluralLabel: '物料',
  description: '公司采购、生产、储存和销售的货物。',
  fields: {
    code: { label: '编码' },
    name: { label: '名称' },
    item_group: { label: '物料组' },
    kind: {
      label: '类型',
      help: '服务可以采购和销售，但没有库存。订单或采购申请使用该物料后，类型不能再修改。',
      options: { stock: '库存物料', service: '服务' },
    },
    base_unit: { label: '基本单位', help: '库存按这个单位记数。物料有出入库记录，或已在订单或采购申请上时，不能再修改。' },
    decimals: { label: '小数位数', help: '基本单位的数量最多保留几位小数：按件填 0，按千克并精确到克填 3。' },
    batch_tracked: { label: '按批次管理', help: '勾选后，每次入库、出库和盘点都要写明批次。' },
    preferred_supplier: { label: '首选供应商', help: '库存偏低时向它订购。' },
    may_exceed_percent: { label: '允许超出订单', help: '收货或发货最多可以超出订购数量的百分比。' },
    shelf_life_days: { label: '保质期天数', help: '用于自己生产的批次：生产后多少天到期。' },
    inspect_when_received: { label: '收货时检验', help: '供应商送来的货物要等检验完成后才能使用。' },
    inspect_when_returned: { label: '客户退货时检验', help: '客户退回的货物要等检验完成后才能使用。' },
    barcode: { label: '条码' },
    picture: { label: '图片' },
    description: { label: '说明' },
    active: { label: '启用', help: '停用的物料仍可以出库、调拨和盘点，但不能再入库。' },
  },
  _validations: { erp_service_not_in_batches: { message: '服务没有库存，不能按批次管理。请取消勾选“按批次管理”，或把类型改为“库存物料”。' } },
  _actions: {
    erp_stock_by_warehouse: {
      label: '各仓库库存',
      description: '列出每个仓库的现有库存、已预留、未预留、已订未到和在产的数量。',
      resultDialog: {
        title: '各仓库库存',
        description: '按物料的基本单位。可用数量不含待检、已扣留的数量，也不含已过期或已冻结的批次，未预留是可用数量减去已预留。预计数量是可用和待检的数量，加上全部已订的货和已下达工单还要做的，减去客户订购的全部货物和工单还需要的用料。',
        acknowledge: '关闭',
        fields: { stock: '仓库' },
        columns: {
          stock: { warehouse: '仓库', on_hand: '现有库存', usable: '可用数量', reserved: '已预留', for_work_orders: '其中工单预留', free: '未预留', on_order: '已订未到', being_made: '在产', projected: '预计数量', waiting: '待检', held: '已扣留' },
        },
      },
      refusals: refusalsOf(StockByWarehouse),
    },
    erp_item_reserved_beyond_stock: { ...RESERVED_BEYOND_STOCK, refusals: refusalsOf(ItemReservedBeyondStock) },
  },
  _views: { default: { label: '启用的物料' }, all: { label: '全部物料' } },
  _sections: { item: { label: '物料' }, stock: { label: '库存管理方式' }, trade: { label: '采购与销售' }, quality: { label: '质量' }, units: { label: '其他单位' } },
  _relatedLists: {
    erp_supplier_item: { label: '供应商' },
    erp_bill_of_materials_line: { label: '用于哪些产品' },
    erp_work_order: { label: '未完工的生产工单' },
  },
};
