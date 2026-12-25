import { OrderOutsideWork } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

/** What *Order Outside Work* says. **Card 7 of stage 5 owns this file.** */
export const orderOutsideWork = {
  label: '订购外协',
  description: '按供应商生成采购订单草稿，数量为剩余而又没有订购的部分。',
  refusals: refusalsOf(OrderOutsideWork),
};
