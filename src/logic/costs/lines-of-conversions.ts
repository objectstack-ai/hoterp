import type { AppRecord } from '@objectstack/spec/data';
import { counted } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import type { Conversion } from './average-days.js';
import type { Making } from './circles.js';
import { grouped, moment, rowsBy, sortedBy } from './reading.js';

export const CONVERSION = 'erp_conversion';
type LedgerRow = Pick<AppRecord<'erp_stock_ledger'>, 'id' | 'ledger_date' | 'posted_at' | 'quantity' | 'reverses' | 'source_object' | 'source_record' | 'source_line' | 'source_line_number' | 'source_document_number'>;
/** Of these rows of the stock ledger, those of conversions that are dated from that day on, by conversion. A reversal is none: it is known from what it reverses. */
export const byConversion = (rows: LedgerRow[], first: string) =>
  grouped(rows.filter((row) => row.source_object === CONVERSION && !row.reverses && dayText(row.ledger_date) >= first), (row) => row.source_record);

/** The items that stand on these conversions. */
export const itemsOf = async (ctx: Ctx, conversions: string[]) => [...new Set((await rowsBy(ctx, 'erp_stock_ledger', 'source_record', conversions, ['item'], { source_object: CONVERSION })).map(({ item }) => item))];

/** The conversions of these rows in the order in which they were posted, each line that comes in with what it counts for: rule 363 of docs/stages/07/design.md. */
export const conversionsOf = async (ctx: Ctx, lines: Map<string, LedgerRow[]>): Promise<Conversion[]> => {
  const typed = (await rowsBy(ctx, CONVERSION, 'id', lines.keys(), ['share_by'])).filter(({ share_by }) => share_by === 'shares').map(({ id }) => id);
  const share = new Map((await rowsBy(ctx, 'erp_conversion_line', 'conversion', typed, ['share'], { side: 'in' })).map((line) => [line.id, counted(line.share)]));
  return sortedBy([...lines.values()], ([row]) => moment(row.posted_at), ([row]) => row.source_document_number).map((own) => {
    const sorted = sortedBy(own, (row) => Number(row.source_line_number));
    return {
      day: dayText(own[0].ledger_date), lines: sorted.map(({ id }) => id), out: sorted.filter(({ quantity }) => Number(quantity) < 0).map(({ id }) => id),
      in: sorted.filter(({ quantity }) => Number(quantity) > 0).map((row) => ({ row: row.id, weight: share.get(row.source_line) ?? counted(row.quantity) })),
    };
  });
};

/**
 * What these conversions did, as if each line that came in, unless with a share of 0, were a work order that used what went out: so the circles of rules 131 and 133 of docs/stages/04/design.md go over them like over
 * orders. A reversed one is among them, with the day of its reversal.
 */
export const asMakings = async (ctx: Ctx, conversions: Iterable<string>): Promise<Making[]> => {
  const rows = await rowsBy(ctx, 'erp_stock_ledger', 'source_record', conversions, ['item', 'ledger_date', 'posted_at', 'quantity', 'reverses', 'source_object', 'source_record', 'source_line', 'source_line_number', 'source_document_number'], { source_object: CONVERSION });
  const of = new Map(rows.map((row) => [row.id, row]));
  const reversed = new Map((await rowsBy(ctx, 'erp_stock_ledger', 'reverses', of.keys(), ['reverses', 'ledger_date'])).map((row) => [row.reverses!, dayText(row.ledger_date)]));
  const did = (id: string) => ({ row: id, item: of.get(id)!.item, batch: '', day: dayText(of.get(id)!.ledger_date), quantity: counted(of.get(id)!.quantity), reversed: reversed.get(id) ?? null });
  return (await conversionsOf(ctx, byConversion(rows, ''))).flatMap(({ out, in: came }) =>
    came.filter(({ weight }) => weight > 0n).map(({ row }) => ({ id: row, conversion: true, product: of.get(row)!.item, finished_on: null, made: [did(row)], used: out.map(did) })));
};
