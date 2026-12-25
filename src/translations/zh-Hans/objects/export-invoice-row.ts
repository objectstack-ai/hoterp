import type { ObjectTranslationData } from '@objectstack/spec/system';

/** ⛔ Only for the screen: a file for QuickBooks Online has the English headings. */
export const erp_export_invoice_row: ObjectTranslationData = {
  label: 'QuickBooks Online 发票行',
  pluralLabel: 'QuickBooks Online 发票行',
  description: '按 QuickBooks Online 导入格式整理的客户账单。',
  fields: {
    name: { label: '名称' },
    accounting_export: { label: '财务导出' },
    export_file: { label: '导出文件' },
    file_number: { label: '文件' },
    row_number: { label: '行号' },
    invoice_no: { label: '发票号' },
    customer: { label: '客户' },
    invoice_date: { label: '发票日期' },
    due_date: { label: '到期日' },
    terms: { label: '付款条件' },
    memo: { label: '备注' },
    item: { label: '产品或服务' },
    item_description: { label: '说明' },
    item_quantity: { label: '数量' },
    item_rate: { label: '单价' },
    item_amount: { label: '金额' },
    item_tax_code: { label: '税码' },
    currency: { label: '币种' },
  },
  _views: { default: { label: '全部发票行' } },
};
