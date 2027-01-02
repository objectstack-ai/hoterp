import { billActs, billsOfBothSides, paymentActs } from '../money/storyteller';
import { tellStories } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { correctActs, corrections, expectMet } from './story-acts';

tellStories('Random receipts, deliveries, bills and payments that are corrected agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...correctActs },
  trade: billsOfBothSides({ credits: true, payments: true, matching: true }),
  corrections,
  seeds: [52, 129], // in 52 the prices of an order changed since the bill, and in 129 every kind of document is corrected
  length: 200,
});
expectMet('erp_delivery', 'erp_purchase_receipt', 'erp_sales_bill', 'erp_purchase_bill', 'erp_customer_payment', 'erp_supplier_payment', 'open again');
