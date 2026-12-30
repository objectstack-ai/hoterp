import { fromCoins } from '../amounts.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { decimalsOf } from '../currencies.js';
import type { Organization } from '../exchange-rates.js';
import { fromWhole } from '../quantities.js';
import { byId } from '../records.js';
import type { Said } from '../../objects/kept-numbers.js';
import { own } from './asking.js';
import { KIND } from './kind.js';
import type { Looked } from './looking.js';

/** What a difference says of a number: *Objects* of part 7F in docs/stages/07/design.md. */
export const openKey = ({ kind, key }: Pick<Looked, 'kind' | 'key'>) => `${kind}|${key}`;
export const inWords = ({ kind, currency }: Pick<Looked, 'kind' | 'currency'>, number: bigint | null) =>
  number === null ? null : KIND[kind].isAmount ? fromCoins(number, currency ?? null).toFixed(decimalsOf(currency ?? null)) : String(fromWhole(Number(number)));
const listed = (said: Partial<Record<Said, string>>) => Object.values(said).join(' · ');

/** What a person knows the record by: the document and its line, the open item, the item, or for a balance its item, warehouse and batch. */
const nameOf = async (ctx: Ctx, { object, record, item, warehouse, batch }: Looked) => {
  if (object === 'erp_stock_balance') {
    const names = [(await byId(ctx, 'erp_item', [item], ['code'])).get(item!)?.code, (await byId(ctx, 'erp_warehouse', [warehouse], ['code'])).get(warehouse!)?.code, batch && (await byId(ctx, 'erp_batch', [batch], ['batch_number'])).get(batch)?.batch_number];
    return names.filter(Boolean).join(' · ');
  }
  const field = object === 'erp_receivable' || object === 'erp_payable' ? 'source_document_number' : 'name';
  return record && ((await rowsOf(ctx, object).findOne({ where: { id: record }, fields: ['id', field] })) as Row | null)?.[field];
};

/** Both numbers, and the record that keeps the one. */
export const numbersOf = (found: Looked) => ({
  record: found.record,
  kept: found.said ? listed(found.said.kept) : inWords(found, found.kept),
  worked_out: found.said ? found.said.worked_out && listed(found.said.worked_out) : inWords(found, found.worked_out),
  differs: found.said ? (Object.keys(found.said.kept) as Said[]) : null,
});
/** A new difference, but for its status. */
export const rowOf = async (ctx: Ctx, organization: Organization, found: Looked) => {
  const { kind, key, object, item = null, warehouse = null, batch = null, customer = null, supplier = null, unit = null, currency = null } = found;
  const at = new Date().toISOString();
  return { ...own(organization), ...numbersOf(found), kind, whose: KIND[kind].whose, object, key, record_name: (await nameOf(ctx, found)) || key, item, warehouse, batch, customer, supplier, unit, currency, found_at: at, looked_at: at };
};
