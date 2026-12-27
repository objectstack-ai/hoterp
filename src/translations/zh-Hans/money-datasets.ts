import type { TranslationData } from '@objectstack/spec/system';

const CUSTOMER = { customer: { label: '客户', description: '属于哪个客户。' } };
const SUPPLIER = { supplier: { label: '供应商', description: '属于哪个供应商。' } };
const status = { label: '状态', description: '草稿、已过账、已冲销，或本身是冲销单。' };
const BILL = {
  status, kind: { label: '类型', description: '账单、贷项单、期初或外部已结。' }, bill_date: { label: '账单日期', description: '账单的日期。' },
};
const payment = (kinds: string) => ({ status, kind: { label: '类型', description: kinds }, payment_date: { label: '日期', description: '款项实际收付的日期。' } });
const OPEN = {
  kind: { label: '类型', description: '账单、贷项单、期初、收付款、定金或冲销单。' },
  due_date: { label: '到期日', description: '应当付款的日期。' },
  currency: { label: '币种', description: '款项的币种。' },
};
const EVERY_STATE = '账单和贷项单，包括所有状态。';

/** The Chinese of `src/datasets/money.dataset.ts`. */
export const moneyDatasets: TranslationData['datasets'] = {
  erp_sales_bill: { label: '客户账单', dimensions: { ...CUSTOMER, ...BILL }, measures: { sales_bills: { label: '客户账单', description: EVERY_STATE } } },
  erp_purchase_bill: { label: '供应商账单', dimensions: { ...SUPPLIER, ...BILL }, measures: { purchase_bills: { label: '供应商账单', description: EVERY_STATE } } },
  erp_customer_payment: {
    label: '收款单',
    dimensions: { ...CUSTOMER, ...payment('收款，或退款给客户。') },
    measures: { customer_payments: { label: '收款单', description: '向客户收取和退给客户的款项，包括所有状态。' } },
  },
  erp_supplier_payment: {
    label: '付款单',
    dimensions: { ...SUPPLIER, ...payment('付款，或供应商退款。') },
    measures: { supplier_payments: { label: '付款单', description: '付给供应商和供应商退回的款项，包括所有状态。' } },
  },
  erp_item_cost: { label: '物料成本', dimensions: { item: { label: '物料', description: '成本所属的物料。' } }, measures: { item_costs: { label: '物料数', description: '有过出入库的物料。' } } },
  erp_cost_entry_line: { label: '成本单明细', dimensions: { item: { label: '物料', description: '附加了成本的货物。' } }, measures: { cost_lines: { label: '行数', description: '成本单的明细行，包括所有状态。' } } },
  erp_purchase_bill_line: { label: '供应商账单明细', dimensions: { item: { label: '物料', description: '开票的物料。没有物料的费用（如运费）为空。' } }, measures: { purchase_bill_lines: { label: '行数', description: '账单和贷项单的明细行，包括所有状态。' } } },
  erp_value_ledger: {
    label: '成本台账',
    dimensions: {
      item: { label: '物料', description: '价值所属的物料。' },
      item_code: { label: '物料编码', description: '物料的编码。' },
      value_date: { label: '日期', description: '金额从哪一天起计入。' },
      kind: { label: '类型', description: '价格、附加成本或平均成本。' },
    },
    measures: { value: { label: '价值', description: '按成本计算，入库减去出库。截至某一天的合计，就是当天结束时库存的价值。' } },
  },
  erp_sales_margin: {
    label: '毛利',
    dimensions: {
      customer: { label: '客户', description: '账单开给哪个客户。' },
      item: { label: '物料', description: '开票的物料。没有物料的费用（如运费）为空。' },
      item_code: { label: '物料编码', description: '开票物料的编码。' },
      item_group: { label: '物料组', description: '物料所属的物料组。' },
      month: { label: '月份', description: '账单、贷项单或冲销单日期所在的月份。' },
      margin_date: { label: '日期', description: '账单、贷项单或冲销单的日期。' },
    },
    measures: {
      amount: { label: '金额', description: '开票金额减去贷记金额，不含税，按公司本位币。' },
      cost: { label: '成本', description: '货物的成本。' },
      margin: { label: '毛利', description: '金额减去成本。' },
      left_out: { label: '未计入行数', description: '缺少成本的明细，不计入各项金额。' },
    },
  },
  erp_receivable: {
    label: '应收款',
    dimensions: { ...CUSTOMER, ...OPEN },
    measures: { receivables: { label: '应收款', description: '客户欠我们或我们欠客户的款项，每张账单、贷项单和收款各一条。' } },
  },
  erp_payable: {
    label: '应付款',
    dimensions: { ...SUPPLIER, ...OPEN },
    measures: { payables: { label: '应付款', description: '我们欠供应商或供应商欠我们的款项，每张账单、贷项单和付款各一条。' } },
  },
  erp_goods_without_order: {
    label: '无订单的货物',
    dimensions: {
      customer: { label: '客户', description: '货物给了谁。出入库单没有写明客户时为空。' }, supplier: { label: '供应商', description: '货物来自谁。出入库单没有写明供应商时为空。' }, item: { label: '物料', description: '出库或入库的物料。' },
    },
    measures: { lines_without_order: { label: '行数', description: '出入库单的明细行。' } },
  },
  erp_reserved_on_hold: {
    label: '为冻结客户预留的货物',
    dimensions: {
      ...CUSTOMER, sales_order: { label: '订单', description: '占用预留的订单。' }, item: { label: '物料', description: '预留的物料。' }, warehouse: { label: '仓库', description: '在哪个仓库预留。' },
      base_unit: { label: '单位', description: '物料的基本单位。' }, on_hold: { label: '冻结', description: '客户是否已被冻结。' }, approved_at: { label: '信用批准时间', description: '财务主管还没有批准这张订单时为空。' },
    },
    measures: { lines_on_hold: { label: '订单行', description: '订单的明细行。' }, reserved: { label: '已预留', description: '预留的数量，按物料的基本单位。' } },
  },
};
