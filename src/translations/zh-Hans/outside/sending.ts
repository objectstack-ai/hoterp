import { SendOutsideWork } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

/** What *Send* says. **Card 8 of stage 5 owns this file.** */
export const sendOutsideWork = {
  label: '发出',
  description: '为 {{ record.name }} 生成领料单草稿，包括供应商需要的用料和可以发出的工件。',
  refusals: refusalsOf(SendOutsideWork),
};
