import { defineBook } from '@objectstack/spec';

// The product owner agreed to this outline on 2026-12-25 (「按建议全部调整」, 「把采购和销售分成两章」): Basics, then Going Live and Master Data,
// then one chapter for each kind of work, purchasing and sales apart. A new stage adds pages to its chapter, or a chapter of its own.
// ⛔ Moving a chapter is asked first.
export const UserManual = defineBook({
  name: 'erp_user_manual',
  label: 'HotERP User Manual',
  description: 'How a company keeps its stock, buys, sells, makes goods, plans, bills and is paid, inspects goods and maintains its machines with HotERP.',
  icon: 'book-open',
  order: 1,
  groups: [
    { key: 'basics', label: 'Basics', order: 0, include: 'erp_basics_*' },
    { key: 'setup', label: 'Going Live and Master Data', order: 1, include: 'erp_setup_*' },
    { key: 'stock', label: 'Stock', order: 2, include: 'erp_stock_*' },
    { key: 'purchasing', label: 'Purchasing', order: 3, include: 'erp_purchasing_*' },
    { key: 'sales', label: 'Sales', order: 4, include: 'erp_sales_*' },
    { key: 'making', label: 'Production', order: 5, include: 'erp_making_*' },
    { key: 'money', label: 'Bills and Payments', order: 6, include: 'erp_money_*' },
    { key: 'planning', label: 'Planning', order: 7, include: 'erp_planning_*' },
    { key: 'maintenance', label: 'Equipment and Maintenance', order: 8, include: 'erp_maintenance_*' },
    { key: 'quality', label: 'Quality', order: 9, include: 'erp_quality_*' },
  ],
});
