import type { ObjectTranslationData } from '@objectstack/spec/system';
import { AddCostToConversion, ConversionCosts, CopyConversion, FillInConversion, FillInConversionBatches, PostConversion, ReverseConversion, WhatAConversionIsWorth } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';
import { FILL_IN, onShelves } from '../shelf-words.js';

const POSTED = '{{ record.conversion_number }} 已过账。';
const COUNT_AGAIN = '这些货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。';
const LOST = '转出的货物在 {{ result.expires_on }} 到期，而以下物料不按批次管理，以后就没人知道到期日了：{{ result.lost }}。';
const EXPIRY = '批次 {{ result.batch }} 里原来没有货物。它现在的到期日是 {{ result.now_expires_on }}（原来是 {{ result.was }}）。如果不对，请在批次上更正。';

const SIDE = { line: '行号', item: '物料', batch: '批次', quantity: '数量' };
const LINE = { conversion: '转换单', date: '日期', item: '物料', quantity: '数量', line: '行号' };

export const erp_conversion: ObjectTranslationData = {
  label: '转换单',
  pluralLabel: '转换单',
  description: '从仓库转出的物料，以及它们转成的物料。',
  fields: {
    conversion_number: { label: '单号' },
    status: { label: '状态', options: { draft: '草稿', posted: '已过账', reversed: '已冲销', reversal: '冲销单' } },
    conversion_date: { label: '日期', help: '实际转换的日期。可以早于今天，不能晚于今天。' },
    warehouse: { label: '仓库', help: '货物从这里转出，转成的物料也进入这里。' },
    ...onShelves,
    share_by: {
      label: '成本分摊方式',
      help: '转入多种物料时必须选择。只有它们的基本单位都相同，才能按数量分摊。选择“填写份额”时，每一行转入写明自己的份额，例如 3 和 1，边角料填 0。',
      options: { quantity: '按数量', shares: '填写份额' },
    },
    compare_in: { label: '比较单位', help: '用哪个单位比较转出和转入，例如千克。留空时，如果所有物料的基本单位相同，就用这个单位。' },
    out_quantity: { label: '转出合计' },
    in_quantity: { label: '转入合计' },
    loss_quantity: { label: '损耗', help: '转出减去转入。转入更多时小于零。损耗不会阻止过账。' },
    loss_percentage: { label: '损耗百分比' },
    compared_in: { label: '实际比较单位' },
    comparison: { label: '比较结果', help: '没有物料有这个单位，或者有些物料没有这个单位而没有计算在内。', options: { not_compared: '未比较' } },
    left_out: { label: '未计算的物料', help: '这些物料没有用来比较的单位。' },
    listed_loss: { label: '全部物料的损耗' },
    shares_together: { label: '份额合计' },
    items_out: { label: '转出的物料' },
    items_in: { label: '转入的物料' },
    note: { label: '备注' },
    posted_at: { label: '过账时间' },
    last_line_number: { label: '最后行号' },
    today: { label: '今天' },
    reverses: { label: '冲销的单据' },
  },
  _actions: {
    erp_post_conversion: {
      label: '过账',
      confirmText: '确定过账 {{ record.conversion_number }}？过账后不能再修改，只能冲销。',
      successMessage: POSTED,
      outcomeMessages: {
        count_again: POSTED + COUNT_AGAIN,
        expiry_lost: POSTED + LOST,
        expiry: POSTED + EXPIRY,
        count_again_and_expiry_lost: POSTED + COUNT_AGAIN + LOST,
        count_again_and_expiry: POSTED + COUNT_AGAIN + EXPIRY,
        expiry_lost_and_expiry: POSTED + LOST + EXPIRY,
        count_again_and_expiry_lost_and_expiry: POSTED + COUNT_AGAIN + LOST + EXPIRY,
      },
      refusals: refusalsOf(PostConversion),
    },
    erp_reverse_conversion: {
      label: '冲销',
      description: '过账一张数量相反的新转换单：转入的退出去，转出的收回来。{{ record.conversion_number }} 内容不变，并标记为已冲销。',
      submitText: '冲销',
      successMessage: '{{ record.conversion_number }} 已由 {{ result.conversion_number }} 冲销。',
      outcomeMessages: { count_again: `{{ record.conversion_number }} 已由 {{ result.conversion_number }} 冲销。${COUNT_AGAIN}` },
      params: { conversion_date: { label: '日期', helpText: '留空表示今天。不能早于原单据的日期，也不能晚于今天。' } },
      refusals: refusalsOf(ReverseConversion),
    },
    erp_fill_in_conversion_batches: {
      label: '分配批次',
      description: '把没有批次的转出行分配到现有批次，先到期的先用。转入的物料在过账时得到批次。',
      successMessage: '批次已分配。',
      outcomeMessages: { partly: '还有 {{ result.left }} 行转出没有批次。', nothing: '没有需要分配批次的行。' },
      refusals: refusalsOf(FillInConversionBatches),
    },
    erp_fill_in_conversion: {
      ...FILL_IN,
      description: '把没有批次或货架的转出行分配到现有库存：先到期的批次先用，同一批次先取未上架的，再按货架顺序取。转入的物料在过账时得到批次。',
      outcomeMessages: { partly: '库存不够每一行转出使用，数量不足的行数：{{ result.left }}。', nothing: '每一行转出都已填好从哪里取货。' },
      refusals: refusalsOf(FillInConversion),
    },
    erp_copy_conversion: {
      label: '复制',
      description: '新建一张物料、数量和份额相同的草稿，日期为今天。不复制批次和货架。',
      successMessage: '已新建草稿 {{ result.conversion_number }}，明细相同。',
      refusals: refusalsOf(CopyConversion),
    },
    erp_add_cost_to_conversion: {
      label: '附加成本',
      description: '为属于这张转换单的加工费或账单新建一张成本单草稿。转入的物料按转换单分摊成本的方式分到这笔金额。',
      successMessage: '已新建草稿 {{ result.entry_number }}。请填写金额或选择账单明细，然后过账。',
      refusals: refusalsOf(AddCostToConversion),
    },
    erp_what_a_conversion_is_worth: {
      label: '查看成本',
      description: '显示转出的货物值多少，以及每一行转入按多少成本入库。',
      resultDialog: {
        title: '转换成本',
        description: '金额按公司本位币。转出的货物按当天的平均成本出库，转入的物料分摊这个金额。以后收到的账单会同时改变两边。',
        acknowledge: '关闭',
        fields: {
          not_valued: '还没有算出，请过几分钟再看',
          not_known: '成本未知：这些物料当天互相转换，而且没有任何剩余',
          stays: '这张转换单已冲销：转入物料保持当时的价值',
          went_out: '转出合计', came_in: '转入合计', out: '转出', in: '转入',
        },
        columns: { out: { ...SIDE, value: '金额', each: '单位成本' }, in: { ...SIDE, value: '金额', extra: '附加成本', each: '单位成本' } },
      },
      refusals: refusalsOf(WhatAConversionIsWorth),
    },
    erp_conversion_costs: {
      label: '转换成本报表',
      description: '把转入物料的成本与前一天的成本比较，用来发现录入错误。',
      submitText: '显示',
      params: {
        from_date: { label: '从', helpText: '留空表示当月第一天。' },
        to_date: { label: '到', helpText: '留空表示今天。' },
        item: { label: '物料', helpText: '显示这种物料的全部转入行。留空显示所有物料，每张表显示前 200 行。' },
      },
      resultDialog: {
        title: '转换成本报表',
        description: '一个基本单位的成本，按公司本位币，包括附加成本和以后的账单。“之前成本”是转换前一天结束时的成本。相差最多的排在前面。已冲销的转换单不列出。',
        acknowledge: '关闭',
        fields: {
          period: '期间', not_valued: '还没有算出成本的行数', compared: '之前有成本的物料', more_compared: '之前有成本的物料，未列出的行数', others: '之前没有成本的物料', more_others: '之前没有成本的物料，未列出的行数',
        },
        columns: { compared: { ...LINE, worth_before: '之前成本', came_in_at: '转入成本', times_before: '倍数' }, others: { ...LINE, came_in_at: '转入成本', worth: '金额' } },
      },
      refusals: refusalsOf(ConversionCosts),
    },
    erp_print_conversion: { label: '打印作业单', description: '写明取出什么、放入什么，并留有打勾的位置。' },
  },
  _views: { default: { label: '全部转换单' }, drafts: { label: '草稿' }, this_month: { label: '本月已过账' } },
  _sections: { conversion: { label: '转换' }, loss: { label: '损耗' }, lines: { label: '明细' }, more: { label: '更多' } },
  _relatedLists: { erp_conversion: { label: '冲销单' }, erp_conversion_line: { label: '明细' } },
};
