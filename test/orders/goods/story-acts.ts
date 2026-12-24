import { PostDelivery, PostReceipt } from '../../../src/actions/post-goods.action';
import { ReverseDelivery, ReverseReceipt } from '../../../src/actions/reverse-goods.action';
import { FillInDeliveryBatches } from '../../../src/actions/fill-in-delivery-batches.action';
import { refusedWith, type Acts } from '../../movements/storyteller';
import { DOCUMENTS, documentOf, know } from '../storyteller';

const codes = (...actions: { refusals?: object }[]) => [...actions.flatMap(({ refusals }) => Object.keys(refusals!)), 'PERMISSION_DENIED'];

/** Post, Reverse and Fill in Batches of receipts and deliveries, as the steps of a random story. */
export const goodsActs: Acts = {
  async 'post document'({ document, by }, { room }) {
    const { id, side } = documentOf(document);
    const { object, post } = DOCUMENTS[side];
    return refusedWith(await room.call(by as 'clerk', 'POST', `/actions/${object}/${post}/${id}`, { params: {} }), codes(PostDelivery, PostReceipt));
  },
  async 'reverse document'({ document, as, date, by }, stage) {
    const { id, side } = documentOf(document);
    const { object, reverse, date: dated } = DOCUMENTS[side];
    const answer = await stage.room.call(by as 'manager', 'POST', `/actions/${object}/${reverse}/${id}`, { params: { [dated]: date } });
    if (answer.ok) know(stage, as, side, answer.data.id);
    return refusedWith(answer, codes(ReverseDelivery, ReverseReceipt));
  },
  async 'fill delivery'({ document, by }, { room }) {
    const answer = await room.call(by as 'clerk', 'POST', `/actions/erp_delivery/erp_fill_in_delivery_batches/${documentOf(document).id}`, { params: {} });
    return refusedWith(answer, codes(FillInDeliveryBatches));
  },
};
