import { SendOutsideWork } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

/** What *Send* says. */
export const sendOutsideWork = {
  label: '发出',
  description: '为 {{ record.name }} 生成领料单草稿，包括供应商需要的用料和可以发出的工件。',
  successMessage: '已生成领料单草稿：{{ result.issues }}。货物离开时请过账。',
  outcomeMessages: {
    partly: '已生成领料单草稿：{{ result.issues }}。以下数量没有库存、已被预留，或已列在其他草稿中：{{ result.missing }}。',
    partly_and_aside: '已生成领料单草稿：{{ result.issues }}。还缺这些数量：{{ result.missing }}。以下货物待检、已扣留或批次已冻结，目前不能使用：{{ result.aside }}。',
  },
  refusals: refusalsOf(SendOutsideWork),
};
