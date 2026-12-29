import type { AppObjectName } from '@objectstack/spec/data';
import type { Side } from '../../objects/money.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import type { Organization } from '../exchange-rates.js';
import { newestClosing } from '../newest-closing.js';
import { allOf, inChunks, rowsById } from '../records.js';

/**
 * What an export collects: rule 90 of docs/stages/03/design.md. A document says itself in which export it is (`accounting_export`), and `erp_export_match` says it for a match or a write-off.
 *
 * It goes in small steps, each in a transaction of its own, because one that held thousands of documents would keep everybody who posts waiting. So somebody may post in between, also behind the place that it has reached.
 * It looks once more at what was posted since it began, until it finds nothing (`collect`). A step that is done twice changes nothing. Whoever goes on after a stop begins again at the documents, and whatever was reversed or undone
 * since then in the same month is taken out again.
 */
export interface Export {
  id: string;
  through: string;
  organization_id: Organization;
  created_at: string;
}
/** Runs one step while the export is held, or answers false when it is not being made any more. */
export type Step = (work: () => Promise<unknown>) => Promise<boolean>;

export const SIDES = {
  sales: { party: 'customer', bill: 'erp_sales_bill', payment: 'erp_customer_payment', item: 'receivable', entry: 'erp_receivable_entry' },
  purchase: { party: 'supplier', bill: 'erp_purchase_bill', payment: 'erp_supplier_payment', item: 'payable', entry: 'erp_payable_entry' },
} as const;
const DOCUMENTS = (['sales', 'purchase'] as Side[]).flatMap((side) => [
  { side, object: SIDES[side].bill, date: 'bill_date', kinds: { kind: { $in: ['bill', 'credit'] } } }, { side, object: SIDES[side].payment, date: 'payment_date', kinds: {} },
]);
export const ofCompany = ({ organization_id }: { organization_id: Organization }) => (organization_id ? { organization_id } : {});
const SIZE = 100;
const inOneMonth = (one: unknown, other: unknown) => dayText(one).slice(0, 7) === dayText(other).slice(0, 7);
const rowsWith = async (ctx: Ctx, object: string, field: string, values: (string | null | undefined)[], fields?: string[], where: Record<string, unknown> = {}) => {
  const found: Row[] = [];
  // At most four rows for one value: both entries of a match, and those that undo it.
  for (const some of inChunks([...new Set(values.filter((value): value is string => Boolean(value)))], SIZE))
    found.push(...((await rowsOf(ctx, object).find({ where: { ...where, [field]: { $in: some } }, ...(fields ? { fields: ['id', ...fields] } : {}), limit: 5 * SIZE })) as Row[]));
  return found;
};

/** The name of an entry in `erp_export_match`. */
const linkOf = (side: Side) => SIDES[side].entry.slice('erp_'.length) as 'receivable_entry' | 'payable_entry';
/** Takes these matches and write-offs out of the export again. */
const leaveOut = async (ctx: Ctx, made: Export, side: Side, entries: Iterable<string>) => {
  for (const some of inChunks([...new Set(entries)], SIZE)) await rowsOf(ctx, 'erp_export_match').delete({ multi: true, where: { accounting_export: made.id, [linkOf(side)]: { $in: some } } });
};
/** Every match and write-off of these documents, on both sides, with what undoes it, in whatever export it is. */
const matchesOf = async (ctx: Ctx, made: Export, side: Side, object: string, documents: string[]) => {
  const { entry, item } = SIDES[side];
  const items = await allOf(ctx, `erp_${item}` as AppObjectName, { source_object: object, source_record: { $in: documents } } as never, ['id'] as never);
  const own: Row[] = [];
  for (const some of inChunks(items.map(({ id }) => id as string), SIZE)) own.push(...((await allOf(ctx, entry as AppObjectName, { [item]: { $in: some }, kind: { $in: ['matched', 'written_off'] } } as never, ['match_number'] as never)) as Row[]));
  return [...own, ...(await rowsWith(ctx, entry, 'match_number', own.map(({ match_number }) => match_number), ['match_number'], ofCompany(made)))].map(({ id }) => id);
};

/** What one look brought: how many it took in or out, or false when the time was over before it was done. */
type Found = number | false;
/** Every bill, credit and payment that was posted, dated through the day, and is in no export; only those posted since a time when it is given. */
const collectDocuments = async (ctx: Ctx, made: Export, step: Step, isTime: () => boolean, since?: string): Promise<Found> => {
  let count = 0;
  for (const { side, object, date, kinds } of DOCUMENTS) {
    const Documents = rowsOf(ctx, object);
    const fields = ['id', 'status', 'reverses', 'accounting_export', date];
    for (let last = ''; ;) {
      if (!isTime()) return false;
      const page = (await Documents.find({
        where: { ...ofCompany(made), ...kinds, status: { $in: ['posted', 'reversed', 'reversal'] }, accounting_export: null, [date]: { $lte: made.through }, id: { $gt: last }, ...(since ? { posted_at: { $gte: since } } : {}) },
        fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: SIZE,
      })) as Row[];
      if (!page.length) break;
      last = page[page.length - 1].id;
      const goesOn = await step(async () => {
        // As they are now. The opposite document of each stands beside it.
        const own = [...(await rowsById(ctx, object, page.map(({ id }) => id), fields)).values()].filter((one) => !one.accounting_export);
        const others = new Map<string, Row>();
        for (const original of (await rowsById(ctx, object, own.map(({ reverses }) => reverses), fields)).values()) others.set(own.find(({ reverses }) => reverses === original.id)!.id, original);
        for (const reversal of await rowsWith(ctx, object, 'reverses', own.filter(({ status }) => status === 'reversed').map(({ id }) => id), fields)) others.set(reversal.reverses, reversal);
        const ids: string[] = [];
        const freed: string[] = [];
        for (const one of own) {
          const other = others.get(one.id);
          // Neither goes out when both would, in this export and with dates in the same month.
          const isPair = other && (!other.accounting_export || other.accounting_export === made.id) && inOneMonth(one[date], other[date]) && [one, other].every((document) => dayText(document[date]) <= made.through);
          if (!isPair) ids.push(one.id);
          // It was reversed after it was collected a moment ago.
          else if (other.accounting_export) freed.push(other.id);
        }
        count += ids.length + freed.length;
        // Its matches may be in the export already, and they stay out with it.
        if (freed.length) await leaveOut(ctx, made, side, await matchesOf(ctx, made, side, object, freed));
        // One by one in the order of the ids, as whoever posts takes them.
        for (const [some, before, after] of [[ids, null, made.id], [freed, made.id, null]] as const)
          for (const id of [...some].sort()) await Documents.update({ accounting_export: after }, { multi: true, where: { id, accounting_export: before } });
      });
      if (!goesOn) return false;
    }
  }
  return count;
};

/** What a document is in a file, for an open item of it. */
export interface Named {
  item: Row;
  document: Row;
}
/** The open items of these entries, each with its document. */
export const documentsOf = async (ctx: Ctx, side: Side, items: (string | null | undefined)[], fields: string[]): Promise<Map<string, Named>> => {
  const found = await rowsById(ctx, `erp_${SIDES[side].item}`, items);
  const documents = new Map<string, Row>();
  for (const object of new Set([...found.values()].map(({ source_object }) => source_object as string)))
    for (const [id, document] of await rowsById(ctx, object, [...found.values()].filter((item) => item.source_object === object).map((item) => item.source_record), fields)) documents.set(id, document);
  return new Map([...found].flatMap(([id, item]) => (documents.has(item.source_record) ? [[id, { item, document: documents.get(item.source_record)! }]] : [])));
};

/** Two minutes for a posting that had begun and could not be seen yet, and for the clocks of the servers. */
const IN_BETWEEN = 120_000;
/**
 * Since when a match may have been written that no export has looked at. Every export looks at all that is dated through its day. So the newest one whose day is not after
 * this one's has left nothing for this one that was there then and is dated through its day.
 */
const lookedAt = async (ctx: Ctx, made: Export) => {
  const [before] = await ctx.api.object('erp_accounting_export').find({
    where: { ...ofCompany(made), status: 'made', id: { $ne: made.id }, through: { $lte: made.through } }, fields: ['id', 'through', 'created_at'], orderBy: [{ field: 'export_number', order: 'desc' }], limit: 1,
  });
  return before ? { through: dayText(before.through), at: new Date(new Date(before.created_at!).getTime() - IN_BETWEEN).toISOString() } : null;
};

/** Every match and write-off dated through the day that is in no export, after the documents. */
const collectMatches = async (ctx: Ctx, made: Export, step: Step, isTime: () => boolean, begun?: string): Promise<Found> => {
  let count = 0;
  const since = begun ? null : await lookedAt(ctx, made);
  for (const side of ['sales', 'purchase'] as Side[]) {
    const { entry, item } = SIDES[side];
    const link = linkOf(side);
    const Entries = rowsOf(ctx, entry);
    const Exported = ctx.api.object('erp_export_match');
    const exportsOf = async (entries: Row[]) => new Map((await rowsWith(ctx, 'erp_export_match', link, entries.map(({ id }) => id), [link, 'accounting_export'])).map((row) => [row[link] as string, row.accounting_export as string]));
    for (let last = ''; ;) {
      if (!isTime()) return false;
      const page = (await Entries.find({
        where: {
          ...ofCompany(made), kind: { $in: ['matched', 'written_off'] }, entry_date: { $lte: made.through }, id: { $gt: last },
          ...(begun ? { posted_at: { $gte: begun } } : since ? { $or: [{ posted_at: { $gte: since.at } }, { entry_date: { $gt: since.through } }] } : {}),
        },
        orderBy: [{ field: 'id', order: 'asc' }], limit: SIZE,
      })) as Row[];
      if (!page.length) break;
      last = page[page.length - 1].id;
      const goesOn = await step(async () => {
        const found = page.filter(({ kind }) => kind === 'matched' || kind === 'written_off');
        // Both sides of a match and those of its Undo have its number, and another organization has the same numbers. The Undo of a write-off names it.
        const matched = await rowsWith(ctx, entry, 'match_number', found.map(({ match_number }) => match_number), undefined, ofCompany(made));
        // Both sides at once: of a match written meanwhile the one side may be among those looked at already.
        const isSide = (one: Row) => found.some((other) => other.match_number === one.match_number && Boolean(other.reverses) === Boolean(one.reverses));
        const own = [...new Map([...found, ...matched.filter(isSide)].map((one) => [one.id, one])).values()];
        const undone = new Map((await rowsWith(ctx, entry, 'reverses', own.map(({ id }) => id))).map((undo) => [undo.reverses as string, undo]));
        for (const [id, original] of await rowsById(ctx, entry, own.map(({ reverses }) => reverses))) undone.set(own.find(({ reverses }) => reverses === id)!.id, original);
        const byNumber = new Map<string, Row[]>();
        for (const one of matched) byNumber.set(one.match_number, [...(byNumber.get(one.match_number) ?? []), one]);
        const sidesOf = (one: Row) => (one.kind === 'matched' ? byNumber.get(one.match_number)!.filter(({ reverses }) => Boolean(reverses) === Boolean(one.reverses)) : [one]);
        const documents = await documentsOf(ctx, side, [...own, ...matched].map((one) => one[item]), ['kind', 'reverses', 'accounting_export']);
        const inExport = await exportsOf([...own, ...undone.values()]);
        const goesOut = (one: Row) => {
          const named = sidesOf(one).map((entryOf) => documents.get(entryOf[item])!);
          const isOpening = ({ document }: Named) => document.kind === 'opening';
          // The match of an opening item with its reversal.
          if (named.every(isOpening) && named.some(({ document }) => document.reverses)) return false;
          return named.every((name) => isOpening(name) || name.document.accounting_export);
        };
        // Neither a match nor its Undo when both would go out, in this export and with dates in the same month.
        const isPair = (one: Row) => {
          const other = undone.get(one.id);
          return Boolean(other && inOneMonth(one.entry_date, other.entry_date) && dayText(other.entry_date) <= made.through && [undefined, made.id].includes(inExport.get(other.id)));
        };
        const free = own.filter((one) => !inExport.has(one.id) && goesOut(one));
        const [goes, pairs] = [new Set(free.filter((one) => !isPair(one)).map(({ id }) => id)), new Set(free.filter(isPair).map(({ id }) => id))];
        // Whole matches only: an Undo that is written meanwhile may be seen for the one side and not for the other.
        const wholeOf = (ids: Set<string>) => own.filter((one) => sidesOf(one).every(({ id }) => ids.has(id)));
        const rows = wholeOf(goes);
        // It was undone after it was collected a moment ago.
        const undoneSince = wholeOf(pairs).map(({ id }) => undone.get(id)!.id).filter((id) => inExport.has(id));
        count += rows.length + undoneSince.length;
        await leaveOut(ctx, made, side, undoneSince);
        if (rows.length) await Exported.insert(rows.map(({ id, match_number }) => ({ ...ofCompany(made), accounting_export: made.id, [link]: id, match_number })) as never);
      });
      if (!goesOn) return false;
    }
  }
  return count;
};

/**
 * Collects until nothing is left. Answers when the last look began, which found nothing more: what was entered before that is in the export, and what is entered later goes into the next one. And which closing was the newest
 * one then, by its turn and by no clock: the journals are those of the closings up to it. Null when the time is over before that.
 */
export const collect = async (ctx: Ctx, made: Export, step: Step, isTime: () => boolean): Promise<{ collected_at: string; closing_turn: number } | null> => {
  for (let since: string | undefined; ;) {
    const begun = new Date();
    const newest = await newestClosing(ctx, 'erp_accounts_closing', made.organization_id);
    const documents = await collectDocuments(ctx, made, step, isTime, since);
    const matches = documents === false ? false : await collectMatches(ctx, made, step, isTime, since);
    if (documents === false || matches === false) return null;
    if (since && !documents && !matches) return { collected_at: begun.toISOString(), closing_turn: Number(newest?.turn ?? 0) };
    since = new Date(begun.getTime() - IN_BETWEEN).toISOString();
  }
};

/** Takes everything out of an export again, for the next one. Answers false when the time is over before it is done. */
export const setFree = async (ctx: Ctx, made: Export, step: Step, isTime: () => boolean): Promise<boolean> => {
  for (const object of ['erp_export_match', ...DOCUMENTS.map((one) => one.object)] as AppObjectName[]) {
    const Rows = rowsOf(ctx, object);
    for (let rows: Row[] = [{ id: '' }]; rows.length;) {
      if (!isTime()) return false;
      rows = (await Rows.find({ where: { accounting_export: made.id }, fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: SIZE })) as Row[];
      const goesOn = await step(async () => {
        const ids = rows.map((row) => row.id).sort();
        if (object === 'erp_export_match' && ids.length) await Rows.delete({ multi: true, where: { id: { $in: ids } } });
        else for (const id of ids) await Rows.update({ accounting_export: null }, { multi: true, where: { id, accounting_export: made.id } });
      });
      if (!goesOn) return false;
    }
  }
  return true;
};
