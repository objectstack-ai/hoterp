import type { AppRecord } from '@objectstack/spec/data';
import { counted, fromCounted } from '../amounts.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { showsLines } from './lines-shown.js';
import { approvalAtPress, type Press, type WentOn } from './approve.js';
import { coversRequest, versionOfRequest, type Line, type RequestVersion, type Version } from './versions.js';

/** *Submit* asks for an approval as its last check: rules 341 to 350 of docs/stages/07/design.md. A request has no price. */
export const PURCHASE_REQUEST = { object: 'erp_purchase_request', number: 'request_number' } as const;

/** What of a request is asked about. */
const LINE = ['line_number', 'item', 'description', 'quantity', 'unit'] as const;
const asText = (lines: Line[]) => JSON.stringify(lines.map((line) => LINE.map((field) => line[field] ?? null)));

/** `lines` as they were read, and `worked` what Submit keeps on those that have an item. */
export const approvalOfRequest = (ctx: Ctx, press: Press, request: Row, lines: Line[], worked: ({ id: string } & Row)[]): Promise<WentOn> => {
  const kept = new Map(worked.map((line) => [line.id, line]));
  const now = lines.map((line) => ({ ...line, ...kept.get(line.id) }));
  return approvalAtPress(ctx, press, {
    kind: 'purchase_request', of: PURCHASE_REQUEST, document: request, version: versionOfRequest(now),
    covers: (before: Version) => coversRequest(before as RequestVersion, now),
    shows: showsLines(ctx, PURCHASE_REQUEST.object, request.id, lines.length),
    as_read: asText(lines),
    read: async () => asText(await rowsOf(ctx, 'erp_purchase_request_line').find({ where: { purchase_request: request.id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 })),
  });
};

/**
 * Rule 347: *Set Item* on a request that went on keeps the new item with *what went on last*, so that the request can be withdrawn and submitted again without a question. `line` is as it was before. A line in
 * words stays one, with its item beside it.
 */
export const wentOnWithItem = (request: Row, line: Pick<AppRecord<'erp_purchase_request_line'>, 'line_number' | 'item' | 'base_quantity'>, item: string, base_quantity: unknown): RequestVersion | undefined => {
  const kept = request.went_on_version as RequestVersion | null;
  if (!kept) return undefined;
  if (kept.words.some((one) => one.line === Number(line.line_number))) return { ...kept, words: kept.words.map((one) => (one.line === Number(line.line_number) ? { ...one, item } : one)) };
  const items = { ...kept.items };
  if (line.item) items[line.item] = fromCounted(counted(items[line.item] ?? 0) - counted(line.base_quantity));
  items[item] = fromCounted(counted(items[item] ?? 0) + counted(base_quantity));
  return { ...kept, items };
};
