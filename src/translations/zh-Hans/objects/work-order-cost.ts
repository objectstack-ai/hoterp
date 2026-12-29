import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_work_order_cost: ObjectTranslationData = {
  label: '工单成本',
  pluralLabel: '工单成本',
  description: '每张生产工单到目前为止的成本，以及其中的在制品。',
  fields: {
    order_number: { label: '生产工单号' },
    work_order: { label: '生产工单' },
    item: { label: '产品' },
    item_code: { label: '物料编码' },
    material: { label: '用料', help: '工单用掉的物料值多少，已减去退回的。' },
    work: { label: '工时', help: '各报工单的分钟数，按过账当天的小时费率计算。' },
    total: { label: '目前成本', help: '用料加上工时。' },
    made_value: { label: '产出价值', help: '工单完工以前按预计成本，完工以后按实际成本。' },
    in_progress: { label: '在制品', help: '目前成本减去产出价值。工单完工后为空。' },
    expected_material: { label: '预计用料' },
    expected_work: { label: '预计工时' },
    expected_quantity: { label: '预计对应数量', help: '预计用料和预计工时对应多少个：工单最近一次下达时的应产数量。' },
    unit: { label: '单位' },
    cost_missing: { label: '缺少成本', help: '算出预计成本时，有一种用料没有成本，或者其中一部分没有。没有成本的部分按零计算。' },
    revision: { label: '版次' },
    making_level: { label: '生产层级' },
    used_later: { label: '首次报工后又领料' },
    looked_at: { label: '上次查看时间' },
  },
  _views: {
    default: { label: '全部工单', emptyState: { title: '还没有成本', message: '工单下达后，系统会自动算出它的成本。' } },
    in_progress: { label: '在制品', emptyState: { title: '没有在制品', message: '还没有完工、但已经用了物料或工时的工单会列在这里，并列出还没有计入产出的金额。' } },
  },
};
