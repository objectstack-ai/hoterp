/**
 * What several objects share. The words of the business, one for each term everywhere: 物料 item, 仓库 warehouse, 批次 batch,
 * 出入库单 stock movement, 入库 receipt, 出库 issue, 调拨 transfer, 盘点单 stock count, 现有库存 on hand, 库存台账 ledger,
 * 过账 post, 冲销 reverse, 关账 closing, 补货设置 reorder level, 仓库负责人 keeper, 仓管员 stock clerk, 库存主管 stock manager,
 * 基础资料 master data. With orders: 销售订单 sales order, 采购订单 purchase order, 发货单 delivery, 收货单 purchase receipt, 退货 return,
 * 确认 confirm, 关闭 close, 取消 cancel, 重新打开 reopen, 预留 reserve, 释放预留 release, 未预留 free, 可用数量 usable, 预计数量 projected,
 * 未发 and 未收 open, 已发 delivered, 已收 received, 补货 replacement, 服务 service, 版次 revision. With production: 物料清单 bill of materials, 生产工单
 * or 工单 work order, 用料 material, 工序 operation, 工作中心 work center, 下达 release, 完工 finish, 领料 issue, 退料 return, 报工 report, 报工单 production
 * report, 开工 start, 合格 good, 报废 scrapped, 欠扣 owed, 生产计划 Production, 车间 Shop Floor, 领料员 Fetches Materials.
 * With requests: 采购申请 purchase request, 申请人 requested by, 提交 submit, 撤回 withdraw, 驳回 reject, 未订 open, 已订 ordered.
 * With money: 账单 bill, 开账单 to bill, 贷项单 credit, 退账 to credit, 期初 opening, 外部已结 settled outside, 费用类别 category, 收款单 payment received, 付款单 payment
 * made, 应收款 receivable, 应付款 payable, 未结 open, 核销 match, 冲减 write off, 撤销 undo, 定金 deposit, 付款条件 payment terms, 税率 tax rate, 资金账户 money account,
 * 本币金额 company amount, 接受差异 accept difference, 信用额度 credit limit, 冻结 on hold, 批准信用 approve credit, 撤回批准 take approval back, 对账单 statement, 财务 Accounts, 财务主管 accounts manager.
 * With costs: 成本 cost, 平均成本 average cost, 成本台账 value ledger, 暂估 expected, 附加成本 added cost, 设定成本 set cost, 成本单 cost entry, 缺少成本 cost missing, 毛利 margin,
 * 财务关账 closing of the accounts, 财务导出 export for the accounting software, 财务软件 accounting software.
 * Of maintenance: 设备 machine and equipment,
 * 维护计划 maintenance plan, 维护工单 maintenance job, 维护 maintenance and 维修 repair, 步骤 step, 备件 part, 领用 taken, 退回 brought back, 停机 standstill,
 * 恢复运行 runs again, 报障 report a fault, 到期日 due on, 逾期 overdue, 技术员 technician, 设备主管 maintenance manager, 维护负责人 maintained by.
 * With outside work of production and of maintenance: 外协 outside work, 发出 send, 已订未收数量 on order, 工件 piece, counted in 件, 在供应商处 at the supplier.
 * Of meters: 表计 meter, 表计单位 unit of the meter, 读数 reading, 运行量 run, 累计运行量 run in all, 更换表计 replace meter, 更正读数 correct reading.
 * Of planning: 计划 plan, 按补货设置 by level, 按需求 by need, 计划主仓库 main warehouse, 计划地点 planning place, 重新计算 calculate, 计划计算 run, 计划建议 suggestion,
 * 采购建议 to order, 生产建议 to make, 采纳 accept, 计划提醒 message, 已看过 seen, 无法计划 could not be planned, 余量 cover.
 * Of converting items: 物料转换 converting items, 转换单 conversion, 转出 out, 转入 in, 份额 share, 损耗 loss, 新批次 new batch, 成本分摊方式 share cost by, 比较单位 compare in, 未比较 not compared.
 * Of quality: 质量 quality, 检验单 inspection, 检验 inspect, 检验方案 inspection plan, 检验项目 check, 待检 waiting, 待检验 to inspect and open, 合格 OK, 不合格 not OK,
 * 扣留单 hold, 扣留 hold and held, 处理决定 decision, 复判合格 good after all, 让步接收 use as is, 重新检验 inspect again, 冻结 block, 解冻 unblock, 此处可用 usable here,
 * 收货免检 received without inspection, 量具 measuring device, 质量投诉 complaint, 检验员 inspector, 质量主管 quality manager.
 */
export const REASONS = {
  purchase: '采购',
  returned_by_customer: '客户退货',
  made: '完工入库',
  brought_back: '领用退回',
  opening_stock: '期初库存',
  found: '账外发现',
  sale: '销售',
  returned_to_supplier: '退回供应商',
  used_in_making: '生产领用',
  own_use: '内部领用',
  sample: '样品',
  scrap: '报废',
  other: '其他',
};

/** The fields and sections that customers and suppliers have in common. */
export const PARTY = {
  fields: {
    code: { label: '编码' },
    name: { label: '名称' },
    tax_number: { label: '税号' },
    contact_person: { label: '联系人' },
    phone: { label: '电话' },
    email: { label: '邮箱' },
    billing_address: { label: '开票地址' },
    delivery_address: { label: '收货地址' },
    currency: { label: '币种', help: '三位字母代码，例如 CNY。' },
    active: { label: '启用' },
  },
  _sections: {
    company: { label: '公司' },
    contact: { label: '联系方式' },
    addresses: { label: '地址' },
  },
};

/** The message of `atMostFiveDecimals` in src/objects/quantity.ts. */
export const atMostFiveDecimals = (subject: string) => ({ message: `${subject}最多保留 5 位小数，请修改。` });
export const atMostTwoDecimals = (subject: string) => ({ message: `${subject}最多保留 2 位小数，请修改。` });

/** What Make What Is Missing answers, on a sales order and on a work order. */
export const MADE_FOR_LINES = {
  title: '生产工单草稿',
  description: '每张工单都写明为哪一行生产，做好后为那一行预留。请在“生产工单”中核对，然后下达。',
  acknowledge: '关闭',
  fields: { drafts: '未重复生产：这些草稿已经覆盖其余的货物', partly: '仅生产其余部分：这些草稿中已有一部分', bought: '也缺少，但没有使用中的物料清单', bought_in_part: '其中一部分已在这些草稿中', planned: '未生产：按需求计划，请查看“计划建议”的视图“生产建议”' },
  columns: { made: { order: '工单', item: '物料', quantity: '数量' } },
};
/** `DELETE_TICKED` of src/views/buttons-of-all.ts. */
export const DELETE_TICKED = { delete: { label: '删除', confirmText: '要删除 {{ count }} 条记录吗？' } };
