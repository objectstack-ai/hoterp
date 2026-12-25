import type { Side } from '../objects/money.js';
import { DAYS } from '../posting/days.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';
import { PRICING } from '../posting/pricing.js';
import { COMPANY_CURRENCY } from '../posting/parties.js';
import { QUANTITIES } from '../posting/quantities.js';
import { REFUSE_ALL, type RefusalCode } from '../posting/refusals.js';
import { READING } from '../posting/requests.js';
import { AMOUNTS } from './amounts.js';
import { ROWS_NAMING } from './goods-days.js';
import { pricesOfPlain } from './goods-on-line.js';
import { TAX_ROWS } from './tax-rows.js';
import { LAST_CONFIRMED, TO_BILL } from './to-bill.js';

/**
 * **Bill**: rule 51 of docs/stages/03/design.md, for bills to customers, and *Settled Outside* of rule 60. `billingBody` puts the source text in front of the action's own source.
 * One text for both sides: what `SIDES` says is nearly all that differs. ⛔ Never copy it by hand.
 *
 * Nothing is held meanwhile. Two people who press at the same moment get two drafts of the same goods, and Post stops the second (rule 52).
 */
export interface Billing {
  /**
   * Makes drafts of what is to bill on these goods lines, less what drafts hold already: one for each customer or supplier and currency, of 500 lines at most. The payment terms are those of the
   * order, and those of the customer or supplier where the order has none or there is no order (rule 54). A customer gets a draft for each set of terms. One paper of a supplier may be for orders
   * with different terms: then the draft has the supplier's (rule 69). `atMost` has how much of an order line is wanted, in its base unit as a whole number, where that is not everything: from
   * a receipt only what it brought.
   */
  proposeBills(goods: { orderLines?: string[]; movementLines?: string[]; atMost?: Map<string, number> }, options?: { kind?: 'bill' | 'settled_outside'; note?: string }): Promise<Proposed>;
  /** What the dialog of the button shows, and for a list what became of each ticked row. `rowOf` answers the id of the row that a goods line belongs to, or of several. Refuses when there is no draft. */
  answerBills(
    proposed: Proposed, ticked: string[], rowOf: (line: Record<string, unknown>) => string | string[], as?: { code?: 'NOTHING_TO_BILL' | 'NOTHING_TO_CREDIT'; reasons?: Why[] },
  ): Promise<Record<string, unknown>>;
}
interface Proposed {
  drafts: { id: string; number: string; party: string; currency: string; total: string; lines: number }[];
  /** Every goods line, with the drafts that have it, and why it is on no new one. */
  lines: { line: Record<string, unknown>; document: string; why?: Why; drafts: string[] }[];
}
type Why = 'not_confirmed' | 'not_traded' | 'no_party' | 'nothing_open' | 'drafts' | 'before_tax';

export const BILLING_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOTHING_TO_BILL', 'CURRENCY_MISSING', 'EXCHANGE_RATE_MISSING'] satisfies RefusalCode[];

const WORDS = {
  sales: { Party: 'Customer', party: 'customer', traded: 'sale', check: 'Check them, add freight and other charges, then post them.' },
  purchase: { Party: 'Supplier', party: 'supplier', traded: 'receipt', check: "Compare each with the supplier's paper, enter its number and its total, then post it." },
} satisfies Record<Side, unknown>;
/** What a list says about a ticked row of which nothing is on a new draft, by its `why`: the `texts` of the actions. */
export const notBilled = (side: Side) => ({
  not_confirmed: { message: 'Neither confirmed nor closed.' },
  not_traded: { message: `Not a posted ${WORDS[side].traded}.` },
  no_party: { message: `It names no ${WORDS[side].party}, so it counts as paid.` },
  nothing_open: { message: 'Nothing is to bill.' },
  drafts: { message: 'Already on these drafts: {{ drafts }}.', params: ['drafts'] },
  before_tax: { message: 'Confirmed before orders had tax. Reopen and confirm the order once, then press Bill again.' },
});

/** The dialog after Bill: the new drafts, and what was left out and why. */
export const draftBills = (side: Side) => ({
  title: 'Draft Bills',
  description: WORDS[side].check,
  acknowledge: 'Close',
  fields: [
    {
      path: 'drafts', format: 'table' as const,
      columns: [
        { path: 'number', label: 'Bill' }, { path: 'party', label: WORDS[side].Party }, { path: 'lines', label: 'Lines' }, { path: 'total', label: 'Total' }, { path: 'currency', label: 'Currency' },
      ],
    },
    { path: 'on_drafts', label: 'Left Out: Already on Drafts', format: 'text' as const },
    { path: 'not_confirmed', label: 'Left Out: Neither Confirmed nor Closed', format: 'text' as const },
    { path: 'before_tax', label: 'Left Out: Confirmed Before Orders Had Tax. Reopen and Confirm Once', format: 'text' as const },
    { path: 'not_traded', label: `Left Out: Not a Posted ${side === 'sales' ? 'Sale' : 'Receipt'}`, format: 'text' as const },
    { path: 'no_party', label: `Left Out: No ${WORDS[side].Party}, so It Counts as Paid`, format: 'text' as const },
  ],
});

const SIDES = {
  sales: { object: 'erp_sales_bill', field: 'sales_bill', party: 'customer', order: SALES_ORDER.object, order_field: SALES_ORDER.field, reason: 'sale', by_terms: true },
  purchase: { object: 'erp_purchase_bill', field: 'purchase_bill', party: 'supplier', order: PURCHASE_ORDER.object, order_field: PURCHASE_ORDER.field, reason: 'purchase', by_terms: false },
} satisfies Record<Side, unknown>;

/** Behind this, `creditingBody` in crediting.ts puts what Credit does. */
export const billing = (side: Side) => `${QUANTITIES}${DAYS}${REFUSE_ALL}${READING}${TO_BILL}${LAST_CONFIRMED}${PRICING}${AMOUNTS}${side === 'sales' ? COMPANY_CURRENCY : ''}${pricesOfPlain(side)}${TAX_ROWS}${ROWS_NAMING}
const callerMay = (capability) => (ctx.user?.systemPermissions ?? []).includes(capability);
const BILL = ${JSON.stringify(SIDES[side])};
const Bill = ctx.api.object(BILL.object);
const MOST_LINES = 500; // of one document: rule 10
const named = (names) => [...new Set(names)].sort(compare);
/** As a sentence has them, and not more than a person reads. */
const listed = (names) => named(names).slice(0, 20).join(', ') + (named(names).length > 20 ? ', …' : '');

/** What of these lines is on drafts of these kinds, in base units by the line that \`field\` names, and the numbers of the drafts. What is *price only* takes nothing. */
const onDrafts = async (field, ids, kinds = ['bill', 'settled_outside']) => {
  const lines = (await rowsNaming(BILL.object + '_line', field, ids, [field, BILL.field, 'base_quantity', 'price_only'])).filter((line) => !line.price_only);
  const bills = await byId(BILL.object, lines.map((line) => line[BILL.field]));
  const held = new Map();
  for (const line of lines) {
    const { status, kind, bill_number } = bills.get(line[BILL.field]);
    if (status !== 'draft' || !kinds.includes(kind)) continue;
    const { quantity, drafts } = held.get(line[field]) ?? { quantity: 0, drafts: [] };
    held.set(line[field], { quantity: quantity + whole(line.base_quantity ?? 0), drafts: [...drafts, bill_number] });
  }
  return held;
};
/**
 * In the unit of the order or the movement when that comes out exactly and the unit still holds the same, else in the base unit: rule 36. *holds* is what the unit holds on the line. The
 * quantity of the line is taken as it says where it comes to the one that is to bill: rounded to the decimals of the item, that may be no whole number of units any more.
 */
const inUnitOf = (line, quantity, item, units, holds) => {
  const { base_unit } = item;
  const inBaseUnit = { unit: base_unit, quantity: fromWhole(quantity), base_units_per_unit: 1 };
  const each = whole(holds ?? 0);
  const unit = units.get(line.item + '|' + line.unit);
  if (!line.unit || line.unit === base_unit || !each || !unit || whole(unit.base_units_per_unit) !== each) return inBaseUnit;
  if (quantity === whole(baseQuantity(line, item, { base_units_per_unit: fromWhole(each) }).base_quantity ?? 0)) return { unit: line.unit, quantity: Number(line.quantity), base_units_per_unit: fromWhole(each) };
  const count = BigInt(quantity) * 100000n;
  return count % BigInt(each) === 0n ? { unit: line.unit, quantity: fromWhole(Number(count / BigInt(each))), base_units_per_unit: fromWhole(each) } : inBaseUnit;
};
const currencyOf = async (party) => {
  const currency = party.currency || (await companyCurrency());
  if (!currency) throw { code: 'CURRENCY_MISSING', params: { party: party.code } };
  return currency;
};

const proposeBills = async ({ orderLines: ids = [], movementLines = [], atMost = new Map() }, { kind = 'bill', note = null } = {}) => {
  const ofOrders = [...(await byId(BILL.order + '_line', ids)).values()].map(lastConfirmed);
  const orders = await byId(BILL.order, ofOrders.map((line) => line[BILL.order_field]));
  const ofMovements = [...(await byId('erp_stock_movement_line', movementLines)).values()];
  const movements = await byId('erp_stock_movement', ofMovements.map((line) => line.stock_movement));
  const parties = await byId('erp_' + BILL.party, [...orders.values(), ...movements.values()].map((one) => one[BILL.party]));
  const items = await byId('erp_item', [...ofOrders, ...ofMovements].map((line) => line.item));
  const units = await unitsOf([...items.keys()]);
  const held = new Map([...(await onDrafts('order_line', ids)), ...(await onDrafts('movement_line', movementLines))]);

  const lines = [];
  const add = (line, document, field, toBill, wrong) => {
    const { quantity = 0, drafts = [] } = held.get(line.id) ?? {};
    const open = whole(toBill) - quantity;
    const why = wrong(false) || (whole(toBill) <= 0 ? 'nothing_open' : open <= 0 ? 'drafts' : wrong(true));
    lines.push({ line, field, document: document.order_number ?? document.movement_number, from: document, quantity: Math.min(open, atMost.get(line.id) ?? open), why, drafts });
  };
  for (const line of ofOrders) {
    const order = orders.get(line[BILL.order_field]);
    add(line, order, 'order_line', toBillOn(line).to_bill_quantity, (hasGoods) =>
      hasGoods ? (kind === 'bill' && order.total_with_tax == null ? 'before_tax' : undefined) : ['confirmed', 'closed'].includes(order.status) ? undefined : 'not_confirmed');
  }
  for (const line of ofMovements) {
    const movement = movements.get(line.stock_movement);
    const traded = movement.status === 'posted' && movement.reason === BILL.reason;
    add(line, movement, 'movement_line', plainToBill(line, movement).to_bill_quantity, (hasGoods) => (hasGoods || (traded && movement[BILL.party]) ? undefined : traded ? 'no_party' : 'not_traded'));
  }
  lines.sort((a, b) => compare(a.document, b.document) || a.line.line_number - b.line.line_number);

  const groups = new Map();
  for (const goes of lines.filter(({ why }) => !why)) {
    const party = parties.get(goes.from[BILL.party]);
    const ofOrder = goes.field === 'order_line';
    const currency = ofOrder ? goes.from.currency : await currencyOf(party);
    const payment_terms = (ofOrder && goes.from.payment_terms) || party.payment_terms || null;
    const key = JSON.stringify([party.id, currency, ...(BILL.by_terms ? [payment_terms] : [])]);
    if (!groups.has(key)) groups.set(key, { party, currency, payment_terms, goes: [] });
    const group = groups.get(key);
    if (group.payment_terms !== payment_terms) group.payment_terms = party.payment_terms || null;
    group.goes.push(goes);
  }
  for (const { party, currency, goes } of groups.values()) {
    for (const one of goes) {
      const { line, field } = one;
      const item = items.get(line.item);
      const { base_unit, tax_rate } = item;
      const ofOrder = field === 'order_line';
      const holds = ofOrder ? line.holds : line.base_units_per_unit;
      const said = inUnitOf(line, one.quantity, item, units, holds);
      one.values = {
        [field]: line.id, item: line.item, base_unit, ...said, base_quantity: fromWhole(one.quantity),
        ...(ofOrder
          ? {
              description: line.description ?? null, discount: Number(line.discount ?? 0),
              // Only what is settled outside can be of an order from before orders had tax: then the rate of a new line (*Upgrading*).
              tax_rate: line.tax_rate ?? (one.from.total_with_tax == null ? party.tax_rate || tax_rate : null) ?? null,
              price: line.price == null || holds == null ? null : priceInUnit(Number(line.price), holds, said.base_units_per_unit),
            }
          : { discount: 0, tax_rate: party.tax_rate || tax_rate || null, price: null }),
      };
    }
    const plain = goes.filter(({ field }) => field === 'movement_line');
    const prices = await pricesOfPlain({ [BILL.party]: party.id, currency }, plain.map(({ line, from, values }) => ({ moved: line, movement_date: from.movement_date, values })));
    plain.forEach(({ values }, i) => { values.price = prices[i]; });
    for (const { values } of goes) values.amount = amountOnBill(values, currency);
  }

  const drafts = [];
  const sorted = [...groups.values()].sort((a, b) => compare(a.party.code, b.party.code) || compare(a.currency, b.currency) || compare(a.payment_terms ?? '', b.payment_terms ?? ''));
  if (sorted.length)
    await ctx.api.transaction(async () => {
      for (const { party, currency, payment_terms, goes } of sorted)
        for (const some of inChunks(goes, MOST_LINES)) {
          const { rows, totals } = await taxesOn(some.map(({ values }) => values), currency);
          const bill = await insertBill({ [BILL.party]: party.id, currency, payment_terms, kind, note, last_line_number: some.length, ...totals });
          // With their numbers, so that the hook of the lines, which does the same for a person, passes them by.
          for (const page of inChunks(some.map(({ values }, i) => ({ [BILL.field]: bill.id, line_number: i + 1, rate_date: bill.rate_date, ...values })), 100))
            await ctx.api.object(BILL.object + '_line').insert(page);
          await writeTaxRows(BILL, bill.id, rows);
          drafts.push({ id: bill.id, number: bill.bill_number, party: party.name, currency, total: totals.total.toFixed(decimalsOf(currency)), lines: some.length });
          for (const one of some) one.drafts = [bill.bill_number];
        }
    }, { require: true });
  return { drafts, lines };
};
/** The platform refuses a bill in a currency that has no exchange rate for the day (rule 55). */
const insertBill = async (values) => {
  try {
    return await Bill.insert(values);
  } catch (error) {
    if (!/EXCHANGE_RATE_MISSING/.test(String(error?.code ?? '') + String(error?.message ?? ''))) throw error;
    throw { code: 'EXCHANGE_RATE_MISSING', params: { currency: values.currency, date: dayOf(new Date()) } };
  }
};

const REASONS = ['not_confirmed', 'not_traded', 'no_party', 'before_tax'];
const answerBills = async ({ drafts, lines }, ticked, rowOf, { code = 'NOTHING_TO_BILL', reasons = REASONS } = {}) => {
  const left = lines.filter(({ why }) => why);
  const documentsFor = (reason) => listed(left.filter(({ why }) => why === reason).map(({ document }) => document));
  const onDrafts = listed(left.filter(({ why }) => why === 'drafts').flatMap((line) => line.drafts));
  if (!drafts.length) {
    const found = reasons.filter(documentsFor).map((reason) => ({ reason, params: { documents: documentsFor(reason) } }));
    if (onDrafts) found.push({ reason: 'drafts', params: { drafts: onDrafts } });
    refuseAll(code, found.length ? found : [{ reason: 'nothing_open', params: { documents: documentsFor('nothing_open') } }]);
  }
  // A row is done when something of it is on a new draft. Else the list says why not, by what is most worth to know.
  const succeeded = [];
  const failed = [];
  for (const id of ticked) {
    const own = lines.filter(({ line }) => [rowOf(line)].flat().includes(id));
    if (own.some(({ why }) => !why)) {
      succeeded.push(id);
      continue;
    }
    const why = [...reasons, 'drafts'].find((reason) => own.some((line) => line.why === reason)) ?? 'nothing_open';
    failed.push({ id, message: await ctx.text(why, why === 'drafts' ? { drafts: listed(own.flatMap((line) => line.drafts)) } : {}) });
  }
  // A reason that left nothing out is not named: the dialog shows a field that is null as well.
  return {
    drafts, on_drafts: onDrafts || undefined,
    ...Object.fromEntries(reasons.filter(documentsFor).map((reason) => [reason, documentsFor(reason)])),
    ...(ticked.length > 1 ? { succeeded, failed } : {}),
  };
};
`;

export const billingBody = (side: Side, source: string) => ({
  language: 'js' as const,
  source: billing(side) + source,
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  timeoutMs: 30_000,
});
