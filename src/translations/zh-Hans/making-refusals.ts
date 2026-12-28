import type { MAKING_REFUSALS as ENGLISH } from '../../posting/making-refusals.js';
import { SENT_REASONS, SERVICE_REASONS, SUPPLIER_REASONS } from './outside-refusals.js';

const MORE = { message: '还有 {{count}} 处。' };

/** The refusals of `src/posting/making-refusals.ts` in Simplified Chinese. `refusals.ts` beside it puts them together with those of stages 1 and 2. */
export const MAKING_REFUSALS = {
  MADE_QUANTITY_NOT_POSSIBLE: {
    message: '{{item}} 的数量必须大于零。',
    reasons: {
      decimals: { message: '{{item}} 最多保留 {{decimals}} 位小数，{{quantity}} 小数位太多。' },
      whole: { message: '{{item}} 只能按整数记数，不能填写 {{quantity}}。' },
      negative: { message: '{{item}} 的数量不能小于零。' },
    },
  },
  MATERIAL_IS_PRODUCT: { message: '第 {{line}} 行：{{item}} 就是这张物料清单要生产的产品，不能作为自己的用料。' },
  MATERIAL_NOT_WHOLE: {
    message: '第 {{line}} 行：{{item}} 只能按整数记数，不能填写 {{quantity}}。请让物料清单对应更多件数，例如一件需要半个时，按 2 件来写。',
  },
  BATCHES_ARE_ISSUED: { message: '第 {{line}} 行：{{item}} 按批次管理，只能手动领料，因为报工时无法知道用了哪个批次。' },

  BILL_NOT_ACTIVATED: {
    message: '{{item}} 的版本 {{version}} 没有启用。',
    reasons: {
      product_inactive: { message: '{{item}} 已停用。' },
      product_unit: { message: '保存这张物料清单以后，{{item}} 的基本单位改过。请重新保存产出数量。' },
      product_quantity: { message: '{{item}} 改过，这张物料清单的产出数量不再可用。请重新填写。' },
      no_lines: { message: '还没有用料，请至少添加一行。' },
      too_many_lines: { message: '有 {{lines}} 行用料，最多只能有 200 行。' },
      too_many_operations: { message: '有 {{operations}} 道工序，最多只能有 50 道。' },
      same_number: { message: '有两道工序的序号都是 {{number}}，请分别填写不同的序号。' },
      material_inactive: { message: '第 {{line}} 行：{{material}} 已停用。' },
      material_unit: { message: '第 {{line}} 行：保存这一行以后，{{material}} 的基本单位改过。请重新保存这一行。' },
      unit_gone: { message: '第 {{line}} 行：{{material}} 已不再使用单位 {{unit | unit}}，请选择其他单位。' },
      material_quantity: { message: '第 {{line}} 行：{{material}} 改过，这一行的数量不再可用。请重新填写。' },
      operation_elsewhere: { message: '第 {{line}} 行：使用 {{material}} 的工序属于另一张物料清单。请选择这张清单的工序，或留空。' },
      ...SERVICE_REASONS,
      operation_not_reported: { message: '第 {{line}} 行：使用 {{material}} 的工序 {{operation}} 不报工。请把它设为报工，或选择其他工序。' },
      batches: { message: '第 {{line}} 行：{{material}} 按批次管理，只能手动领料。' },
      plan_inactive: { message: '{{operation}}：检验方案 {{plan}} 已停用。请选择其他方案，或先启用它。' },
      circle: { message: '{{item}} 会用自己来生产自己：{{items}}。' },
      others_active: { message: '已启用 {{count}} 个：{{bills}}。接下来 {{item}} · {{version}} 未能启用，排在它后面的没有变化。' },
      none_active: { message: '{{item}} · {{version}} 未能启用，这次也没有启用其他清单。' },
      time_is_up: { message: '已启用 {{count}} 个：{{bills}}。一次操作的时间已用完，其余 {{left}} 个没有变化。请再点一次“启用”来处理它们。' },
      already_active: { message: '没有需要启用的清单了：它们已经启用，或者同时勾选的更新版本已经启用。' },
      more: MORE,
    },
  },
  BILL_ALREADY_ACTIVE: { message: '{{item}} 的版本 {{version}} 已经启用。' },
  BILL_IS_DRAFT: { message: '{{item}} 的版本 {{version}} 还是草稿。请直接修改它，不用新建版本。' },
  BILL_JUST_ACTIVATED: { message: '这张物料清单（版本 {{document}}）刚刚启用，你的修改没有保存。如需修改，请新建版本。' },

  WORK_ORDER_JUST_CHANGED: { message: '{{document}} 刚刚被下达、完工或取消，你的修改没有保存。如需修改，请先重新打开它。' },
  WORK_ORDER_ALREADY_RELEASED: { message: '{{document}} 已经下达。' },
  WORK_ORDER_NOT_RELEASED: {
    message: '{{order}} 正在修改，重新下达后才能进行这项操作。',
    reasons: {
      never: { message: '{{order}} 还没有下达，请先下达。' },
      finished: { message: '{{order}} 已完工，请先重新打开并下达。' },
      cancelled: { message: '{{order}} 已取消，不能恢复。如需再次生产相同内容，请复制它。' },
    },
  },
  WORK_ORDER_IS_DRAFT: {
    message: '{{document}} 已经是草稿。请直接修改，再下达。',
    reasons: {
      dates: { message: '{{document}} 还是草稿。请直接在工单上修改日期，再下达。' },
      finish: { message: '{{document}} 从未下达过，没有可以完工的内容。请取消或删除它。' },
      reserve: { message: '{{document}} 是草稿。请下达它，下达时会预留未被预留的库存。' },
      free: { message: '{{document}} 从未下达过，没有为它预留任何用料。' },
      missing: { message: '{{document}} 从未下达过，还不需要任何用料。请先下达。' },
    },
  },
  WORK_ORDER_IS_FINISHED: { message: '{{document}} 已完工，请先重新打开。' },
  WORK_ORDER_IS_CANCELLED: { message: '{{document}} 已取消，不能恢复。如需再次生产相同内容，请复制它。' },
  WORK_ORDER_WAS_RELEASED: { message: '{{document}} 曾经下达过，不能删除。请取消它；如果已有过账的单据，请完工。' },

  MADE_FOR_ANOTHER_ITEM: { message: '工单生产的是 {{item}}，而它对应的 {{order}} 第 {{order_line}} 行需要 {{other_item}}。' },
  MADE_IN_A_RING: {
    message: '{{document}} 不能为这种用料生产，否则这些工单会互相等待：{{orders}}。',
    reasons: { own: { message: '{{document}} 不能为自己的用料生产。' } },
  },
  BILL_NOT_USABLE: {
    message: '{{item}} 的版本 {{version}} 从未启用过。请先启用它，或选择其他版本。',
    reasons: { other_item: { message: '这张物料清单生产的是 {{item}}，而工单要生产 {{product}}。请选择 {{product}} 的物料清单。' } },
  },
  BILL_NOT_LOADED: {
    message: '{{document}} 曾经下达过，不能用物料清单替换它的用料和工序。请直接在工单上修改。',
    reasons: { no_bill: { message: '{{document}} 没有选择物料清单，请先选择。' } },
  },

  WORK_ORDER_NOT_READY: {
    message: '{{document}} 没有下达。',
    reasons: {
      quantity_zero: { message: '{{item}} 的数量必须大于零。' },
      quantity_decimals: { message: '{{item}} 最多保留 {{decimals}} 位小数，{{quantity}} 小数位太多。' },
      product_service: { message: '{{item}} 是服务，服务不能生产。' },
      product_inactive: { message: '{{item}} 已停用。' },
      product_unit: { message: '保存工单以后，{{item}} 的基本单位改过。请重新保存数量。' },
      product_warehouse_missing: { message: '请选择成品仓库。' },
      warehouse_inactive: { message: '{{warehouse}} 已停用，请选择其他仓库。' },
      too_many_materials: { message: '有 {{materials}} 行用料，最多只能有 200 行。' },
      too_many_operations: { message: '有 {{operations}} 道工序，最多只能有 50 道。' },
      same_number: { message: '有两道工序的序号都是 {{number}}，请分别填写不同的序号。' },
      material_service: { message: '第 {{line}} 行：{{material}} 是服务，没有库存。' },
      material_inactive: { message: '第 {{line}} 行：{{material}} 已停用。' },
      material_unit: { message: '第 {{line}} 行：保存这一行以后，{{material}} 的基本单位改过。请重新保存这一行。' },
      material_warehouse_missing: { message: '第 {{line}} 行：请为 {{material}} 选择仓库。' },
      material_warehouse_inactive: { message: '第 {{line}} 行：{{warehouse}} 已停用，请为 {{material}} 选择其他仓库。' },
      operation_not_reported: { message: '第 {{line}} 行：使用 {{material}} 的工序 {{operation}} 不报工。请把它设为报工，或选择其他工序。' },
      batches: { message: '第 {{line}} 行：{{material}} 按批次管理，只能手动领料。' },
      product_by_hand: { message: '第 {{line}} 行：{{material}} 就是产品本身，只能手动领料。' },
      work_center_inactive: { message: '{{operation}}：{{work_center}} 已停用，请选择其他工作中心。' },
      plan_inactive: { message: '{{operation}}：检验方案 {{plan}} 已停用。请选择其他方案，或先启用它。' },
      ...SERVICE_REASONS,
      ...SUPPLIER_REASONS,
      operation_reported_on: { message: '{{operation}} 已有报工，必须保持报工。' },
      more_than_given: { message: '{{operation}} 已加工 {{processed}}，而它前面的 {{before}} 只转来 {{given}}。' },
      more_than_wanted: { message: '{{operation}} 已转出 {{good}}，按现在的数量最多只需要 {{most}}。' },
      ...SENT_REASONS,
      due_before_start: { message: '计划完工日期早于计划开工日期。' },
      made_for_another_item: { message: '它生产的是 {{item}}，而它对应的 {{order}} 第 {{line}} 行需要 {{other_item}}。请改选其他用途，或留空。' },
      ring: { message: '它为某张工单的用料而生产，而那张工单最终又在等本工单：{{orders}}。请改选其他用途，或留空。' },
      own_material: { message: '它是为自己的用料而生产的。请改选其他用途，或留空。' },
      more: MORE,
    },
  },
  DUE_BEFORE_START: { message: '工单的计划完工日期不能是 {{due_on}}，因为计划开工日期是 {{start_on}}。' },
  WORK_CENTER_INACTIVE: { message: '{{work_center}} 已停用，请选择其他工作中心。' },

  WORK_ORDER_KEEPS_PRODUCT: {
    message: '{{document}} 的产品不能再修改。请删除这张草稿，为另一种产品新建工单。',
    reasons: {
      released: { message: '{{document}} 曾经下达过，不能更换产品。请为另一种产品新建工单。' },
      bill: { message: '{{document}} 曾经下达过，不能更换物料清单。请直接在工单上修改用料和工序。' },
    },
  },
  MATERIAL_STAYS: {
    message: '{{document}} 第 {{line}} 行曾经下达过，不能更换物料和仓库。请减少它的数量，并为另一种物料或仓库另加一行。',
    reasons: {
      named: { message: '{{document}} 第 {{line}} 行不能删除，因为已经为它领用、退回或扣减过 {{item}}。请把它的数量改为零。' },
      how_taken: { message: '{{document}} 第 {{line}} 行：{{item}} 已经领用、退回或扣减过，不能更改用料方式。' },
    },
  },
  OPERATION_STAYS: {
    message: '{{document}} 的工序 {{operation}} 已有报工，不能删除。',
    reasons: {
      reported: { message: '{{document}} 的工序 {{operation}} 已有报工，必须保持报工。' },
      last: { message: '{{document}} 已有报工，它的最后一道工序 {{operation}} 不能删除，也不能修改序号。' },
      behind: { message: '{{document}} 已有报工，最后一道工序 {{operation}} 之后不能再添加工序。' },
      plan: { message: '{{document}} 的 {{later}} 已经加工过产品，而它前面的 {{operation}} 不报工，所以不能设置检验方案，否则等于它一件也没有转出。' },
    },
  },

  WORK_ORDER_NOT_FINISHED: {
    message: '{{document}} 没有完工。请先处理好，或勾选“仍然完工”。',
    reasons: {
      owed: { message: '{{operation}}：已用掉 {{quantity}} {{item}}，但还没有从库存扣减。为这道工序报工就会扣减，不填件数也可以。' },
      not_issued: { message: '已生产 {{made}}，但从未领用 {{item}}。' },
      more: MORE,
    },
  },
  WORK_ORDER_HAS_POSTINGS: { message: '{{document}} 不能取消，因为已为它过账以下单据：{{documents}}。请先冲销它们，或将工单完工。' },

  MATERIAL_NOT_OF_ORDER: {
    message: '第 {{line}} 行：这项用料属于 {{other_order}}，而 {{document}} 是为 {{order}} 开的。',
    reasons: { gone: { message: '第 {{line}} 行：{{order}} 的这项用料已被删除。请选择其他用料，或留空。' } },
  },
  NOT_THE_MATERIALS_ITEM: { message: '第 {{line}} 行：{{order}} 的这项用料是 {{other_item}}，不是 {{item}}。请重新选择用料，或留空。' },
  TOO_MANY_MATERIALS: { message: '第 {{line}} 行：不能把 {{item}} 加到 {{order}}，因为一张工单最多 200 行用料。' },
  LESS_USED_THAN_ZERO: {
    message: '第 {{line}} 行：不能退回 {{quantity}} {{item}}，因为 {{order}} 只用了 {{used}}。',
    reasons: {
      batch: { message: '第 {{line}} 行：不能退回批次 {{batch}} 的 {{quantity}} {{item}}，因为 {{order}} 只用了其中的 {{used}}。' },
      reversing: { message: '{{document}} 不能冲销，因为其中的 {{item}} 已有一部分退回。请先冲销退料单。' },
      reversing_batch: { message: '{{document}} 不能冲销，因为其中批次 {{batch}} 的 {{item}} 已有一部分退回。请先冲销退料单。' },
    },
  },
  CAME_BACK_TOO_EARLY: {
    message: '{{item}} 不能这样退回：截至 {{day}}，{{order}} 只领用了 {{left}}，却会退回 {{back}}，最后一张退料单是 {{return}}。请改正日期或数量。',
    reasons: {
      batch: { message: '批次 {{batch}} 的 {{item}} 不能这样退回：截至 {{day}}，{{order}} 只领用了 {{left}}，却会退回 {{back}}，最后一张退料单是 {{return}}。请改正日期或数量。' },
      reversing: { message: '{{document}} 不能冲销：没有它，截至 {{day}}，{{order}} 只领用了 {{left}} {{item}}，却已退回 {{back}}。请先冲销 {{return}}。' },
      reversing_batch: { message: '{{document}} 不能冲销：没有它，截至 {{day}}，{{order}} 只领用了批次 {{batch}} 的 {{left}} {{item}}，却已退回 {{back}}。请先冲销 {{return}}。' },
    },
  },

  NOTHING_TO_ISSUE: {
    message: '没有为 {{document}} 领料。',
    reasons: {
      nothing_needed: { message: '{{document}} 没有还需要手动领取的用料。' },
      missing: { message: '以下用料没有库存，或已为其他订单预留：{{items}}。' },
      drafts: { message: '现有的库存已全部列在这些草稿中：{{drafts}}。' },
      sent: { message: '以下用料要发给供应商，请在工序上使用“发出”：{{items}}。' },
      waiting: { message: '以下用料待检：{{items}}（{{inspections}}）。' },
      held: { message: '以下用料已扣留：{{items}}（{{holds}}）。' },
      blocked: { message: '以下用料的批次已冻结：{{items}}（{{batches}}）。' },
    },
  },
  NOTHING_TO_BRING_BACK: {
    message: '为 {{document}} 领用的用料已没有可以退回的。',
    reasons: { drafts: { message: '可以退回的用料已全部列在这些退料草稿中：{{drafts}}。' } },
  },

  REPORT_IS_EMPTY: { message: '请填写合格数量、报废数量或分钟数。' },
  SCRAP_REASON_MISSING: { message: '请选择报废原因。' },
  OPERATION_NOT_REPORTED: {
    message: '{{order}} 的工序 {{operation}} 不报工。',
    reasons: { other_order: { message: '{{operation}} 不是 {{order}} 的工序，请重新选择。' } },
  },
  MINUTES_NOT_POSSIBLE: {
    message: '分钟数必须是零或正整数。',
    reasons: { too_long: { message: '从开工到现在已有 {{minutes}} 分钟，请自己填写分钟数。' } },
  },

  MORE_THAN_GIVEN: {
    message: '{{operation}} 报工 {{processed}} 太多，因为那里只有 {{given}} 可以加工。',
    reasons: {
      not_passed_on: { message: '{{operation}} 报工 {{processed}} 太多，因为那里只有 {{given}} 可以加工。{{before}} 的产品中有 {{waiting}} 待检，{{held}} 已扣留。' },
      reversing: { message: '{{document}} 不能冲销，因为 {{operation}} 已经加工了 {{before}} 转来的部分。请先冲销它的报工单。' },
    },
  },
  MORE_THAN_WANTED: { message: '{{operation}} 报工合格 {{good}} 太多，因为 {{order}} 还只需要 {{most}}。请找生产计划人员增加工单数量。' },

  MATERIALS_MISSING: {
    message: '没有报工。按现有用料，合格和报废合计最多可报 {{pieces}}。如果产品确实已经做好，请勾选“仍然报工”。',
    reasons: {
      item: { message: '{{warehouse}} 中的 {{item}} 不足：需要 {{asked}}，只能扣减 {{there}}。' },
      more: MORE,
    },
  },
  BATCH_NUMBER_NOT_USED: {
    message: '{{item}} 不按批次管理，请清空批次号。',
    reasons: { not_last: { message: '只有最后一道工序的产品入库，而 {{operation}} 不是最后一道。请清空批次号。' } },
  },

  NOT_STARTED: { message: '{{operation}} 还没有人开工。', reasons: { you: { message: '你还没有在 {{operation}} 开工。' } } },
  STARTED_BY_ANOTHER: { message: '这项工作由 {{person}} 开工，只有 {{person}} 或生产计划人员可以停止。' },

  NOTHING_TO_MAKE: {
    message: '没有生成生产工单。',
    reasons: {
      planned: { message: '以下物料按需求计划，生产数量由计划给出：{{items}}。请查看“计划建议”的视图“生产建议”。' },
      not_low: { message: '库存不低，无需生产：{{items}}。' },
      drafts: { message: '这些草稿中已有 {{items}}：{{drafts}}。' },
      no_bill: { message: '{{items}} 没有使用中的物料清单。请启用一份，或者订购这些物料。' },
      part_on_drafts: { message: '这些草稿中已有 {{items}} 的一部分：{{drafts}}。' },
      nothing_missing: { message: '{{document}} 不缺货：现有库存和在途、在产的数量已经足够。' },
      covered: { message: '这些草稿已经覆盖 {{document}} 缺少的货物：{{drafts}}。请下达、提交或确认它们。' },
      put_right: { message: '请先改好以下草稿的数量，按现在的数量不能下达、提交或确认：{{drafts}}。' },
      bought: { message: '{{document}} 缺少的货物没有使用中的物料清单：{{items}}。请按“申请缺少的货物”或“申请缺少的用料”去采购。' },
      bought_in_part: { message: '其中一部分已在这些草稿中：{{drafts}}。' },
    },
  },

  ITEM_IS_MADE: {
    message: '{{item}} 已用在物料清单或工单中，不能再修改基本单位、小数位数和是否按批次管理。',
    reasons: { kind: { message: '{{item}} 已用在物料清单或工单中，不能再在库存物料和服务之间更改。' } },
  },
} satisfies Record<keyof typeof ENGLISH, unknown>;
