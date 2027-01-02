import type { ObjectTranslationData } from '@objectstack/spec/system';
import { OVER_BLANKET } from '../blanket-words.js';
import { MakeLowStock, OrderLowStock, RequestLowStock } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';
import { atMostFiveDecimals } from '../words.js';

const order = { erp_order_low_stock: { label: '订购' }, erp_request_low_stock: { label: '申请采购' }, erp_make_low_stock: { label: '生产' } };

export const erp_reorder_level: ObjectTranslationData = {
  label: '补货设置',
  pluralLabel: '补货设置',
  description: '物料在某个仓库的最低库存，以及应该补到多少。',
  fields: {
    name: { label: '名称' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    warehouse: { label: '仓库' },
    minimum: { label: '最低库存', help: '按物料的基本单位填写。预计数量低于它就是低库存。' },
    target: { label: '目标库存', help: '补货时补到这个数量。' },
    unit: { label: '单位' },
    is_low: { label: '低库存' },
    usable_quantity: { label: '可用数量', help: '该仓库的现有库存，不含待检、已扣留的数量，也不含已到期或已冻结的批次。' },
    held_quantity: { label: '已扣留', help: '也是现有库存，但要先有人作出决定，所以不计入预计数量。不含已冻结或已到期的批次。没有扣留时为空。' },
    projected_quantity: { label: '预计数量', help: '可用和待检的数量，加上已申请未订购的、供应商还没有送来的和还没有做好的，减去还要发给客户的和工单还需要的。' },
    suggested_quantity: { label: '建议补货量', help: '需要订购或生产多少：目标库存减去预计数量。库存不低时为空。' },
    low_since: { label: '低库存开始时间', help: '每小时检查一次，这是最先发现低库存的那次检查。' },
    checked_at: { label: '结果未变起始时间', help: '从那时起，每小时检查的结果都相同。' },
  },
  _actions: {
    erp_order_low_stock: {
      label: '订购',
      description: '为低库存的物料生成采购订单草稿，每个供应商一张。草稿中已有的数量不会重复订购。',
      submitText: '订购',
      resultDialog: {
        title: '采购订单草稿',
        description: '请在“采购订单”中核对，然后确认。',
        acknowledge: '关闭',
        fields: { over_blanket: OVER_BLANKET.label, on_drafts: '未重复订购：草稿中已有', partly: '仅订购其余部分：草稿中已有一部分', no_supplier: '未订购：没有启用的首选供应商', not_low: '未订购：库存不低', planned: '未订购：按需求计划，请查看“计划建议”的视图“采购建议”', part_on_drafts: '未订购，但草稿中已有一部分' },
        columns: { over_blanket: OVER_BLANKET.columns, made: { order: '单号', supplier: '供应商', lines: '行数' }, on_drafts: { item: '物料', warehouse: '仓库', drafts: '草稿' }, partly: { item: '物料', warehouse: '仓库', drafts: '草稿' }, part_on_drafts: { item: '物料', warehouse: '仓库', drafts: '草稿' } },
      },
      params: { supplier: { label: '供应商', helpText: '留空时，每种物料向它的首选供应商订购。' } },
      refusals: refusalsOf(OrderLowStock),
    },
    erp_request_low_stock: {
      label: '申请采购',
      description: '为低库存的物料生成一张采购申请草稿。草稿中已有的数量不会重复申请。',
      resultDialog: {
        title: '采购申请草稿',
        description: '请在“采购申请”中核对，然后提交。',
        acknowledge: '关闭',
        fields: { on_drafts: '未重复申请：草稿中已有', partly: '仅申请其余部分：草稿中已有一部分', not_low: '未申请：库存不低', planned: '未申请：按需求计划，请查看“计划建议”的视图“采购建议”' },
        columns: { made: { request: '单号', lines: '行数' }, on_drafts: { item: '物料', warehouse: '仓库', drafts: '草稿' }, partly: { item: '物料', warehouse: '仓库', drafts: '草稿' } },
      },
      refusals: refusalsOf(RequestLowStock),
    },
    erp_make_low_stock: {
      label: '生产',
      description: '为低库存且有使用中的物料清单的物料各生成一张生产工单草稿。草稿中已有的数量不会重复生产。',
      resultDialog: {
        title: '生产工单草稿',
        description: '请在“生产工单”中核对，然后下达。',
        acknowledge: '关闭',
        fields: { on_drafts: '未重复生产：草稿中已有', partly: '仅生产其余部分：草稿中已有一部分', no_bill: '未生产：没有使用中的物料清单', not_low: '未生产：库存不低', planned: '未生产：按需求计划，请查看“计划建议”的视图“生产建议”', part_on_drafts: '未生产，但草稿中已有一部分' },
        columns: { made: { order: '工单', item: '物料', quantity: '数量' }, on_drafts: { item: '物料', warehouse: '仓库', drafts: '草稿' }, partly: { item: '物料', warehouse: '仓库', drafts: '草稿' }, part_on_drafts: { item: '物料', warehouse: '仓库', drafts: '草稿' } },
      },
      refusals: refusalsOf(MakeLowStock),
    },
  },
  _validations: {
    erp_minimum_decimals: atMostFiveDecimals('最低库存'),
    erp_target_decimals: atMostFiveDecimals('目标库存'),
    erp_target_not_below_minimum: { message: '目标库存低于最低库存。请填写不低于最低库存的数量。' },
  },
  _views: {
    default: {
      label: '全部补货设置',
      bulkActions: { ...order, delete: { label: '删除', confirmText: '确定删除 {{ count }} 条补货设置？' } },
    },
    running_low: { label: '低库存', bulkActions: order },
  },
  _sections: { level: { label: '补货设置' }, last_check: { label: '最近检查' } },
};
