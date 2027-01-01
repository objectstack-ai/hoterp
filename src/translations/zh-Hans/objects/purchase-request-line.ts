import type { ObjectTranslationData } from '@objectstack/spec/system';
import { OVER_BLANKET } from '../blanket-words.js';
import { DeleteRequestLine, OrderRequested, SetRequestedItem } from '../../../actions/index.js';
import { document, lineValidations } from '../order-words.js';
import { refusalsOf } from '../refusals.js';
import { forMaterial, namesOneOfThem } from '../making-words.js';
import { DELETE_TICKED } from '../words.js';

const bulkActions = { erp_order_requested: { label: '订购' } };

export const erp_purchase_request_line: ObjectTranslationData = {
  label: '采购申请明细',
  pluralLabel: '采购申请明细',
  description: '采购申请上的一种物料，以及已订和未订的数量。',
  fields: {
    name: { label: '名称' },
    purchase_request: document('采购申请'),
    request_status: { label: '申请状态' },
    request_owner: { label: '申请人' },
    line_number: { label: '行号' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    description: { label: '说明', help: '需要的东西还不在物料清单里时，请在这里说明。' },
    quantity: { label: '数量' },
    unit: { label: '单位', help: '物料的基本单位或其他单位之一。没有选择物料时请留空，以后会使用该物料的基本单位。' },
    base_units_per_unit: { label: '折合基本单位', help: '提交申请时，一个这种单位等于多少基本单位。' },
    base_quantity: { label: '基本单位数量' },
    base_unit: { label: '基本单位' },
    warehouse: { label: '仓库', help: '哪个仓库需要它。服务没有仓库。' },
    needed_by: { label: '需要日期' },
    sales_order_line: { label: '对应销售订单行', help: '为哪个订单需要它。采购订单也会带上这个对应关系。' },
    work_order_material: forMaterial('为哪张工单的哪种用料需要它。采购订单也会带上这个对应关系。'),
    ordered_quantity: { label: '已订数量', help: '采购订单已为它订购的数量。已关闭的订单只计算收到的部分。' },
    item_set: { label: '由采购指定物料' },
    open_quantity: { label: '未订数量', help: '还要订购的数量。草稿没有这个数量；申请被驳回或关闭后为零。' },
    search_text: { label: '搜索文字' },
  },
  _actions: {
    erp_order_requested: {
      label: '订购',
      description: '为未订的数量生成采购订单草稿，每个供应商一张。草稿中已有的数量不会重复订购。',
      submitText: '订购',
      params: { supplier: { label: '供应商', helpText: '留空时，每种物料向它的首选供应商订购。' }, warehouse: { label: '没有仓库的明细送到', helpText: '也会写到采购申请上。已有仓库的明细不变，服务没有仓库。' } },
      resultDialog: {
        title: '采购订单草稿',
        description: '请在“采购订单”中核对，然后确认。',
        acknowledge: '关闭',
        fields: {
          over_blanket: OVER_BLANKET.label,
          on_drafts: '未重复订购：草稿中已有',
          partly: '仅订购其余部分：草稿中已有一部分',
          waits: '未订购：采购申请正在等待审批',
          no_supplier: '未订购：没有启用的首选供应商',
          no_warehouse: '未订购：没有仓库，请在按“订购”时选择，或在明细上指定',
          named: '未订购：没有仓库，且已有订单对应。其余的请手工订购',
          no_item: '未订购：没有物料，请在明细上指定',
          item_inactive: '未订购：物料已停用，请指定其他物料，或重新启用',
          not_open: '未订购：没有未订数量',
          part_on_drafts: '未订购，但草稿中已有一部分',
        },
        columns: { over_blanket: OVER_BLANKET.columns, made: { order: '单号', supplier: '供应商', lines: '行数' }, on_drafts: { line: '申请明细', drafts: '草稿' }, partly: { line: '申请明细', drafts: '草稿' }, part_on_drafts: { line: '申请明细', drafts: '草稿' }, waits: { line: '申请明细', people: '审批人' } },
      },
      refusals: refusalsOf(OrderRequested),
    },
    erp_set_requested_item: {
      label: '指定物料',
      description: '指定具体是哪种物料、送到哪个仓库，这一行才能订购。',
      submitText: '保存',
      params: { item: { label: '物料' }, warehouse: { label: '仓库', helpText: '服务没有仓库。' } },
      successMessage: '物料已指定。',
      refusals: refusalsOf(SetRequestedItem),
    },
    erp_delete_request_line: {
      label: '删除明细行',
      confirmText: '确定删除第 {{ record.line_number }} 行？',
      successMessage: '第 {{ record.line_number }} 行已删除。',
      refusals: refusalsOf(DeleteRequestLine),
    },
  },
  _validations: {
    ...lineValidations,
    erp_for_one_of_them: namesOneOfThem('第 {{ record.line_number }} 行'),
    erp_item_or_description: { message: '第 {{ record.line_number }} 行：请选择物料，或说明需要什么。' },
  },
  _views: { default: { label: '全部明细', bulkActions: { ...bulkActions, ...DELETE_TICKED } }, to_order: { label: '待订购', bulkActions } },
  _relatedLists: { erp_purchase_order_line: { label: '为它订购' } },
  _sections: { line: { label: '明细' }, quantities: { label: '基本单位数量' } },
};
