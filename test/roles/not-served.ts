/** The objects that the API does not serve, and why. To a caller they do not exist: 404. Every other object answers by the rights table. */
export const NOT_SERVED: Record<string, string> = {
  erp_maintenance_notice: 'Only actions, hooks and the maintenance check write it, and its flow reads it. People see the notice in the inbox.',
  erp_item_made_from: 'Only the job that works out costs writes and reads it. It says which items were used to make which others.',
  erp_job_turn: 'Only a job that one server does at a time writes and reads it. People read the runs of the job.',
  erp_check_notice: 'Only the check and its flow read and write it. People see the notice in the inbox.',
  erp_turn: 'Only closings and the rows of Approvals take their turn by it. It says nothing.',
  erp_low_stock_notice: 'Only the hourly check and its flow read and write it. People see the notice in the inbox.',
  erp_repair: 'Only the job that repairs lines after an update reads and writes it. People read the run of that job.',
};
