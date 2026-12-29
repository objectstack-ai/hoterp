import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ItemReservedBeyondStock, PlanOfItem, StockByWarehouse } from '../../../actions/index.js';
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
    tax_rate: { label: '税率', help: '用于客户和供应商没有自己税率的明细行。' },
    may_exceed_percent: { label: '收货允许超出订单', help: '收货最多可以超出订购数量的百分比。' },
    may_be_delivered_above_percent: { label: '发货允许超出订单', help: '发货最多可以超出订购数量的百分比。' },
    shelf_life_days: { label: '保质期天数', help: '用于自己生产的批次：生产后多少天到期。' },
    inspect_when_received: { label: '收货时检验', help: '供应商送来的货物要等检验完成后才能使用。' },
    inspect_when_returned: { label: '客户退货时检验', help: '客户退回的货物要等检验完成后才能使用。' },
    inspect_when_made: { label: '生产完成时检验', help: '工单最后一道工序做好的产品要等检验完成后才能使用，除非这道工序有自己的检验方案。' },
    barcode: { label: '条码' },
    picture: { label: '图片' },
    description: { label: '说明' },
    planned_by: {
      label: '计划方式',
      help: '按补货设置：低于最低库存时补足。按需求：沿物料清单逐层计算，为每个需要它的订单订购或生产。',
      options: { level: '补货设置', need: '需求' },
    },
    get_it_by: { label: '获取方式', help: '计划建议订购它，还是按启用的物料清单生产它。', options: { buying: '采购', making: '生产' } },
    days_to_get_it: { label: '获取天数', help: '从订购或开工到可以使用的日历天数。' },
    smallest_order: { label: '最小订量', help: '每次建议不少于这个数量。按基本单位填写。' },
    in_multiples_of: { label: '订量倍数', help: '例如一箱的数量。按基本单位填写。' },
    days_together: { label: '合并几天的需求', help: '一条建议满足其日期之后这些天内的需求。填 0 则每天一条。' },
    active: { label: '启用', help: '停用的物料仍可以出库、调拨和盘点，但不能再入库。' },
  },
  _validations: {
    erp_service_not_in_batches: { message: '服务没有库存，不能按批次管理。请取消勾选“按批次管理”，或把类型改为“库存物料”。' },
    erp_service_not_by_need: { message: '服务没有库存，不能按需求计划。请把计划方式改为“补货设置”，或把类型改为“库存物料”。' },
    erp_smallest_order_above_zero: { message: '最小订量必须大于零。没有要求时请留空。' },
    erp_in_multiples_of_above_zero: { message: '订量倍数必须大于零。没有要求时请留空。' },
  },
  _actions: {
    erp_stock_by_warehouse: {
      label: '各仓库库存',
      description: '列出每个仓库的现有库存、已预留、未预留、已订未到和在产的数量。',
      resultDialog: {
        title: '各仓库库存',
        description: '按物料的基本单位。可用数量不含待检、已扣留的数量，也不含已过期或已冻结的批次，未预留是可用数量减去已预留。预计数量是可用和待检的数量，加上全部已订的货和已下达工单还要做的，减去客户订购的全部货物和工单还需要的用料。仓库下面列出它的每个货架上有多少，“–”是未上架的。',
        acknowledge: '关闭',
        fields: { stock: '仓库' },
        columns: {
          stock: { warehouse: '仓库', on_hand: '现有库存', usable: '可用数量', reserved: '已预留', for_work_orders: '其中工单预留', free: '未预留', on_order: '已订未到', being_made: '在产', projected: '预计数量', waiting: '待检', held: '已扣留' },
        },
      },
      refusals: refusalsOf(StockByWarehouse),
    },
    erp_plan_of_item: {
      label: '计划',
      description: '按日期显示现有库存、需求、将到的数量和建议。',
      resultDialog: {
        title: '计划',
        description: '按物料的基本单位，显示目前的情况。已过去的日期按今天计算，草稿也计算在内。建议显示在现在采纳后可以到货或完工的日期。结余为负数，就是当天缺少的数量。',
        acknowledge: '关闭',
        fields: { rows: '按日期', more: '未显示的其他行数' },
        columns: { rows: { day: '日期', document: '单据', comes: '增加', needed: '需求', balance: '结余', warehouse: '计划地点' } },
      },
      texts: {
        in_stock: { message: '库存' }, minimum: { message: '最低库存' }, suggested: { message: '建议' }, draft: { message: '{{document}}（草稿）' }, for_suggested: { message: '建议生产 {{item}}' },
      },
      refusals: refusalsOf(PlanOfItem),
    },
    erp_item_reserved_beyond_stock: { ...RESERVED_BEYOND_STOCK, refusals: refusalsOf(ItemReservedBeyondStock) },
  },
  _views: { default: { label: '启用的物料' }, all: { label: '全部物料' } },
  _sections: {
    item: { label: '物料' }, stock: { label: '库存管理方式' }, trade: { label: '采购与销售' }, planning: { label: '计划' }, quality: { label: '质量' }, units: { label: '其他单位' },
  },
  _relatedLists: {
    erp_supplier_item: { label: '供应商' },
    erp_bill_of_materials_line: { label: '用于哪些产品' },
    erp_work_order: { label: '未完工的生产工单' },
  },
};
