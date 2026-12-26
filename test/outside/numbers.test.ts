import { describe, expect, it } from 'vitest';
import { numbers } from '../making/work-orders/jobs';

type Row = Record<string, any>;
type Expected = [left_to_do: number, on_order: number, ready: number, sent: number, at_supplier: number, to_order: number, to_send: number, something_to_send: boolean, not_needed: number];

/**
 * *Words used here* of docs/stages/05/design.md: what an outside operation keeps, by the examples of part 5B. What documents have written so far goes in, as the example says it,
 * and `numbersOf` works out the rest. Documents that write *on order* and *sent* are other cards; the text that follows from them is the same for all.
 */
const operationOf = (of: Row, operation: Row) => ({ good_quantity: 0, scrapped_quantity: 0, reported: true, service: null, ...operation, ...of });
const coat = (on_order_quantity: number, sent_quantity = 0, good_quantity = 0, scrapped_quantity = 0) => ({ on_order_quantity, sent_quantity, good_quantity, scrapped_quantity });
/** The usual order: *Weld*, *Coat* at Bright Coating and *Pack*, with 3 TUBE for *Weld* and 2 HANGER by hand for *Coat*. `made` is what it was released with. */
const frames = ({ made = 20, weld = 12, coat: outside = coat(0), pack = {}, hangers = 0, ...order }: Row) => ({
  order: { id: 'O', status: 'released', first_released_at: '2026-12-01', quantity: made, to_make_quantity: made, bill_makes: 1, ...order },
  operations: [
    operationOf({ good_quantity: weld }, { id: 'weld', operation_number: 10 }),
    operationOf(outside, { id: 'coat', operation_number: 20, service: 'COATING' }),
    operationOf(pack, { id: 'pack', operation_number: 30 }),
  ],
  materials: [
    { id: 'tube', item: 'TUBE', operation: 'weld', how_taken: 'when_reported', base_quantity: 3, required_quantity: 3 * made, taken_quantity: 3 * weld },
    { id: 'hanger', item: 'HANGER', operation: 'coat', how_taken: 'by_hand', base_quantity: 2, required_quantity: 2 * made, issued_quantity: hangers },
  ],
});
/** EX-05-39: ten DRAWER are made outside altogether, from a BOARD each. The board names no operation. */
const drawers = (make: Row, boards: number) => ({
  order: { id: 'O', status: 'released', first_released_at: '2026-12-01', quantity: 10, to_make_quantity: 10, bill_makes: 1 },
  operations: [operationOf(make, { id: 'coat', operation_number: 10, service: 'DRAWER WORK' })],
  materials: [{ id: 'board', item: 'BOARD', operation: null, how_taken: 'by_hand', base_quantity: 1, required_quantity: 10, issued_quantity: boards }],
});
const NEVER = { first_released_at: null, status: 'draft', to_make_quantity: null, weld: 0 };

describe('What an outside operation keeps', () => {
  it.each<[string, Row, Expected]>([
    ['EX-05-31 released, nothing ordered', frames({}), [20, 0, 12, 0, 0, 20, 12, true, 0]],
    ['EX-05-31 after Confirm', frames({ coat: coat(20) }), [20, 20, 12, 0, 0, 0, 12, true, 0]],
    ['EX-05-31 after the issue', frames({ coat: coat(20, 12), hangers: 40 }), [20, 20, 12, 12, 12, 0, 0, false, 0]],
    ['EX-05-31 after the receipt: 2 HANGER for the one that is made again', frames({ coat: coat(10, 12, 10, 1), hangers: 40 }), [10, 10, 1, 12, 1, 0, 0, true, 0]],
    ['EX-05-32 the scrapped piece is paid', frames({ coat: coat(9, 12, 10, 1), hangers: 40 }), [10, 9, 1, 12, 1, 1, 0, true, 0]],
    ['EX-05-33 Weld has reported 9 more', frames({ weld: 21, coat: coat(10, 12, 10, 1), hangers: 40 }), [10, 10, 10, 12, 1, 0, 9, true, 0]],
    ['EX-05-34 received without sending', frames({ coat: coat(10, 10, 10) }), [10, 10, 2, 10, 0, 0, 2, true, 0]],
    ['EX-05-38 12 sent, 5 received, 7 back', frames({ coat: coat(15, 5, 5), hangers: 40 }), [15, 15, 7, 5, 0, 0, 7, true, 0]],
    ['EX-05-83 after the reversal', frames({ coat: coat(17, 5, 3), hangers: 40 }), [17, 17, 9, 5, 2, 0, 7, true, 0]],
    ['EX-05-84 at Oak Works, released again', frames({ coat: coat(0, 5, 5), hangers: 40 }), [15, 0, 7, 5, 0, 15, 7, true, 0]],
    ['EX-05-86 a draft that was never released', frames({ ...NEVER, coat: coat(20) }), [0, 20, 0, 0, 0, 0, 0, false, 0]],
    ['EX-05-89 reopened', frames({ status: 'draft', coat: coat(20) }), [0, 20, 0, 0, 0, 0, 0, false, 0]],
    ['EX-05-89 released with 15', frames({ made: 15, coat: coat(20) }), [15, 20, 12, 0, 0, 0, 12, true, 5]],
    ['EX-05-44 finished with one at the supplier', frames({ status: 'finished', coat: coat(10, 12, 10, 1), hangers: 40 }), [0, 10, 0, 12, 1, 0, 0, false, 10]],
    ['EX-05-44 and EX-05-96 c the purchase order closed', frames({ status: 'finished', coat: coat(0, 12, 10, 1), hangers: 40 }), [0, 0, 0, 12, 1, 0, 0, false, 0]],
    ['EX-05-39 Make of DRAWER, released: boards and no pieces', drawers(coat(0), 0), [10, 0, 10, 0, 0, 10, 0, true, 0]],
    ['EX-05-39 ordered, and the boards sent', drawers(coat(10), 10), [10, 10, 10, 0, 0, 0, 0, false, 0]],
    ['EX-05-95 Pack has scrapped one', frames({ coat: coat(10, 12, 10, 1), pack: { good_quantity: 9, scrapped_quantity: 1 }, hangers: 40 }), [11, 10, 1, 12, 1, 1, 0, true, 0]],
    ['EX-05-96 a reopened, with 15 typed', frames({ status: 'draft', quantity: 15, coat: coat(20) }), [0, 20, 0, 0, 0, 0, 0, false, 0]],
    ['EX-05-96 b never released, with 15', frames({ ...NEVER, quantity: 15, coat: coat(20) }), [0, 20, 0, 0, 0, 0, 0, false, 5]],
    ['EX-05-96 b never released, with 25', frames({ ...NEVER, quantity: 25, coat: coat(20) }), [0, 20, 0, 0, 0, 0, 0, false, 0]],
    ['EX-05-97 on order at two suppliers', frames({ coat: coat(30, 5, 5), hangers: 40 }), [15, 30, 7, 5, 0, 0, 7, true, 15]],
  ])('%s', (_, now, expected) => {
    const decimals = new Map(['TUBE', 'HANGER', 'BOARD'].map((item) => [item, 0]));
    const changed = numbers.numbersOf({ ...now, decimals } as never).operations.find(({ id }) => id === 'coat')!;
    const kept = { ...now.operations.find(({ id }: Row) => id === 'coat'), ...changed };
    expect([
      kept.left_to_do_quantity, kept.on_order_quantity, kept.ready_quantity, kept.sent_quantity, kept.at_supplier_quantity, kept.to_order_quantity, kept.to_send_quantity, kept.something_to_send,
      kept.not_needed_quantity,
    ]).toEqual(expected);
  });

  it.each<[string, Row]>([
    ['released', frames({ coat: coat(15, 5, 5) })],
    ['reopened', frames({ status: 'draft', coat: coat(15, 5, 5) })],
    ['never released', frames({ ...NEVER, coat: coat(15) })],
    ['finished', frames({ status: 'finished', coat: coat(15, 5, 5) })],
  ])('EX-05-116 done in the house by now: all that is on order is not needed, and nothing is to be ordered or sent (%s)', (_, now) => {
    const operations = now.operations.map((one: Row) => (one.id === 'coat' ? { ...one, service: null } : one));
    const changed = numbers.numbersOf({ ...now, operations, decimals: new Map([['TUBE', 0], ['HANGER', 0]]) } as never).operations.find(({ id }) => id === 'coat')!;
    expect(changed.not_needed_quantity).toBe(15);
    expect(Object.keys(changed)).not.toEqual(expect.arrayContaining(['to_order_quantity']));
    expect(Object.keys(changed)).not.toEqual(expect.arrayContaining(['to_send_quantity']));
  });

  it('an operation that is done here keeps none of it, so that a report writes no more than before', () => {
    const { operations } = numbers.numbersOf({ ...frames({ coat: coat(20) }), decimals: new Map([['TUBE', 0], ['HANGER', 0]]) } as never);
    for (const id of ['weld', 'pack']) expect(Object.keys(operations.find((one) => one.id === id)!).sort(), id).toEqual(['id', 'left_to_do_quantity', 'ready_quantity']);
  });
});
