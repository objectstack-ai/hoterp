import type { TranslationData } from '@objectstack/spec/system';

/** What the capabilities in src/security/capabilities.ts are called where somebody puts a permission set together. The manual names them by these words. */
export const capabilities: NonNullable<TranslationData['capabilities']> = {
  erp_enter_stock: { label: '准备库存单据', description: '复制出入库单，填写批次，以及把库存载入盘点单。' },
  erp_post_movement: {
    label: '过账出入库单',
    description: '过账订单的收货单和发货单，以及出入库单。原因是期初库存、账外发现、报废或其他的除外；补记日期较早、而批次此后已到期的出库也除外。',
  },
  erp_post_correction: { label: '过账库存更正', description: '过账原因是期初库存、账外发现、报废或其他的出入库单，以及补记日期较早、而批次此后已到期的出库。' },
  erp_reverse_movement: { label: '冲销出入库单', description: '冲销已过账的出入库单、收货单和发货单，以及领料单和退料单。' },
  erp_post_count: { label: '过账盘点单', description: '过账盘点单，在此之前计算差异，并查看系统中的数量和盘点的差异。' },
  erp_see_costs: {
    label: '查看和录入成本',
    description:
      '查看和录入入库明细的单位成本、供应商的要价（采购中的价格、折扣、金额和合计）以及工作中心的小时费率。查看物料成本、预计成本、成本单、毛利、成本台账、工单成本、外协成本和生产损失的金额，报工单的小时费率，以及月度数字。过账和冲销成本单、财务关账和生成导出也需要这项能力。',
  },
  erp_see_sales_prices: { label: '查看和录入销售价格', description: '查看和录入客户支付的价格：销售中的价格、折扣、金额和合计。' },
  erp_keep_sales_orders: { label: '确认和更改销售订单', description: '确认、重新打开、关闭、取消和复制销售订单，并更改它们的日期。' },
  erp_keep_purchase_orders: {
    label: '确认和更改采购订单',
    description: '订购库存不足的物料；确认、重新打开、关闭、取消和复制采购订单，并更改它们的日期。订购申请的货物，并为没有写明仓库的申请行指定送到哪里。',
  },
  erp_decide_on_requests: { label: '处理采购申请', description: '为已提交的申请填写物料和仓库，以及驳回或关闭申请。' },
  erp_reserve_stock: { label: '预留和释放库存', description: '为已确认的销售订单预留库存，以及释放预留。' },
  erp_enter_deliveries: { label: '准备发货单', description: '从销售订单生成发货单，从发货单生成退货单，并填写批次。过账只有服务的发货单。' },
  erp_enter_receipts: { label: '准备收货单', description: '从采购订单生成收货单，从收货单生成退货单。' },
  erp_see_free_stock: { label: '查看未预留和已预留的库存', description: '查看一种物料在每个仓库中已预留、未预留和已订未收的数量。' },
  erp_keep_bills: { label: '启用物料清单', description: '启用物料清单，并为它们建立新版次。' },
  erp_keep_work_orders: { label: '下达和更改生产工单', description: '把物料清单载入生产工单；下达、重新打开、完工、取消和复制生产工单，并更改它们的日期。' },
  erp_reserve_materials: { label: '预留和释放用料', description: '为已下达的生产工单预留用料，以及释放预留。' },
  erp_enter_issues: { label: '准备领料单和退料单', description: '为生产工单建立领料单和退料单草稿，并填写批次。' },
  erp_post_issues: { label: '过账领料单和退料单', description: '过账生产工单领用或退回的用料。补记日期较早、而批次此后已到期的除外。' },
  erp_report_production: { label: '报工', description: '在工序上开工和停工，并过账自己的报工单。' },
  erp_manage_production_reports: { label: '管理报工单', description: '过账和冲销所有人的报工单，并为所有人停工。' },
  erp_trace_batches: { label: '追溯批次', description: '查看一个批次去了哪里、里面用了什么。' },
  erp_see_short_materials: { label: '查看短缺的用料', description: '查看生产工单还需要哪些用料、现有多少、短缺多少。' },
  erp_see_maintenance_costs: { label: '查看和录入维护费用', description: '查看和录入外协单位为维护工单收取的费用。' },
  erp_work_on_maintenance: {
    label: '处理维护工单',
    description: '开始和完成维护工单，立即建立维护计划的下一张工单，申请备件，取消没有计划的工单，以及登记设备停机或恢复运行。',
  },
  erp_manage_maintenance: { label: '管理维护工单', description: '取消维护计划的工单，重新打开工单，更正工单的读数，更换设备的表计，以及把维护计划复制到其他设备。' },
  erp_enter_money: {
    label: '过账账单和收付款',
    description: '建立和过账账单、贷项单和收付款，核销未结款项，撤销核销，以及冲减折扣、银行手续费和代扣税款。大额付款需要批准时，不包括已经付出的款项。',
  },
  erp_manage_money: {
    label: '管理账单和收付款',
    description: '冲销账单、贷项单和收付款，过账期初和外部已结的款项，以任何原因冲减，并批准信用、大额付款和账单。大额付款需要批准时，还可以撤销已付款项的核销，并冲减已付款项。',
  },
  erp_accept_differences: { label: '接受供应商账单的差异', description: '允许过账数量超过订购或收货数量，或价格更高的账单。' },
  erp_see_credit: { label: '查看客户的信用', description: '查看客户的信用额度、谁批准了订单的信用，以及订单的定金还差多少。' },
  erp_see_customer_hold: { label: '查看哪些客户被冻结', description: '查看客户上的“冻结”。如果还能更改客户的所有字段，就也能设置它。' },
  erp_see_supplier_hold: { label: '查看哪些供应商已暂停付款', description: '查看供应商上的“暂停付款”和原因。如果还能更改供应商的所有字段，就也能设置它。' },
  erp_see_approval_limits: {
    label: '查看超过多少需要批准',
    description: '查看超过多少金额时付款和供应商账单由财务主管批准、是否收齐定金才能发货，以及审批人是否也可审批自己的单据。如果还能更改 HotERP 的所有设置，就也能设置它们。',
  },
  erp_see_margins: { label: '查看毛利', description: '查看销售赚了多少。要看到金额，还需要“查看和录入成本”。' },
  erp_set_costs: { label: '设定成本', description: '为入库时没有成本或成本有误的货物过账成本。' },
  erp_see_plan: { label: '查看计划', description: '查看计划的采购建议、生产建议和提醒，以及一种物料按日期的计划。' },
  erp_work_with_plan: { label: '使用计划', description: '重新计算计划，按采购建议提出申请，并把提醒标记为已看过。' },
  erp_inspect_goods: { label: '检验货物', description: '要求检验库存中的货物，以及开始、拆分、验收和完成检验。' },
  erp_hold_goods: { label: '扣留货物', description: '把不合格的货物放到一边，不让任何人使用。' },
  erp_move_goods: { label: '移动待检或已扣留的货物', description: '把待检或已扣留的货物移到同一仓库的另一个货架。' },
  erp_decide_on_held_goods: { label: '决定扣留的货物怎样处理', description: '使用、报废、退回或重新检验扣留的货物，为检验选择另一个检验方案，以及冻结批次。' },
};
