/** What the objects of planning have in common: src/objects/planning-fields.ts. The words of the plan are listed in words.ts. */
export const PLANNED_ITEM = {
  item: { label: '物料' },
  item_code: { label: '物料编码' },
  warehouse: { label: '计划仓库', help: '同一计划地点以这个仓库命名，和它一起计划的仓库的库存也计算在内。' },
  base_unit: { label: '基本单位' },
};
export const WAITS_FOR = { label: '等待', help: '它需要但无法计划的物料，最多列出五种。请查看“无法计划”。' };

/** The two buttons that calculate: src/actions/calculate-plan.action.ts. */
export const CALCULATE = {
  label: '重新计算',
  description: '按目前已录入和已过账的内容重新计算计划。一分钟内开始，可能需要几分钟，在此之前仍可使用现有计划。',
  successMessage: '计划将重新计算，一分钟内开始。计算完成后，这里会显示新的计划。',
};
