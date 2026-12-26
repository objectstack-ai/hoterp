import type { ObjectTranslationData } from '@objectstack/spec/system';

/** The columns of the file keep the English headings, which are those that QuickBooks Online knows: ⛔ the platform writes a heading in the language of the browser. */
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
    invoice_no: { label: '*InvoiceNo' },
    customer: { label: '*Customer' },
    invoice_date: { label: '*InvoiceDate' },
    due_date: { label: '*DueDate' },
    terms: { label: 'Terms' },
    memo: { label: 'Memo' },
    item: { label: 'Item(Product/Service)' },
    item_description: { label: 'ItemDescription' },
    item_quantity: { label: 'ItemQuantity' },
    item_rate: { label: 'ItemRate' },
    item_amount: { label: '*ItemAmount' },
    item_tax_code: { label: 'ItemTaxCode' },
    currency: { label: 'Currency' },
  },
  _views: { default: { label: '全部发票行' } },
};
