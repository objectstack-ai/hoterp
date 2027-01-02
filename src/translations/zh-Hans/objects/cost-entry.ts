import type { ObjectTranslationData } from '@objectstack/spec/system';
import { PostCostEntry, ReverseCostEntry } from '../../../actions/index.js';
import { post, reverse } from '../money-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_cost_entry: ObjectTranslationData = {
  label: '成本单',
  pluralLabel: '成本单',
  description: '入库货物的运费和关税，以及缺少或有误的成本。',
  fields: {
    entry_number: { label: '单号' },
    status: { label: '状态', options: { draft: '草稿', posted: '已过账', reversed: '已冲销', reversal: '冲销单' } },
    posted_at: { label: '过账时间' },
    kind: {
      label: '类型', help: '“附加成本”把运费或关税分摊到货物上。“设定成本”用于入库时没有成本或成本有误的货物。', options: { added_cost: '附加成本', set_cost: '设定成本' },
    },
    entry_date: { label: '日期', help: '可以早于今天，不能晚于今天。' },
    amount: { label: '金额', help: '按公司本币。来自供应商账单的明细行时，就是那一行的成本。' },
    conversion: { label: '转换单', help: '用于属于某张转换单的加工费或账单：金额按转换单分摊成本的方式，分给转入的物料。填写时请不要添加明细行。' },
    spread: { label: '分摊方式', help: '按货物的成本，或按货物的数量。', options: { by_value: '按金额', by_quantity: '按数量' } },
    purchase_bill_line: { label: '供应商账单明细', help: '供应商开来的运费或关税。没有账单时留空。' },
    note: { label: '备注' },
    last_line_number: { label: '最后行号' },
    today: { label: '今天' },
    reverses: { label: '冲销的单据' },
  },
  _actions: {
    erp_post_cost_entry: {
      ...post('entry_number', '成本单'),
      successMessage: '{{ record.entry_number }} 已过账。',
      outcomeMessages: { until_they_went: '{{ record.entry_number }} 已过账。以下各行的货物后来已全部退回或冲销，所以成本最多算到所列的日期。从第二天起，任何货物的成本都不会因此增加或减少，期间领用或卖出的也一样：\n{{ result.until }}' },
      refusals: refusalsOf(PostCostEntry),
    },
    erp_reverse_cost_entry: {
      ...reverse('entry_date', '用一张新的成本单，把这笔成本从货物上取消。{{ record.entry_number }} 保持原样，并标记为已冲销。', '成本单'),
      successMessage: '{{ record.entry_number }} 已由 {{ result.entry_number }} 冲销。', refusals: refusalsOf(ReverseCostEntry),
    },
  },
  _views: { default: { label: '全部成本单' }, drafts: { label: '草稿' } },
  _sections: { entry: { label: '成本单' }, lines: { label: '明细' }, more: { label: '其他' } },
  _relatedLists: { erp_cost_entry_line: { label: '明细' }, erp_cost_entry: { label: '冲销单' } },
};
