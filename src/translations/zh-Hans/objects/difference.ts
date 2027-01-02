import type { ObjectTranslationData } from '@objectstack/spec/system';
import { Rebuild } from '../../../actions/index.js';
import { KEPT } from '../check-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_difference: ObjectTranslationData = {
  label: '差异',
  pluralLabel: '差异',
  description: '系统保存的某个数字，与台账或单据得出的结果不一致。',
  fields: {
    record_name: { label: '位置', help: '物料及其存放位置，单据及其明细行，或成本中的物料。' },
    object: { label: '对象' },
    record: { label: '记录', help: '记录缺失时为空。' },
    kind: { label: '数字', options: KEPT },
    whose: { label: '归属', help: '由谁处理：库存主管，或财务主管。', options: { stock: '库存', money: '财务' } },
    kept: { label: '系统保存', help: '没有保存它的记录时为空。物料的成本金额另有专门的字段，这里也为空。' },
    worked_out: { label: '重新计算', help: '台账或单据得出的结果。明细行在台账中没有记录时为空。物料的成本金额另有专门的字段，这里也为空。' },
    value_kept: { label: '系统保存的成本金额' },
    value_worked_out: { label: '重新计算的成本金额' },
    differs: { label: '不同之处', options: { item: '物料', batch: '批次', quantity: '数量', warehouse: '仓库' } },
    unit: { label: '单位' },
    currency: { label: '币种' },
    item: { label: '物料' },
    warehouse: { label: '仓库' },
    batch: { label: '批次' },
    shelf: { label: '货架' },
    customer: { label: '客户' },
    supplier: { label: '供应商' },
    status: { label: '状态', options: { open: '未处理', gone: '已消失', rebuilt: '已重算' } },
    found_at: { label: '发现时间' },
    found_by: { label: '发现它的核对', help: '那次核对超过 400 天并已删除时为空。' },
    looked_at: { label: '最近核对时间' },
    rebuilt_by: { label: '重算人' },
    rebuilt_at: { label: '重算时间', help: '成本中的物料要等成本重新计算之后才会关闭，大约需要十分钟。' },
    note: { label: '备注' },
    key: { label: '键' },
    open_key: { label: '未处理键' },
    told: { label: '已通知' },
  },
  _actions: {
    erp_rebuild: {
      label: '按台账重算',
      description: '每个数字都会改为列表中“重新计算”的结果。请先核对实物或对账单：如果错的是台账，重算会让错误延续下去，这时应当更正单据。',
      submitText: '重算',
      params: { note: { label: '备注', helpText: '你核对了什么，为什么台账是对的。' } },
      resultDialog: {
        title: '已按台账重算',
        acknowledge: '关闭',
        fields: { rebuilt: '已重算', costs: '将随成本一起重新计算，大约需要十分钟', left: '剩余：请再次勾选并重算', not_rebuilt: '未重算' },
        columns: { not_rebuilt: { where: '位置', number: '数字', why: '原因' } },
      },
      refusals: refusalsOf(Rebuild),
      texts: {
        line: { message: '单据与它在台账中的记录说法不同，两者都不是合计。请找负责系统的人处理。' },
        missing: { message: '记录本身缺失。请找负责系统的人处理。' },
        wrong_source: { message: '台账得出的结果不可能正确：它小于零，少于待检或扣留的数量，或超过了单据。请找负责系统的人处理。' },
        busy: { message: '有人正在为它过账。请重试。' },
        not_open: { message: '它已不是未处理状态。' },
        not_yours: { message: '库存由库存主管处理，财务由财务主管处理。' },
        ...Object.fromEntries(Object.entries(KEPT).map(([kind, message]) => [`number_${kind}`, { message }])),
      },
    },
  },
  _views: {
    default: {
      label: '未处理',
      description: '与台账或单据不一致的数字。这不是你的错。如果台账里也错了，例如把 1 过账成 10，这里不会显示：只有盘点才能发现。',
      emptyState: { title: '没有差异', message: '系统保存的数字都与台账和单据一致。每晚核对一次。' },
      bulkActions: { erp_rebuild: { label: '按台账重算' } },
    },
    all: { label: '全部' },
  },
  _sections: { difference: { label: '差异' }, of: { label: '所属' }, found: { label: '发现' }, rebuilt: { label: '重算' } },
};
