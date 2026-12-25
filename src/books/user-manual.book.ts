import { defineBook } from '@objectstack/spec';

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
    { key: 'orders', label: 'Buying and Selling', order: 3, include: 'erp_orders_*' },
    { key: 'making', label: 'Production', order: 4, include: 'erp_making_*' },
    { key: 'money', label: 'Bills and Payments', order: 5, include: 'erp_money_*' },
    { key: 'planning', label: 'Planning', order: 6, include: 'erp_planning_*' },
    { key: 'maintenance', label: 'Equipment and Maintenance', order: 7, include: 'erp_maintenance_*' },
    { key: 'quality', label: 'Quality', order: 8, include: 'erp_quality_*' },
  ],
});
