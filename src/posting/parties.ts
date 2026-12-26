import { ADDRESS_LINES } from './addresses.js';
import type { PURCHASE_ORDER, SALES_ORDER } from './drafts.js';

/** For the hooks of whatever has a customer or a supplier: `party` is that record, `next` the document as it will be. A bill and a payment take their currency in the same way. */
export const CURRENCY_OF_PARTY = `
        if (party && isEmpty(next.currency)) {
          const organization_id = ctx.user?.organizationId ?? ctx.session?.organizationId;
          const setting = isEmpty(party.currency) && (await ctx.api.object('sys_setting').findOne({
            where: { namespace: 'localization', key: 'currency', scope: 'tenant', ...(organization_id ? { organization_id } : {}) },
          }));
          const currency = setting ? setting.value : party.currency;
          if (isEmpty(currency)) throw { code: 'CURRENCY_MISSING', params: { party: party.code } };
          ctx.input.currency = currency;
        }`;

/**
 * `companyCurrency()`: the currency of the company, or nothing while none is chosen. `needCompanyCurrency()` refuses while none is chosen (rule 93 of docs/stages/03/design.md): whatever saves
 * or posts a bill, a credit, a receipt or a payment calls it first.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#45099, see `partyOnOrder`. A later version of the platform gives a body `ctx.currency`, which knows the environment variable too.
 */
export const COMPANY_CURRENCY = `
let currencyOfCompany;
const companyCurrency = async () => {
  const organization_id = ctx.user?.organizationId ?? ctx.session?.organizationId;
  currencyOfCompany ??= ctx.currency ?? (await ctx.api.object('sys_setting').findOne({
    where: { namespace: 'localization', key: 'currency', scope: 'tenant', ...(organization_id ? { organization_id } : {}) },
  }))?.value;
  return currencyOfCompany;
};
const needCompanyCurrency = async () => {
  if (!(await companyCurrency())) throw { code: 'COMPANY_CURRENCY_MISSING' };
};
`;

/**
 * Rule 94, before `CURRENCY_OF_PARTY`: a form fills in the currency of the customer or supplier that is chosen, also on a document that has lines, and
 * also when the one that was there is chosen again. Its lines keep their prices, so it keeps its currency. Any other currency is left as it is, and the platform refuses it from the
 * first line on, also when that was deleted again.
 *
 * PLATFORM-GAP: `lookupAutofill` has no condition, so the form shows the other currency until the document is saved.
 */
export const CURRENCY_STAYS_WITH_LINES = `
        if (before && before.last_line_number > 0 && party && next.currency !== before.currency && (next.currency || null) === (party.currency || null))
          ctx.input.currency = next.currency = before.currency;`;

/**
 * For the hook of an order, on insert and update, after `draftOnly` and `keptOnOrder`: what comes from the customer or the supplier. A new order gets it
 * whoever makes it, so what an action gives it stays. Later only what a person saves counts, and an action's write is left as it is.
 *
 * - **Currency**, when it is empty: that of the customer or supplier, or the organization's when they have none. An order without any is refused: neither
 *   its prices nor the decimals of its amounts could be told. The platform refuses another currency once there are lines.
 * - **Delivery address** of a sales order, a text: name, address, contact person and phone of *Deliver To* (`customer_address`), or of the customer. It is
 *   filled when it is empty, and again when the customer or *Deliver To* changes and no new text comes with that. Only the text counts afterwards. A text
 *   that comes along unchanged is not a new one: a form may send every field.
 * - ***Deliver To*** is emptied when the customer changes, unless one of the new customer comes with it. One of another customer is refused.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#45099: a body is not told the currency of its organization, so this reads the setting. ⚠ It does not see a currency that the environment variable OS_LOCALIZATION_CURRENCY sets.
 */
export const partyOnOrder = ({ object }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => {
  const party = object === 'erp_sales_order' ? 'customer' : 'supplier';
  return `
      if (ctx.event === 'beforeInsert' || (ctx.event === 'beforeUpdate' && ctx.user && !ctx.session?.isSystem)) {
        const next = { ...before, ...ctx.input };
        const isEmpty = (value) => value == null || (typeof value === 'string' && !value.trim());
        // The platform refuses an order without one, or of one that does not exist.
        const party = isEmpty(next.${party}) ? null : await ctx.api.object('erp_${party}').findOne({ where: { id: next.${party} } });${CURRENCY_OF_PARTY}${party === 'customer' ? ADDRESS : ''}
      }
`;
};

const ADDRESS = `${ADDRESS_LINES}        if (party) {
          const otherCustomer = before && next.customer !== before.customer;
          let place = isEmpty(next.customer_address) ? null : await ctx.api.object('erp_customer_address').findOne({ where: { id: next.customer_address } });
          if (place && place.customer !== party.id) {
            if (!otherCustomer || next.customer_address !== before.customer_address) throw { code: 'ADDRESS_OF_ANOTHER', params: { address: place.name, customer: party.code } };
            ctx.input.customer_address = next.customer_address = place = null;
          }
          const sameText = before && next.delivery_address === before.delivery_address;
          const otherPlace = before && (otherCustomer || (next.customer_address || null) !== (before.customer_address || null));
          if (isEmpty(next.delivery_address) || (otherPlace && sameText)) {
            const { name, contact_person, phone } = place || party;
            const address = place ? place.address : party.delivery_address || party.billing_address;
            const lines = addressLines(address);
            // Without a place to go to, a name and a phone number are no address.
            const text = lines.length ? [name, ...lines, contact_person, phone].filter(Boolean).join('\\n').slice(0, 1000) : null;
            if (text !== (next.delivery_address ?? null)) ctx.input.delivery_address = text;
          }
        }`;
