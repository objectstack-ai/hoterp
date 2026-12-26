import { countingActs } from '../counts/acts';
import { billActs, billsToCustomers } from '../money/storyteller';
import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { closing, costActs, costs } from './story-acts';

const bills = billsToCustomers();
tellStories('What bills to customers earn in random stories agrees with the second calculation, line by line', {
  kinds: { count: true, reversal: true },
  acts: { reverse, ...countingActs, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...costActs },
  trade: {
    ...bills,
    follow: closing,
    async empty(room) {
      await room.stack.kernel.getService<any>('objectql').delete('erp_sales_margin', { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
      await bills.empty!(room);
    },
  },
  costs: costs({}, true),
  seeds: [1, 2],
  length: 250,
});
