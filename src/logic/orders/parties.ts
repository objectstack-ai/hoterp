import { isByPerson, rowsOf, type LineHook, type Row } from '../context.js';
import type { PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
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
 *
 * PLATFORM-GAP objectstack-ai/objectstack#45099: a body is not told the currency of its organization, so this reads the setting. ⚠ It does not see a currency that the environment variable OS_LOCALIZATION_CURRENCY sets.
 */
export const isEmpty = (value: unknown) => value == null || (typeof value === 'string' && !value.trim());

export const partyOnOrder = async (ctx: LineHook, before: any, { object }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => {
  if (!takesFromParty(ctx)) return undefined;
  const { next, party } = await documentAndParty(ctx, before, object === 'erp_sales_order' ? 'customer' : 'supplier');
  currencyStaysWithLines(ctx, before, next, party);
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
 * Rule 94 of docs/stages/03/design.md, for orders, bills and payments, before an empty currency is filled in: a form fills in the currency of the customer or supplier that is chosen, also on a
 * document that has lines, and also when the one that was there is chosen again. Its lines keep their prices, so it keeps its currency. Any other currency is left as it is, and is refused from the
 * first line on, also when that was deleted again: of a bill in `billSaved`, of an order and a payment by the platform.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#45719: `lookupAutofill` has no condition, so the form shows the other currency until the document is saved.
 */
export const currencyStaysWithLines = (ctx: LineHook, before: any, next: any, party: Row | null) => {
  if (before && before.last_line_number > 0 && party && next.currency !== before.currency && (next.currency || null) === (party.currency || null))
    ctx.input.currency = next.currency = before.currency;
};

const currencyOf = async (ctx: LineHook, party: Row) => {
  const organization_id = ctx.user?.organizationId ?? ctx.session?.organizationId;
  const setting = isEmpty(party.currency) && (await rowsOf(ctx, 'sys_setting').findOne({
    where: { namespace: 'localization', key: 'currency', scope: 'tenant', ...(organization_id ? { organization_id } : {}) },
  }));
  const currency = setting ? setting.value : party.currency;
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
