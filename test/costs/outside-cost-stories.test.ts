import { productCostStory, workshopWithSuppliers } from '../oracle/product-cost-story';
import { tellMakingStories } from '../making/issues/storyteller';
import { billActs, billsOfBothSides, paymentActs } from '../money/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs } from '../orders/storyteller';
import { costActs, costs, inCosts } from './story-acts';

const trade = inCosts(billsOfBothSides({ credits: true }));

tellMakingStories('What outside work costs, billed, credited, settled outside and reversed, agrees with the second calculation', {
  making: ['issues', 'material returns', 'reports'],
  acts: { ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...costActs },
  trade: {
    ...trade,
    /** A receipt of outside work and its report name each other, so neither can be deleted before the other. */
    async empty(room) {
      const engine = room.stack.kernel.getService<any>('objectql');
      const system = { context: { isSystem: true } };
      for (const { id, receipt_line } of await room.rows('erp_production_report')) if (receipt_line) await engine.update('erp_production_report', { id, receipt_line: null }, system);
      for (const { id, production_report } of await room.rows('erp_purchase_receipt_line')) if (production_report) await engine.update('erp_purchase_receipt_line', { id, production_report: null }, system);
      await trade.empty?.(room);
    },
  },
  costs: costs({}, true),
  productCosts: true,
  outsideCosts: true,
  tale: { steps: ({ seed, today }) => productCostStory({ seed, today, conversions: false, outside: true }), world: workshopWithSuppliers },
  // Bills, credits and differences of outside work with receipts that are reversed (6, 9, 101, 106), orders that are opened again (9, 101, 103), and closed accounts (9, 103).
  // 4007: an order uses more of its own product than others had made, on a day on which a report of theirs is reversed.
  seeds: [6, 9, 101, 103, 106, 4007],
  length: 0,
});
