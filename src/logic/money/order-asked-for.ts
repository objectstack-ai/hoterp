/** The order that its page asks for, in an object that works something out for it (`erp_late_customer`, `erp_order_deposit`). */
export const orderAskedFor = (where: unknown): string | undefined => {
  if (!where || typeof where !== 'object') return undefined;
  const { sales_order, $and } = where as { sales_order?: unknown; $and?: unknown[] };
  const id = (sales_order as { $eq?: unknown } | undefined)?.$eq ?? sales_order;
  return typeof id === 'string' ? id : ($and ?? []).map(orderAskedFor).find(Boolean);
};
