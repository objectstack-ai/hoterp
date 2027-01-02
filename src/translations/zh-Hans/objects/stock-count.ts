import type { ObjectTranslationData } from '@objectstack/spec/system';
import { LoadStock, PostCount, WorkOutDifferences } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';
import { onShelves } from '../shelf-words.js';

export const erp_stock_count: ObjectTranslationData = {
  label: '盘点单',
  pluralLabel: '盘点单',
  description: '在一个仓库实际盘点到的数量，以及与系统的差异。',
  fields: {
    count_number: { label: '单号' },
    status: { label: '状态', options: { draft: '草稿', posted: '已过账' } },
    warehouse: { label: '仓库' },
    shelf: { label: '货架', help: '只在盘点仓库的一部分时填写：这个货架和它里面的全部货架。' },
    item_group: { label: '物料组', help: '只载入这个组及其下级组的物料。' },
    counted_at: { label: '盘点时间', help: '只在先写在纸上、事后录入时填写：实际盘点的时间。' },
    note: { label: '备注' },
    last_line_number: { label: '最后行号' },
    today: { label: '今天' },
    ...onShelves,
  },
  _actions: {
    erp_post_count: {
      label: '过账',
      confirmText: '确定过账 {{ record.count_number }}？过账会按差异更正现有库存，之后不能再修改。',
      successMessage: '{{ record.count_number }} 已过账。',
      refusals: refusalsOf(PostCount),
    },
    erp_work_out_differences: {
      label: '计算差异',
      description: '在每个已盘点的行上显示系统数量和差异。不会过账。',
      successMessage: '差异已算好，尚未过账。',
      outcomeMessages: {
        count_again: '差异已算好，但以下物料要重新盘点后才能过账：{{ result.count_again }}。',
        below_held: '差异已算好，但现在还不能过账，因为盘点后的数量少于待检和已扣留的数量：{{ result.below_held }}。请先完成这些检验，把缺少的货物判定为不合格，并在扣留单上报废，然后重新盘点。',
        count_again_and_below_held:
          '差异已算好，但以下物料要重新盘点后才能过账：{{ result.count_again }}。另外，盘点后的数量少于待检和已扣留的数量：{{ result.below_held }}。请先完成这些检验，把缺少的货物判定为不合格，并在扣留单上报废，然后重新盘点。',
      },
      refusals: refusalsOf(WorkOutDifferences),
    },
    erp_load_stock: {
      label: '载入库存',
      description: '为该仓库的每项现有库存添加一行，已在其他草稿盘点单中的除外，最多 500 行。',
      successMessage: '明细行已载入。',
      refusals: refusalsOf(LoadStock),
    },
    erp_print_count: { label: '打印盘点表', description: '用来手写盘点数量的表。' },
  },
  _views: { default: { label: '全部盘点单' }, drafts: { label: '待过账' } },
  _sections: { count: { label: '盘点' }, lines: { label: '明细' } },
  _relatedLists: { erp_stock_count_line: { label: '明细' } },
};
