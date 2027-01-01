import type { ObjectTranslationData } from '@objectstack/spec/system';
import { WhatItCosts } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

export const erp_item_cost: ObjectTranslationData = {
  label: '物料成本',
  pluralLabel: '物料成本',
  description: '每种物料的成本，以及现有库存的价值。',
  fields: {
    name: { label: '名称' },
    item: { label: '物料' },
    item_code: { label: '物料编码' },
    quantity: { label: '数量', help: '最近一次变动那天结束时的库存。' },
    unit: { label: '单位' },
    value: { label: '库存价值' },
    average: { label: '平均成本', help: '一个基本单位的成本，保留 5 位小数。' },
    last_value: { label: '最近已知成本的金额' },
    last_quantity: { label: '最近已知成本的数量' },
    last_tells_cost: { label: '最近已知成本有依据' },
    last_known: { label: '最近已知成本', help: '最近一次有库存那天，一个基本单位的成本。没有自己成本的入库货物使用它。' },
    cost_missing: { label: '缺少成本', help: '其中有货物入库时没有成本。' },
    missing_since: { label: '缺少成本起始日期' },
    valued_through: { label: '成本计算至', help: '在此之前过账的内容都已计入。' },
    orders_from: { label: '工单重算起点' },
    margins_from: { label: '毛利重算起点' },
    looked_at: { label: '上次查看时间' },
    orders_counted: { label: '已按工单计价' },
    returns_counted: { label: '已按退货计价' },
    runs_ended: { label: '计算中断次数' },
    not_worked_out: { label: '没能算出来', help: '这里的数字不是最新的：这种物料的成本没能算出来。系统每天夜里会再算一次。如果明天仍然这样显示，请管理员在“设置”的“任务执行”里查找这种物料。' },
  },
  _actions: {
    erp_what_it_costs: {
      label: '存放地点和入库成本',
      description: '列出每个仓库的库存价值，以及最近入库货物的成本。',
      resultDialog: {
        title: '存放地点和入库成本',
        description: '金额按公司本位币，数量按物料的基本单位。物料的价值按各仓库的现有数量分摊。只列出最近 50 笔入库，已冲销的除外。暂估成本是订单或生产工单上的成本，供应商开票或工单完工后会被替换。',
        acknowledge: '关闭',
        fields: { off_since: '定时任务已停，成本不是最新的。上次运行', never_ran: '定时任务已停，成本不是最新的。从未运行', warehouses: '仓库', came_in: '入库' },
        columns: {
          warehouses: { warehouse: '仓库', quantity: '数量', value: '价值' },
          came_in: { date: '日期', document: '单据', quantity: '数量', each: '单位成本', cost: '成本', expected: '暂估', line: '行号' },
        },
      },
      refusals: refusalsOf(WhatItCosts),
    },
  },
  _views: {
    default: { label: '全部物料', emptyState: { title: '还没有成本', message: '货物入库后，系统会自动算出物料的成本。' } },
    missing: { label: '缺少成本', emptyState: { title: '没有缺少成本的物料', message: '有货物入库时没有成本的物料会列在这里。' } },
    not_worked_out: { label: '没能算出来', emptyState: { title: '没有带这个标记的物料', message: '成本没能算出来的物料会列在这里，它们显示的数字不是最新的。' } },
  },
};
