/** The jobs of which a random story says itself when they run. ⛔ Not in stories.config.ts, which the build loads. */
export const TOLD = ['erp_share_out_free_stock', 'erp_check_reorder_levels', 'erp_work_out_costs', 'erp_work_out_margins'];
/** The button that runs one of them. */
export const buttonOf = (job: string) => job.replace('erp_', 'erp_story_');
