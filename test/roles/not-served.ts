/** The objects that the API does not serve, and why. To a caller they do not exist: 404. Every other object answers by the rights table. */
export const NOT_SERVED: Record<string, string> = {
  erp_reserved_beyond_notice: 'Only the hourly check and its flow read and write it. People see the notice in the inbox.',
  erp_maintenance_notice: 'Only actions, hooks and the maintenance check write it, and its flow reads it. People see the notice in the inbox.',
  erp_low_stock_notice: 'Only the hourly check and its flow read and write it. People see the notice in the inbox.',
};
