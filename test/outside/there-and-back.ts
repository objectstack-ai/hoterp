import { ordering } from './ordering';
import { receiving } from './receiving';
import { sender } from './sending/sender';
import { openShop } from './shop';

const SUPPLIERS = ['Bright Coating', 'Oak Works'];

/** The shop in this process, on an empty database, with ordering, sending and receiving. */
export const openThereAndBack = async (...app: Parameters<typeof openShop>) => {
  const shop = await openShop(...app);
  const room = { ...shop, ...ordering(shop), ...receiving(shop), sending: sender(shop) };
  return {
    ...room,
    /** "12 sent": an issue with pieces alone, or a return where it is below zero. */
    async sent(work: string, pieces: number) {
      const { code, message } = await room.sending.move(work, pieces < 0 ? { kind: 'return', pieces: -pieces } : { pieces });
      if (code) throw new Error(message);
    },
    /** "Receive 10 + 1" for an order line. Answers the receipt, and what takes it back. */
    async received(id: string, good: number, scrapped = 0) {
      const [{ supplier }] = await room.rows('erp_purchase_order', { id: (await room.line(id)).purchase_order }) as [Record<string, any>];
      const from = SUPPLIERS.find((name) => room.idOf(name) === supplier)!;
      const receipt = await room.receiveWork([{ for: id, good, scrapped }], { from });
      return { ...receipt, back: () => room.reverseReceipt(receipt.id) };
    },
  };
};
export type ThereAndBack = Awaited<ReturnType<typeof openThereAndBack>>;
