// STAND-IN: card 5 writes this file. Removed when its first commit is merged.
export const MATCHING = `
const depositsFor = async () => [];
const settle = async (number, work) => ctx.api.transaction(work, { require: true });
const openBooks = async (object, ids = []) => {
  const field = object === 'erp_receivable' ? 'receivable' : 'payable';
  const Item = ctx.api.object(object);
  const Entry = ctx.api.object(object + '_entry');
  const added = [];
  const entries = [];
  const base = (source, item) => ({ ...source, [field]: item.id, currency: item.currency, posted_by: ctx.user.id, posted_at: new Date().toISOString() });
  const books = {
    items: new Map(),
    add(item) { added.push(item); return item; },
    useDeposits() {},
    reverse({ date }) {
      for (const item of [...books.items.values()]) {
        const opposite = { kind: 'reversal', party: item.customer, currency: item.currency, date, due_date: null, amount: 0 - Number(item.amount), matched: item };
        added.push(opposite);
      }
    },
    async writeItems(source) {
      for (const item of added) {
        if (item.matched) await Item.update({ id: item.matched.id, open_amount: 0 });
        const { id } = await Item.insert({ ...source, customer: item.party, kind: item.kind, item_date: item.date, due_date: item.due_date, currency: item.currency, amount: item.amount, open_amount: item.matched ? 0 : item.amount });
        item.id = id;
      }
    },
    async writeEntries(source) {
      for (const item of added) {
        entries.push({ ...base(source, item), entry_date: item.date, kind: 'posted', amount: item.amount });
        if (item.matched) entries.push(
          { ...base(source, item), entry_date: item.date, kind: 'matched', amount: 0 - item.amount, match_number: 'x' },
          { ...base(source, item.matched), entry_date: item.date, kind: 'matched', amount: item.amount, match_number: 'x' });
      }
      for (const entry of entries) await Entry.insert(entry);
    },
  };
  for (const item of (await takeOpenItems(object, ids)).values()) books.items.set(item.id, item);
  return books;
};
const booksOfDocument = async (object, { object: source_object, record }) =>
  openBooks(object, (await ctx.api.object(object).find({ where: { source_object, source_record: record }, limit: 1000 })).map((item) => item.id));
`;
