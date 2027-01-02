import { isByPerson, rowsOf, type LineHook, type Row } from '../context.js';
import type { PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import { companyCurrency, organizationOf } from '../exchange-rates.js';
import { addressLines } from './addresses.js';

/**
 * For the hook of an order, on insert and update, after `draftOnly` and before `keptOnOrder`: what comes from the customer or the supplier. A new order gets it
 * whoever makes it, so what an action gives it stays. Later only what a person saves counts, and an action's write is left as it is.
 *
 * - **Currency**, when it is empty: that of the customer or supplier, or the organization's when they have none. An order without any is refused: neither
 *   its prices nor the decimals of its amounts could be told. The form fills it in when the customer or supplier is chosen: `lookupAutofill` of the order. With lines it stays: `currencyStaysWithLines`.
 * - **Delivery address** of a sales order, a text: name, address, contact person and phone of *Deliver To* (`customer_address`), or of the customer. It is
 *   filled when it is empty, and again when the customer or *Deliver To* changes and no new text comes with that. Only the text counts afterwards. A text
 *   that comes along unchanged is not a new one: a form may send every field.
 * - ***Deliver To*** is emptied when the customer changes, unless one of the new customer comes with it. One of another customer is refused.
 */
export const isEmpty = (value: unknown) => value == null || (typeof value === 'string' && !value.trim());

export const partyOnOrder = async (ctx: LineHook, before: any, { object }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => {
  if (!takesFromParty(ctx)) return undefined;
  const { next, party } = await documentAndParty(ctx, before, object === 'erp_sales_order' ? 'customer' : 'supplier');
  await currencyStaysWithLines(ctx, before, next, party, object);
  if (party && isEmpty(next.currency)) next.currency = ctx.input.currency = await currencyOf(ctx, party);
  return party && { before, next, party };
};

/** Whether a document takes anything from its customer or supplier: not when it is deleted, or when an action changes it. */
export const takesFromParty = (ctx: LineHook) => ctx.event === 'beforeInsert' || (ctx.event === 'beforeUpdate' && isByPerson(ctx));
/** The document as it will be, and its customer or supplier. The platform refuses a document without one, or of one that does not exist. */
export const documentAndParty = async (ctx: LineHook, before: any, kind: 'customer' | 'supplier') => {
  const next = { ...before, ...ctx.input };
  const party = isEmpty(next[kind]) ? null : ((await rowsOf(ctx, `erp_${kind}`).findOne({ where: { id: next[kind] } })) as Row | null);
  return { next, party };
};

/**
 * Rule 94 of docs/stages/03/design.md, for orders, bills and payments, before an empty currency is filled in: an import or a program may send the currency of the customer or supplier along, also for a
 * document that has lines, and is not stopped for it. The form keeps the currency by itself: `CURRENCY_STAYS` in src/objects/order-lines.ts. Its lines keep their prices, so it keeps its currency. Any other currency is left as it is, and is refused from the
 * first line on, also when that was deleted again: of a bill in `billSaved`, of an order and a payment by the platform.
 *
 * `document`, for an order and a payment: there a deleted line counts only until it is gone from the recycle bin. An order that was confirmed once keeps its currency for good (`keptOnOrder`), and so does a bill,
 * which has none given.
 */
export const currencyStaysWithLines = async (ctx: LineHook, before: any, next: any, party: Row | null, document?: string) => {
  if (before && before.last_line_number > 0 && party && next.currency !== before.currency && (next.currency || null) === (party.currency || null) && (!document || before.first_confirmed_at || (await hasLineOrDeleted(ctx, before, document))))
    ctx.input.currency = next.currency = before.currency;
};
/** `last_line_number` never falls, so it cannot say this. ⛔ Only for a change of the currency, which is rare: of the recycle bin every line that was deleted since the document was made is read, as the platform does before it lets a currency change. */
const hasLineOrDeleted = async (ctx: LineHook, { id, created_at }: Row, document: string) => {
  const [line, link] = [`${document}_line`, document.slice('erp_'.length)];
  if (await rowsOf(ctx, line).findOne({ where: { [link]: id }, fields: ['id'] })) return true;
  for (let last = ''; ; ) {
    const deleted = await ctx.api.object('sys_recycle_bin').find({ where: { object_name: line, deleted_at: { $gte: created_at }, id: { $gt: last } }, fields: ['id', 'snapshot'], orderBy: [{ field: 'id', order: 'asc' }], limit: 500 });
    if (deleted.some(({ snapshot }) => (typeof snapshot === 'string' ? JSON.parse(snapshot) : snapshot).rows.some(({ object, values }: { object: string; values: Record<string, unknown> }) => object === line && values[link] === id))) return true;
    if (deleted.length < 500) return false;
    last = deleted[deleted.length - 1].id;
  }
};

/** The currency of a document that was saved without one. */
export const currencyOf = async (ctx: LineHook, party: Row) => {
  const currency = isEmpty(party.currency) ? await companyCurrency(ctx, organizationOf(ctx)) : party.currency;
  if (isEmpty(currency)) throw { code: 'CURRENCY_MISSING', params: { party: party.code } };
  return currency;
};

/** After it, on a sales order: the address. */
export const addressOnOrder = async (ctx: LineHook, { before, next, party: customer }: NonNullable<Awaited<ReturnType<typeof partyOnOrder>>>) => {
  const otherCustomer = before && next.customer !== before.customer;
  let place = isEmpty(next.customer_address) ? null : await ctx.api.object('erp_customer_address').findOne({ where: { id: next.customer_address } });
  if (place && place.customer !== customer.id) {
    if (!otherCustomer || next.customer_address !== before.customer_address) throw { code: 'ADDRESS_OF_ANOTHER', params: { address: place.name, customer: customer.code } };
    ctx.input.customer_address = next.customer_address = place = null;
  }
  const sameText = before && next.delivery_address === before.delivery_address;
  const otherPlace = before && (otherCustomer || (next.customer_address || null) !== (before.customer_address || null));
  if (!isEmpty(next.delivery_address) && !(otherPlace && sameText)) return;
  const { name, contact_person, phone } = place || customer;
  const lines = addressLines(place ? place.address : customer.delivery_address || customer.billing_address);
  // Without a place to go to, a name and a phone number are no address.
  const text = lines.length ? [name, ...lines, contact_person, phone].filter(Boolean).join('\n').slice(0, 1000) : null;
  if (text !== (next.delivery_address ?? null)) ctx.input.delivery_address = text;
};
