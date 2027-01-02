import { expect, it } from 'vitest';
import { MONTH_FIELDS, MONTH_TEXTS } from '../../src/money/closing';
import { zhHans } from '../../src/translations/zh-Hans.translation';

// hoterp#857: a figure can be right and stand beside the wrong name. Every name of *Month in Figures* stands here once more, read against what rule 89 of
// docs/stages/03/design.md says of the figure, so that two names that change places are noticed. ⛔ Whoever changes one here reads that rule first.

const SAYS: Record<string, [english: string, chinese: string]> = {
  start: ['Stock at the start', '期初库存价值'],
  bought: ['Bought', '采购'],
  sent_back: ['Sent back to suppliers', '退回供应商'],
  sold: ['Sold, less what came back', '销售，已扣除退货'],
  own_use: ['Own use', '领用'],
  samples: ['Samples', '样品'],
  scrap: ['Scrap', '报废'],
  opening_stock: ['Opening stock', '期初库存录入'],
  brought_back: ['Brought back', '领用退回'],
  counts: ['Found and missing in counts', '盘点差异'],
  production: ['Made, less what was used in making', '完工入库，已扣除生产用料'],
  conversions: ['What came in from conversions, less what went out', '转换转入，已扣除转出'], // rule 371 of docs/stages/07/design.md
  added_cost: ['Freight, duty and other cost added', '追加的运费、关税等成本'],
  other: ['Other', '其他'],
  end: ['Stock at the end', '期末库存价值'],
  received_not_billed: ['Received, not billed', '已收货未开账单'],
  billed_not_here: ['Billed, not here', '已开账单未到货'],
  // Rule 293 of docs/stages/05/design.md: pieces that came back from a supplier, and what a supplier billed before they did.
  outside_work_not_billed: ['Outside work received, not billed', '外协已收回未开账单'],
  outside_work_not_received: ['Outside work billed, not received', '外协已开账单未收回'],
  delivered_not_billed_at_cost: ['Delivered, not billed, at cost', '已发货未开账单，按成本'],
  came_back_still_billed: ['Came back, still billed, at cost', '已退回未冲减，按成本'],
  delivered_not_billed_at_price: ['Delivered, not billed, at price', '已发货未开账单，按价格'],
  billed: ['Billed, less credits', '已开账单，已扣除贷项单'],
  credited: ['Credited', '贷项单'],
  credited_for_goods: ['Credited for goods', '其中货物的退账'],
  opening: ['Open at the change to HotERP', '期初账单'],
  settled_outside: ['Cost of goods and outside work settled outside', '外部已结的货物和外协成本'], // rule 293 of docs/stages/05/design.md
  // Why something was written off, rule 64.
  early_payment_discount: ['Early Payment Discount', '提前付款折扣'],
  bank_charge: ['Bank Charge', '银行手续费'],
  withheld_tax: ['Withheld Tax', '代扣税款'],
  small_difference: ['Small Difference', '小额差异'],
  will_not_be_paid: ['Will Not Be Paid', '不再收付'],
};

const WHAT: [string, string] = ['What', '项目'];
const CURRENCY: [string, string] = ['Currency', '币种'];
const SIDES: Record<string, [string, string]> = { customers: ['Customers', '客户'], suppliers: ['Suppliers', '供应商'] };
const AMOUNTS = { what: WHAT, amount: ['Amount', '金额'] as [string, string] };
const TABLES: Record<string, { name: [string, string]; columns: Record<string, [string, string]> }> = {
  stock: { name: ['Stock Value', '库存价值'], columns: AMOUNTS },
  goods: { name: ['Goods without a Bill, and Bills without Goods', '未开账单的货物，未到货的账单'], columns: AMOUNTS },
  billed: { name: ['Billed, without Tax', '已开账单，不含税'], columns: { what: WHAT, ...SIDES } },
  taxes: { name: ['Tax', '税额'], columns: { tax: ['Tax Rate', '税率'], ...SIDES } },
  money: { name: ['Money', '收付款'], columns: { account: ['Money Account', '资金账户'], currency: CURRENCY, received: ['Received', '收款'], paid: ['Paid', '付款'] } },
  written_off: { name: ['Written Off', '冲减'], columns: { reason: ['Why', '原因'], currency: CURRENCY, ...SIDES } },
  open: {
    name: ['Open at the End', '期末未结'],
    columns: {
      currency: CURRENCY, customers: ['Customers Owe', '客户欠款'], customers_deposits: ["Customers' Deposits", '客户定金'], suppliers: ['Owed to Suppliers', '欠供应商'],
      suppliers_deposits: ['Deposits Paid to Suppliers', '付给供应商的定金'],
    },
  },
};
/** Sentences about the period, not names of figures. */
const SENTENCES = ['period', 'from_the_beginning', 'start_differs', 'counts_no_more'];

const windows = zhHans.objects!.erp_accounts_closing!._actions! as unknown as Record<string, { texts: Record<string, { message: string }>; resultDialog: { fields: Record<string, string>; columns: Record<string, Record<string, string>> } }>;

it('every figure of the month has its own name, in English and in Chinese', () => {
  const figures = Object.keys(MONTH_TEXTS).filter((key) => !SENTENCES.includes(key));
  expect(figures.sort()).toEqual(Object.keys(SAYS).sort());
  for (const window of ['erp_running_month', 'erp_month_of_closing'])
    for (const [key, says] of Object.entries(SAYS)) expect([MONTH_TEXTS[key as keyof typeof MONTH_TEXTS].message, windows[window].texts[key].message], `${window} ${key}`).toEqual(says);
});

it('every table of the month and every column has its own name, in English and in Chinese', () => {
  const tables = MONTH_FIELDS.filter((field) => 'columns' in field) as { path: string; label: string; columns: { path: string; label: string }[] }[];
  expect(tables.map(({ path }) => path)).toEqual(Object.keys(TABLES));
  for (const window of ['erp_running_month', 'erp_month_of_closing']) {
    const { fields, columns } = windows[window].resultDialog;
    const shown = tables.map((table) => [table.path, {
      name: [table.label, fields[table.path]], columns: Object.fromEntries(table.columns.map(({ path, label }) => [path, [label, columns[table.path][path]]])),
    }]);
    expect(Object.fromEntries(shown), window).toEqual(TABLES);
  }
});
