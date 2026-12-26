import { receivedOutcomes } from '../../../outside/receiving.js';

/** What Post of a receipt says of its reports, by outcome: `RECEIVED_OUTCOMES` of src/outside/receiving.ts in Chinese. **Card 9 of stage 5 owns this file.** */
export const RECEIVED_OUTCOMES: Record<string, string> = receivedOutcomes({
  reported: '{{ record.receipt_number }} 已过账，其中的外协工序已报工：{{ result.reports }}。',
  expiry: '以下批次的到期日已按实际生产日期重新计算：{{ result.batches }}。',
  to_inspect: '其中 {{ result.to_inspect }} 行的货物要先检验，检验完成前谁都不能使用。',
  count_again: '它变动的货物可能已经算在某次盘点里，请重新盘点：{{ result.count_again }}。',
}, '');
