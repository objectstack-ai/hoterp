import { MANAGERS_REASONS, SIDES, type Side } from '../objects/money.js';
import { ORDERS } from '../posting/orders.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { DECIMALS_OF } from '../posting/pricing.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { TICKED } from '../actions/ticked.js';
import { AMOUNTS, TYPED_AMOUNTS } from './amounts.js';
import { BEHIND } from './behind.js';
import { MATCHING } from './matching.js';

/**
 * The bodies of the buttons on payments and on what is open: rules 61 to 68 of docs/stages/03/design.md, the same text for customers and suppliers. A field has the same name on both sides but
 * for those in `of`.
 *
 * A body has the system's rights, so each checks for its caller that they may see the record, which the platform read as the caller for `ctx.record` or the ticked rows, and that they may do it.
 */
const of = (side: Side) => {
  const { party, order, payment, item, entry } = SIDES[side];
  return `
const PAYMENT = '${payment}';
const ORDER = '${order}';
const ITEM = 'erp_${item}';
const ENTRY = '${entry}';
const [PARTY, OPEN_ITEM, OF_PAYMENT] = ['${party}', '${item}', '${payment.slice('erp_'.length)}'];
const FOR_MANAGER = ${JSON.stringify(MANAGERS_REASONS)};
const may = (capability) => { if (!callerMay(capability)) throw { code: 'NOT_ALLOWED' }; };
/** To show to a person: in the decimals of the currency, and without the sign. */
const asText = (amount, currency) => Math.abs(Number(amount)).toFixed(decimalsOf(currency));
/** Which way the money goes: 1 when it is received from a customer or paid to a supplier, -1 when it goes back. */
const wayOf = ({ kind }) => (['received', 'paid'].includes(kind) ? 1 : -1);
const linesOf = (id) => ctx.api.object(PAYMENT + '_line').find({ where: { [OF_PAYMENT]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000 });
/** Rule 65: by due date, without one by date, then by number; deposits after everything else, those of one payment in line order. */
const inTurnToPay = (items) => {
  const key = (item) => [item.kind === 'deposit' ? 1 : 0, dayIn(item.due_date ?? item.item_date), item.source_document_number, item.source_line_number ?? 0];
  return items.map((item) => ({ item, key: key(item) })).sort((a, b) => {
    const at = a.key.findIndex((part, i) => part !== b.key[i]);
    return at < 0 ? 0 : a.key[at] < b.key[at] ? -1 : 1;
  }).map(({ item }) => item);
};
`;
};
const ON_RECORD = `if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };`;
const ON_TICKED = `if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };`;

const withMatching = (side: Side, source: string) => postingBody(ORDERS + BEHIND + DECIMALS_OF + AMOUNTS + MATCHING + of(side) + source);
/** What the shared texts throw. The platform wants all of it declared, also what a button never gets to: goods are not posted here. */
const SHARED = [...POSTING_REFUSALS, 'DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'MONEY_BUSY', 'ACCOUNTS_CLOSED'] satisfies RefusalCode[];

/**
 * Rules 62 to 64. The lines are read after the payment has been taken: from then on nobody changes them (rule 8).
 *
 * What the payment settles comes in line order, each first from what is used, in line order too, and then from the payment itself.
 */
const POST = `${ON_RECORD}
may('erp_enter_money');
const id = ctx.recordId;
return settle(ctx.record.payment_number, async () => {
  const Payment = ctx.api.object(PAYMENT);
  const posted = await takeDocument(PAYMENT, id, 'draft', 'posted');
  const payment = await Payment.findOne({ where: { id } });
  if (!payment) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { payment_number: document, currency, [PARTY]: party } = payment;
  if (!posted) throw { code: 'ALREADY_POSTED', params: { document } };
  const [date, today] = [dayIn(payment.payment_date), dayIn(payment.today)];
  refuseFuture(date, today);
  await refuseClosedAccounts(date);
  const lines = await linesOf(id);
  if (lines.length > 500) throw { code: 'TOO_MANY_LINES', params: { document, lines: String(lines.length) } };
  if (lines.some((line) => Number(line.written_off) > 0 && line[OPEN_ITEM] && FOR_MANAGER.includes(line.write_off_reason)) && !callerMay('erp_manage_money'))
    throw { code: 'MONEY_FOR_MANAGER', reason: 'writing_off' };

  const { orders } = await takeBehind({ orders: [{ object: ORDER, ids: lines.map((line) => line.order).filter(Boolean) }] });
  const books = await openBooks(ITEM, lines.map((line) => line[OPEN_ITEM]));
  const reversed = await itemsReversed(books.items.values());
  const parties = await byId('erp_' + PARTY, [party, ...[...books.items.values(), ...orders.values()].map((one) => one[PARTY])], ['name']);
  const account = await ctx.api.object('erp_money_account').findOne({ where: { id: payment.money_account } });

  const way = wayOf(payment);
  const amount = inCoins(payment.amount ?? 0, currency);
  const found = [];
  if (amount <= 0n) found.push({ reason: 'amount' });
  // The account may have got another currency since the payment was saved.
  if (account && account.currency !== currency && !(payment.account_currency === account.currency && Number(payment.account_amount) > 0))
    found.push({ reason: 'account_amount', params: { currency: account.currency } });
  const seen = new Set();
  const [paying, used] = [[], []];
  let inAdvance = 0n;
  for (const line of lines) {
    const [item, order] = [books.items.get(line[OPEN_ITEM]), orders.get(line.order)];
    const number = item ? item.source_document_number : order?.order_number;
    const refuse = (reason, params) => found.push({ reason, params: { line: String(line.line_number), item: number, order: number, ...params } });
    if (!item && !order) { refuse('names_nothing', { item: '', order: '' }); continue; }
    if (item && order) { refuse('names_two'); continue; }
    const one = item ?? order;
    if (seen.has(one.id)) { refuse(item ? 'item_twice' : 'order_twice'); continue; }
    seen.add(one.id);
    if (one[PARTY] !== party) { refuse('other_party', { other_party: parties.get(one[PARTY])?.name ?? '', party: parties.get(party)?.name ?? '' }); continue; }
    if (one.currency !== currency) { refuse('other_currency', { other_currency: one.currency, currency }); continue; }
    const [coins, less] = [inCoins(line.amount ?? 0, currency), inCoins(line.written_off ?? 0, currency)];
    if (coins <= 0n) { refuse('line_amount'); continue; }
    if (order) {
      const live = order.status === 'confirmed' || order.status === 'closed' || (order.status === 'draft' && order.first_confirmed_at);
      if (way < 0) refuse('order_paid_back');
      else if (!live) refuse('order_state');
      else if (less > 0n) refuse('written_off_order');
      inAdvance += coins;
      continue;
    }
    if (reversed.has(item.id)) { refuse('reversed'); continue; }
    const open = books.openOn(item);
    const most = inCoins(Math.abs(open), currency);
    const texts = { amount: asText(line.amount, currency), open: asText(open, currency), written_off: asText(line.written_off ?? 0, currency) };
    if (coins > most) { refuse('more_than_open', texts); continue; }
    if (less > 0n && coins + less > most) { refuse('with_written_off', texts); continue; }
    if (less > 0n && !line.write_off_reason) { refuse('why', texts); continue; }
    (open * way > 0 ? paying : used).push({ line, item, coins });
  }
  const sum = (some) => some.reduce((all, { coins }) => all + coins, 0n);
  if (!found.length) {
    const net = sum(paying) + inAdvance - sum(used);
    const texts = (coins) => asText(fromCoins(coins, currency), currency);
    if (sum(used) > sum(paying)) found.push({ reason: 'used_too_much', params: { used: texts(sum(used)), paying: texts(sum(paying)) } });
    else if (net > amount) found.push({ reason: 'lines_too_much', params: { lines: texts(net), amount: texts(amount) } });
  }
  if (found.length) refuseAll('PAYMENT_NOT_POSTED', found, { document });

  // Rule 63: one open item for each order, and one for everything else.
  const rest = amount - inAdvance;
  const own = rest === 0n ? null : books.add({ kind: 'payment', party, currency, date, amount: -way * fromCoins(rest, currency) });
  for (const line of lines) if (line.order)
    books.add({ kind: 'deposit', party, currency, date, amount: -Number(line.amount), order: line.order, source_line_number: line.line_number });
  const last = new Map();
  const set = (one, other, coins) => {
    const day = books.match(one.item, other.item, fromCoins(coins, currency));
    for (const { line } of [one, other]) if (line && !(last.get(line) > day)) last.set(line, day);
  };
  const usable = used.map((one) => ({ ...one }));
  for (const one of paying) {
    let still = one.coins;
    for (const other of usable) {
      const coins = still < other.coins ? still : other.coins;
      if (coins === 0n) continue;
      set(one, other, coins);
      still -= coins;
      other.coins -= coins;
    }
    if (still > 0n) set(one, { item: own }, still);
  }
  for (const { line, item } of [...paying, ...used].sort((a, b) => a.line.line_number - b.line.line_number))
    if (Number(line.written_off) > 0) books.writeOff(item, line.written_off, line.write_off_reason, last.get(line));

  const source = { source_object: PAYMENT, source_record: id, source_document_number: document, reference: payment.reference };
  await books.writeItems(source);
  await books.writeEntries(source);
  await Payment.update({ id, posted_at: new Date().toISOString() });
  return {};
});
`;

/**
 * Rule 68. The new payment has the amount and the kind of the original, and its status says that it takes it back, as the quantities of a movement that reverses another one.
 * It has no lines: what they named is open again, and an order may have been cancelled since (rule 30).
 */
const REVERSE = `${ON_RECORD}
may('erp_manage_money');
const id = ctx.recordId;
return settle(ctx.record.payment_number, async () => {
  const Payment = ctx.api.object(PAYMENT);
  const taken = await takeDocument(PAYMENT, id, 'posted', 'reversed');
  const original = await Payment.findOne({ where: { id } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { payment_number: document, status, kind, money_account, method, reference, currency, amount, account_amount, note, [PARTY]: party } = original;
  if (!taken) {
    if (status === 'reversal') throw { code: 'IS_A_REVERSAL', reason: 'money', params: { document } };
    throw { code: status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
  }
  const [today, document_date] = [dayIn(original.today), dayIn(original.payment_date)];
  const date = input.payment_date || today;
  if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
  refuseFuture(date, today);
  await refuseClosedAccounts(date);

  const books = await booksOfDocument(ITEM, { source_object: PAYMENT, source_record: id });
  // After what it waits for: from its number on nobody else can save a new payment until this is done.
  const reversal = await Payment.insert({
    status: 'reversal', reverses: id, kind, [PARTY]: party, payment_date: date, money_account, method, reference, currency, amount, account_amount, note, posted_at: new Date().toISOString(),
  });
  books.reverse({ date, today });
  const source = { source_object: PAYMENT, source_record: reversal.id, source_document_number: reversal.payment_number, reference };
  await books.writeItems(source);
  await books.writeEntries(source);
  return { id: reversal.id, payment_number: reversal.payment_number };
});
`;

/** The button of a draft: open items by due date, on new lines, until the amount is used. What is on this payment or on another draft already is left out. */
const PROPOSE = `${ON_RECORD}
may('erp_enter_money');
const id = ctx.recordId;
return ctx.api.transaction(async () => {
  const Payment = ctx.api.object(PAYMENT);
  const Line = ctx.api.object(PAYMENT + '_line');
  const taken = await takeDocument(PAYMENT, id, 'draft', 'draft');
  const payment = await Payment.findOne({ where: { id } });
  if (!payment) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!taken) throw { code: 'ALREADY_POSTED', params: { document: payment.payment_number } };
  const { currency, [PARTY]: party } = payment;
  const way = wayOf(payment);
  const lines = await linesOf(id);
  const named = await byId(ITEM, lines.map((line) => line[OPEN_ITEM]), ['open_amount']);
  // As Post counts them: what is used pays as well.
  const net = lines.reduce((sum, line) => {
    const coins = inCoins(line.amount ?? 0, currency);
    return Number(named.get(line[OPEN_ITEM])?.open_amount) * way < 0 ? sum - coins : sum + coins;
  }, 0n);
  let left = inCoins(payment.amount ?? 0, currency) - net;
  if (left <= 0n) return { outcome: 'used_up' };

  const open = [];
  for (let some; !some || some.length === 1000; open.push(...some))
    some = await ctx.api.object(ITEM).find({
      where: { [PARTY]: party, currency, open_amount: way > 0 ? { $gt: 0 } : { $lt: 0 }, ...(some ? { id: { $gt: some[some.length - 1].id } } : {}) }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
    });
  const held = new Map(); // on other drafts
  const drafts = new Set();
  for (const some of inChunks(open.filter((item) => !named.has(item.id)).map((item) => item.id), 100)) {
    const theirs = await Line.find({ where: { [OPEN_ITEM]: { $in: some } }, limit: 5000 });
    const payments = await byId(PAYMENT, theirs.map((line) => line[OF_PAYMENT]), ['status', 'payment_number']);
    for (const line of theirs) {
      const { status, payment_number } = payments.get(line[OF_PAYMENT]) ?? {};
      if (status !== 'draft') continue;
      held.set(line[OPEN_ITEM], (held.get(line[OPEN_ITEM]) ?? 0n) + inCoins(line.amount ?? 0, currency) + inCoins(line.written_off ?? 0, currency));
      drafts.add(payment_number);
    }
  }
  const added = [];
  let full = false; // more is open than the lines that are posted at once can name
  let line_number = Number(payment.last_line_number ?? 0);
  for (const item of inTurnToPay(open.filter((one) => !named.has(one.id)))) {
    if (left <= 0n) break;
    const free = inCoins(Math.abs(item.open_amount), currency) - (held.get(item.id) ?? 0n);
    if (free <= 0n) continue;
    if (lines.length + added.length >= 500) { full = true; break; }
    const coins = free < left ? free : left;
    left -= coins;
    added.push({ [OF_PAYMENT]: id, [PARTY]: party, line_number: ++line_number, [OPEN_ITEM]: item.id, amount: fromCoins(coins, currency) });
  }
  if (!added.length && !full) {
    const params = { party: (await byId('erp_' + PARTY, [party], ['name'])).get(party)?.name ?? '', currency };
    if (drafts.size) refuseAll('NOTHING_TO_PAY', [{ reason: 'drafts', params: { drafts: [...drafts].sort().join(', ') } }], params, null);
    throw { code: 'NOTHING_TO_PAY', params };
  }
  // Numbered, so that the hook of the line has nothing to do for them.
  for (const some of inChunks(added, 100)) await Line.insert(some);
  await Payment.update({ last_line_number: line_number }, { multi: true, where: { id } });
  return full ? { outcome: 'full' } : {};
}, { require: true });
`;

/** Rule 65. */
const MATCH = `${TICKED}${ON_TICKED}
may('erp_enter_money');
return ctx.api.transaction(async () => {
  const books = await openBooks(ITEM, ticked);
  const items = [...books.items.values()];
  if (new Set(items.map((item) => item[PARTY])).size > 1) throw { code: 'NOT_MATCHED', reason: 'two_parties' };
  if (new Set(items.map((item) => item.currency)).size > 1) throw { code: 'NOT_MATCHED', reason: 'two_currencies' };
  await refuseSettled('NOT_MATCHED', books);
  const above = inTurnToPay(items.filter((item) => books.openOn(item) > 0));
  const below = inTurnToPay(items.filter((item) => books.openOn(item) < 0));
  if (!above.length || !below.length) throw { code: 'NOT_MATCHED', reason: 'one_side' };
  for (const one of above) for (const other of below) books.match(one, other);
  await books.writeItems();
  await books.writeEntries();
  return {};
}, { require: true });
`;

/** Rule 64: all that is still open on each of the ticked ones, or of a single one the amount that is typed. */
const WRITE_OFF = `${TICKED}${ON_TICKED}
may('erp_enter_money');
if (FOR_MANAGER.includes(input.reason) && !callerMay('erp_manage_money')) throw { code: 'MONEY_FOR_MANAGER', reason: 'writing_off' };
const today = dayOf(new Date());
return ctx.api.transaction(async () => {
  const books = await openBooks(ITEM, ticked);
  await refuseSettled('NOT_WRITTEN_OFF', books);
  const items = [...books.items.values()];
  const typed = input.amount === '' ? null : input.amount ?? null;
  if (typed !== null) {
    if (items.length > 1) throw { code: 'NOT_WRITTEN_OFF', reason: 'one_amount' };
    const [{ currency, source_document_number }] = items;
    const open = books.openOn(items[0]);
    refuseDecimals(typed, currency);
    if (!(typed > 0)) throw { code: 'NOT_WRITTEN_OFF', reason: 'amount' };
    if (typed > Math.abs(open))
      throw { code: 'NOT_WRITTEN_OFF', reason: 'more_than_open', params: { item: source_document_number, amount: asText(typed, currency), open: asText(open, currency) } };
  }
  for (const item of items) books.writeOff(item, typed ?? Math.abs(books.openOn(item)), input.reason, today);
  await books.writeItems();
  await books.writeEntries();
  return {};
}, { require: true });
`;
const SETTLED = `
/** What of the ticked ones has nothing left to settle: somebody else may have been faster. */
const refuseSettled = async (code, books) => {
  const reversed = await itemsReversed(books.items.values());
  const found = [];
  for (const item of inTurnToPay([...books.items.values()])) {
    const params = { item: item.source_document_number };
    if (reversed.has(item.id)) found.push({ reason: 'reversed', params });
    else if (books.openOn(item) === 0) found.push({ reason: 'nothing_open', params });
  }
  if (found.length) refuseAll(code, found);
};
`;

/** Rule 66. The two entries of a match never change, so what has to be held is known from the start. */
const UNDO = `${ON_RECORD}
may('erp_enter_money');
const today = dayOf(new Date());
return ctx.api.transaction(async () => {
  const entry = await ctx.api.object(ENTRY).findOne({ where: { id: ctx.recordId } });
  if (!entry) throw { code: 'DOCUMENT_NOT_FOUND' };
  const params = { document: entry.source_document_number };
  if (entry.kind === 'posted') throw { code: 'NOT_UNDONE', params };
  if (entry.reverses) throw { code: 'NOT_UNDONE', reason: 'is_undo', params };
  if (entry.kind === 'written_off' && FOR_MANAGER.includes(entry.reason) && !callerMay('erp_manage_money')) throw { code: 'MONEY_FOR_MANAGER', reason: 'undoing' };
  const both = entry.kind === 'matched' ? (await entriesOfMatches(ITEM, [entry])).filter(({ reverses }) => !reverses) : [entry];
  const books = await openBooks(ITEM, both.map((one) => one[OPEN_ITEM]));
  if (books.entries.some(({ reverses }) => reverses === entry.id)) throw { code: 'NOT_UNDONE', reason: 'already', params };
  const reversal = [...books.items.values()].find(({ kind }) => kind === 'reversal');
  if (reversal) {
    const original = [...books.items.values()].find((item) => item !== reversal);
    throw { code: 'NOT_UNDONE', reason: 'reversal', params: { document: (original ?? reversal).source_document_number } };
  }
  books.undo(both, today);
  await books.writeItems();
  await books.writeEntries();
  return {};
}, { require: true });
`;

/** Body and refusals of each button. */
export const paymentButtons = (side: Side) => ({
  post: { body: withMatching(side, POST), refusals: refusals(...SHARED, 'ALREADY_POSTED', 'TOO_MANY_LINES', 'MONEY_FOR_MANAGER', 'PAYMENT_NOT_POSTED') },
  reverse: { body: withMatching(side, REVERSE), refusals: refusals(...SHARED, 'ALREADY_REVERSED', 'NOT_POSTED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY') },
  propose: { body: withMatching(side, PROPOSE), refusals: refusals(...SHARED, 'ALREADY_POSTED', 'NOTHING_TO_PAY') },
  match: { body: withMatching(side, SETTLED + MATCH), refusals: refusals(...SHARED, 'NOT_MATCHED') },
  writeOff: { body: withMatching(side, TYPED_AMOUNTS + SETTLED + WRITE_OFF), refusals: refusals(...SHARED, 'MONEY_FOR_MANAGER', 'AMOUNT_DECIMALS', 'NOT_WRITTEN_OFF') },
  undo: { body: withMatching(side, UNDO), refusals: refusals(...SHARED, 'MONEY_FOR_MANAGER', 'NOT_UNDONE') },
});
