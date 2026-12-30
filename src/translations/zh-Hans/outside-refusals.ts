import type { OUTSIDE_REFUSALS as ENGLISH, SENT_REASONS as SENT, SERVICE_REASONS as SERVICE, SUPPLIER_REASONS as SUPPLIER } from '../../posting/outside-refusals.js';

const MORE = { message: '还有 {{count}} 处。' };

/** Reasons of two refusals of stage 4, in `making-refusals.ts` beside this file. */
export const SERVICE_REASONS = {
  service_is_goods: { message: '{{operation}}：{{service}} 是库存物料，而工序只能指定服务。请选择一项服务；在厂内完成时请留空。' },
  service_inactive: { message: '{{operation}}：{{service}} 已停用，请选择其他服务。' },
  service_unit: { message: '{{operation}}：{{service}} 与 {{item}} 的基本单位不同。每件产品采购一个服务，两者的基本单位必须相同。' },
  service_decimals: { message: '{{operation}}：{{service}} 的小数位比 {{item}} 少。{{item}} 保留 {{decimals}} 位小数，服务不能少于这个位数。' },
} satisfies Record<keyof typeof SERVICE, { message: string }>;
export const SUPPLIER_REASONS = {
  supplier_missing: { message: '{{operation}} 由供应商完成，请选择供应商。' },
  supplier_inactive: { message: '{{operation}}：{{supplier}} 已停用，请选择其他供应商。' },
} satisfies Record<keyof typeof SUPPLIER, { message: string }>;
export const SENT_REASONS = {
  more_sent_than_given: { message: '{{operation}}：已发给供应商 {{sent}} 件，而前一道工序 {{before}} 只转出了 {{given}} 件。请先把工序改回原样并下达工单，等工件退回后再修改工序。' },
} satisfies Record<keyof typeof SENT, { message: string }>;

/** The refusals of `src/posting/outside-refusals.ts` in Simplified Chinese. `refusals.ts` beside it puts them together with those of the stages before. */
export const OUTSIDE_REFUSALS = {
  OUTSIDE_WORK_STAYS: {
    message: '{{document}} 的 {{operation}} 不能改服务和供应商，因为这些采购订单正在为它订购：{{purchase_orders}}。请先确认或关闭这些订单，或删除其中的草稿。',
    reasons: { at_supplier: { message: '{{document}} 的 {{operation}} 不能改服务和供应商，因为还有 {{pieces}} 件在 {{supplier}} 处。请先收货或退回。' } },
  },

  LINE_NOT_FOR_OPERATION: {
    message: '第 {{line}} 行：{{order}} 的 {{operation}} 需要 {{other_item}}，而这一行订的是 {{item}}。请把数量改为已收数量，或删除这一行，再为这道工序添加一行。',
    reasons: {
      in_the_house: { message: '第 {{line}} 行：{{order}} 的 {{operation}} 没有指定服务，在厂内完成。请删除这一行，或选择其他工序。' },
      in_the_house_by_now: { message: '第 {{line}} 行：{{order}} 的 {{operation}} 已不再指定服务，改在厂内完成。请把数量改为已收数量，或删除这一行。' },
      other_supplier: { message: '第 {{line}} 行：{{order}} 的 {{operation}} 由 {{supplier}} 完成，而 {{document}} 发给了另一家供应商。请删除这一行，或把数量改为已收数量；也可以在工单上修改供应商。' },
      no_supplier: { message: '第 {{line}} 行：{{order}} 的 {{operation}} 没有供应商。请在工单上填写由谁完成，或把数量改为已收数量。' },
      other_unit: { message: '第 {{line}} 行：为 {{order}} 的 {{operation}} 订购 {{item}} 时，要使用它的基本单位，每个工件订一个。' },
      whole: { message: '第 {{line}} 行：{{order}} 的 {{operation}} 不能订购 {{quantity}}，因为 {{product}} 只能按整数记数。请改正数量，或改为已收数量。' },
      decimals: { message: '第 {{line}} 行：{{order}} 的 {{operation}} 订购 {{quantity}}，小数位太多，因为 {{product}} 最多保留 {{decimals}} 位小数。请改正数量，或改为已收数量。' },
      finished: { message: '第 {{line}} 行：{{order}} 已完工。请把数量改为已收数量，或重新打开工单。' },
      cancelled: { message: '第 {{line}} 行：{{order}} 已取消。请把数量改为已收数量，或删除这一行。' },
      gone: { message: '第 {{line}} 行：对应的工序已被删除。请删除这一行。' },
    },
  },
  LINE_KEEPS_OPERATION: {
    message: '{{document}} 的第 {{line}} 行已经确认过，对应的工序不能再改。请减少它的数量，再为另一道工序添加一行。',
    reasons: { scrap: { message: '{{document}} 的第 {{line}} 行不能再改报废是否付款，因为 {{receipts}} 已经按原来的约定计数。请先冲销收货单。' } },
  },

  ONLY_OUTSIDE_WORK: { message: '{{document}} 只订购了外协加工，不能复制。请在工单上使用“订购外协”。' },

  NO_OUTSIDE_WORK_TO_ORDER: {
    message: '没有订购任何外协加工。',
    reasons: {
      in_the_house: { message: '这些工序没有指定服务，在厂内完成：{{operations}}。' },
      not_released: { message: '工单没有下达：{{operations}}。' },
      nothing_left: { message: '已经没有剩余数量：{{operations}}。' },
      ordered: { message: '{{operations}} 已由这些采购订单全部订购：{{purchase_orders}}。' },
      more: MORE,
    },
  },

  NOTHING_TO_SEND: {
    message: '{{document}} 的 {{operation}} 没有可以发出的东西。',
    reasons: {
      in_the_house: { message: '{{document}} 的 {{operation}} 没有指定服务，在厂内完成。' },
      nothing_ready: { message: '{{operation}} 没有可以发出的工件：{{before}} 转出的都已经发出，或还没有转出。' },
      nothing_needed: { message: '{{operation}} 不再需要用料。' },
      missing: { message: '这些用料没有库存，或已被预留：{{items}}。' },
      drafts: { message: '可以发出的都已在这些草稿中：{{drafts}}。' },
      waiting: { message: '以下用料待检：{{items}}（{{inspections}}）。' },
      held: { message: '以下用料已扣留：{{items}}（{{holds}}）。' },
      blocked: { message: '以下用料的批次已冻结：{{items}}（{{batches}}）。' },
      more: MORE,
    },
  },
  PIECES_NOT_POSSIBLE: {
    message: '只有由供应商完成的工序，领料单上才能填写件数。请选择工序，或不填件数。',
    reasons: {
      return: { message: '{{document}} 不能冲销：冲销会把工件再次发出，而 {{order}} 的 {{operation}} 已不再指定服务。请先重新打开 {{order}}，为它重新指定服务。' },
      in_the_house: { message: '{{order}} 的 {{operation}} 没有指定服务，不需要发出。请选择其他工序，或留空。' },
      other_order: { message: '{{operation}} 属于 {{other_order}}，而这张单据对应 {{order}}。请重新选择工序。' },
      first: { message: '{{operation}} 是 {{order}} 第一道报工的工序，此时还没有工件可以发出。请不要填写件数。' },
      whole: { message: '{{item}} 只能按整数记数，不能填写 {{quantity}} 件。' },
      decimals: { message: '{{item}} 最多保留 {{decimals}} 位小数，{{quantity}} 件小数位太多。' },
    },
  },
  MORE_SENT_THAN_GIVEN: {
    message: '{{operation}} 发出 {{pieces}} 件太多。{{before}} 转出了 {{given}} 件，其中 {{sent}} 件已经发出。',
    reasons: {
      return: { message: '{{document}} 不能冲销：冲销后 {{operation}} 会有 {{sent}} 件已发出，而 {{before}} 只转出了 {{given}} 件。请先为 {{before}} 报工，或冲销再次带走它们的领料单。' },
      report: { message: '{{document}} 不能冲销：冲销后 {{before}} 只转出 {{given}} 件，而 {{operation}} 已经发出 {{sent}} 件。请先退回。' },
    },
  },
  MORE_THAN_AT_SUPPLIER: {
    message: '不能退回 {{pieces}} 件，因为 {{operation}} 只有 {{there}} 件在 {{supplier_name}} 处。',
    reasons: {
      reversing: { message: '{{document}} 不能冲销：它带走了 {{pieces}} 件，而 {{operation}} 只剩 {{there}} 件在 {{supplier_name}} 处。请先冲销把它们收回来的单据。' },
      in_house: { message: '{{document}} 不能冲销：它为 {{operation}} 带走了 {{pieces}} 件，这道工序现在已改为自己做，这些工件也已收回。请先冲销把它们收回来的单据；如果那是退料单，冲销前要先为这道工序重新指定服务。' },
    },
  },

  OUTSIDE_LINE_EMPTY: { message: '第 {{line}} 行：请填写 {{item}} 的合格件数或报废件数。' },
  OUTSIDE_LINE_SCRAP_REASON: { message: '第 {{line}} 行：请选择报废原因。' },
  ONLY_FOR_OUTSIDE_WORK: { message: '第 {{line}} 行：{{item}} 不是为工单做的外协加工，没有报废，也不报工。请清空这些字段，只填写收到的数量。' },
  OUTSIDE_LINE_WORK_ORDER: {
    message: '第 {{line}} 行：{{order}} 正在修改。工单重新下达后才能过账 {{document}}。',
    reasons: {
      never: { message: '第 {{line}} 行：{{order}} 还没有下达。请先下达，再过账 {{document}}。' },
      finished: { message: '第 {{line}} 行：{{order}} 已完工。请重新打开并下达，再过账 {{document}}。' },
      cancelled: { message: '第 {{line}} 行：{{order}} 已取消。请删除这一行。' },
      reversing: { message: '第 {{line}} 行：{{order}} 不是已下达状态。下达后才能冲销 {{document}}。' },
    },
  },

  REPORTED_BY_RECEIPT: {
    message: '{{order}} 的 {{operation}} 由 {{supplier_name}} 完成，收货时自动报工。请改为对采购订单收货。',
    reasons: { reversing: { message: '{{document}} 由 {{receipt}} 生成。请冲销那张收货单。' } },
  },
  OUTSIDE_WORK_NOT_RETURNED: {
    message: '第 {{line}} 行：{{item}} 是外协加工，不能退货。需要返工的工件，请为它们新建工单；本不该收的工件，请冲销收货单。',
  },

  OUTSIDE_WORK_RECEIVED: { message: '{{document}} 没有取消，因为 {{receipts}} 已经为它收到外协加工。请改为关闭订单，或先冲销收货单。' },

  OUTSIDE_WORK_IS_NAMED: {
    message: '{{document}} 的 {{operation}} 没有删除，因为这些采购订单引用了它：{{purchase_orders}}。请先删除订单上的那一行，或取消订单。',
    reasons: {
      issues: { message: '{{document}} 的 {{operation}} 没有删除，因为这些领料单或退料单引用了它：{{issues}}。' },
      order: { message: '{{document}} 的工序不能删除，因为这些采购订单引用了它们：{{purchase_orders}}。请先删除订单上的那些行，或取消订单。' },
    },
  },
  USED_BY_OUTSIDE_WORK: { message: '不能停用 {{name}}，因为 {{orders}} 的外协工序用到它。' },
} satisfies { [Code in keyof typeof ENGLISH]: { message: string; reasons?: Record<string, { message: string }> } };
