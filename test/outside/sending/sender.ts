import type { Role } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import { answered, issueRoom, type IssueLineOf } from '../../making/issues/issues';
import { ordering } from '../ordering';
import { receiving } from '../receiving';
import { openShop, runShop } from '../shop';

type Row = Record<string, any>;
type By = Role | User;
type Shop = Awaited<ReturnType<typeof openShop>> | Awaited<ReturnType<typeof runShop>>;
/** A document with pieces: "a return for *Coat* brings back 10 HANGER and 8 pieces" is `{ kind: 'return', pieces: 8, lines: [{ item: 'HANGER', quantity: 10 }] }`. */
interface Pieces { kind?: 'issue' | 'return'; pieces?: number | null; at?: number; lines?: IssueLineOf[]; date?: string }

/** What goes to a supplier and comes back as it went, as the examples of part 5B write it. 20 is *Coat*. */
export const sender = (shop: Shop) => {
  const { confirmedPurchase } = ordering(shop);
  const { draftReceipt, postReceipt, reverseReceipt } = receiving(shop);
  const issues = issueRoom(shop as Parameters<typeof issueRoom>[0]);
  const saved = async (order: string, { kind = 'issue', pieces, at = 20, date }: Pieces, by: By): Promise<Answer> =>
    shop.call(by, 'POST', '/data/erp_material_issue', {
      work_order: order, kind, warehouse: shop.idOf('MAIN'), work_order_operation: (await shop.operation(order, at)).id, ...(pieces === undefined ? {} : { pieces_quantity: pieces }),
      ...(date ? { issue_date: date } : {}),
    });
  const sending = {
    issues,
    saved: (order: string, document: Pieces, by: By = 'clerk') => saved(order, document, by),
    /** Saves a draft with pieces. Answers its id. */
    async draft(order: string, document: Pieces, by: By = 'clerk'): Promise<string> {
      const { id } = await shop.good(saved(order, document, by)).then((data) => data.record ?? data);
      for (const line of document.lines ?? []) await shop.good(issues.addIssueLine(id, line, by));
      return id;
    },
    /** Saves it and posts it: the answer of Post, with the id of the document. */
    async move(order: string, document: Pieces, by: By = 'clerk'): Promise<Row> {
      const id = await sending.draft(order, document, by);
      return { ...(await issues.post(id, by)), document: id };
    },
    send: async (order: string, at = 20, by: By = 'clerk'): Promise<Row> => answered(shop.press('erp_work_order_operation', 'erp_send_outside_work', (await shop.operation(order, at)).id, by)),
    /** Send, and all its drafts posted. */
    async sent(order: string, at = 20): Promise<Row[]> {
      const { code, message } = await sending.send(order, at);
      if (code) throw new Error(message);
      const drafts = await issues.drafts(order);
      for (const { id } of drafts) {
        const answer = await issues.post(id);
        if (answer.code) throw new Error(answer.message);
      }
      return shop.rows('erp_material_issue', { work_order: order });
    },
    /** A draft receipt of *Coat*, on a purchase order of its own. */
    async arrived(order: string, good: number, scrapped = 0): Promise<string> {
      const { lines: [line] } = await sending.ordered(order, good || scrapped);
      return (await draftReceipt([{ for: line!, good, scrapped }])).id;
    },
    /** "Receive 10 + 1" for *Coat*. Answers the id of the receipt. */
    async received(order: string, good: number, scrapped = 0): Promise<string> {
      const receipt = await sending.arrived(order, good, scrapped);
      await shop.good(postReceipt(receipt));
      return receipt;
    },
    postReceipt,
    reverseReceipt,
    reverseReport: (report: string): Promise<Answer> => shop.press('erp_production_report', 'erp_reverse_production_report', report, 'production', {}),
    /** The report of an operation that is in force. */
    reportOf: async (order: string, at: number): Promise<string> => {
      const { id } = await shop.operation(order, at);
      return (await shop.rows('erp_production_report', { operation: id })).find(({ status }) => status === 'posted')!.id;
    },
    /** Of an outside operation: sent, at the supplier, ready, left to do, to send. */
    async numbers(order: string, at = 20) {
      const row = await shop.operation(order, at);
      return ['sent', 'at_supplier', 'ready', 'left_to_do', 'to_send'].map((field) => Number(row[`${field}_quantity`] ?? 0));
    },
    /** A confirmed purchase order for *Coat*. */
    ordered: (order: string, quantity: number) => confirmedPurchase('Bright Coating', [{ for: [order], quantity }]),
    since: async (order: string, at = 20) => (await shop.operation(order, at)).at_supplier_since?.slice(0, 10) ?? null,
    materialsOut: async (order: string, at = 20): Promise<string | null> => (await shop.operation(order, at)).materials_out ?? null,
  };
  return sending;
};

const withSender = <Room extends Shop>(shop: Room) => ({ ...shop, receiveGoods: shop.receive, ...sender(shop) });
export const openSender = async (...app: Parameters<typeof openShop>) => withSender(await openShop(...app));
export const runSender = async (...app: Parameters<typeof runShop>) => withSender(await runShop(...app));
