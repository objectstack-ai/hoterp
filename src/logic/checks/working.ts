import type { AppRecord } from '@objectstack/spec/data';
import type { JobContext } from '@objectstack/spec/system';
import { rowsOf, type Ctx } from '../context.js';
import { dayOf } from '../days.js';
import { companyCurrency, type Organization } from '../exchange-rates.js';
import { askForCheck, checkNow, lastDone, LATE, own, type Check } from './asking.js';
import { VERSION } from '../version.js';
import { FAMILIES, familyOf, LINES, type Family } from './families.js';
import { numbersOf, openKey, rowOf } from './noting.js';
import { inLedger, linesOf, valuedItems, type Looked, type Which } from './looking.js';
import { tellNews, tellThatNoneEnds } from './telling.js';

/**
 * The job that works a check: rules 402 to 405 of docs/stages/07/design.md.
 *
 * - It reads a page of records and their sources at a time and holds nothing meanwhile, so people go on posting. What differs is taken, one record in one transaction, and looked at once more (`settle`).
 * - One check at a time for each company, by the unique `slot`. `attempt` goes up whenever somebody takes the check, takes it over or gives it up, and every write of an attempt asks for its own number. So one that
 *   was given up, and does not know, writes nothing any more.
 * - A server that stops leaves the check as it was. Without a sign of life for ten minutes the next run of the job begins it again from the start; after the third beginning it has failed.
 */
type Difference = AppRecord<'erp_difference'>;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const LONGEST_SILENCE = 10 * MINUTE;
const MOST_TRIES = 3;
/** A posting says when it was made and can be seen only when it is done: the lines of what was posted so long before the last check began are looked at again. */
const STILL_NEW = 2 * MINUTE;
/** Thrown by an attempt that is no longer the one in force. It just stops. */
const GIVEN_UP = { givenUp: true };
const now = () => new Date().toISOString();
const ago = (time: number) => new Date(Date.now() - time).toISOString();
const Checks = (ctx: Ctx) => ctx.api.object('erp_check');
const inForce = (check: Check) => ({ id: check.id, slot: 'now', attempt: check.attempt });

/** The companies of the installation. A job runs for none of them. */
export const organizations = async (ctx: Ctx): Promise<Organization[]> => {
  const all = (await rowsOf(ctx, 'sys_organization').find({ fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 })).map(({ id }) => id as string);
  return all.length ? all : [null];
};
/** Where a company is. A job is told the time zone of the only one; where there are several, each has its setting. */
const timezoneOf = async (ctx: Ctx, organization: Organization, isOnly: boolean): Promise<string> =>
  isOnly ? ctx.timezone : (await ctx.api.object('sys_setting').findOne({ where: { namespace: 'localization', key: 'timezone', scope: 'tenant', ...own(organization) } }))?.value || ctx.timezone;

// ---- At night ----

/** The night that a moment belongs to, as its day: from three o'clock on, where the company is, that of the day, and before three that of the day before. Where three comes twice or not at all it is the first moment at or after three. */
export const nightOf = (timezone: string, moment: Date) => {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: timezone || 'UTC', hour: 'numeric', hourCycle: 'h23' }).format(moment));
  const day = dayOf({ timezone }, moment);
  return hour >= 3 ? day : new Date(Date.parse(day) - DAY).toISOString().slice(0, 10);
};
/**
 * Looks every ten minutes whether it has struck three and nothing has checked since. So a night on which the server was down is made up for when it starts again. An update by itself asks for none: until there was a
 * check, the first run of this job says since when.
 */
export const askAtNight = async (ctx: JobContext) => {
  const all = await organizations(ctx);
  for (const organization of all) {
    const timezone = await timezoneOf(ctx, organization, all.length === 1);
    const [last] = await Checks(ctx).find({ where: own(organization), orderBy: [{ field: 'asked_at', order: 'desc' }], fields: ['asked_at', 'ended_at'], limit: 1 });
    if (last && !last.ended_at) continue; // it is as good
    const [first] = last ? [] : await ctx.api.object('sys_job_run').find({ where: { job_name: 'erp_ask_for_check_at_night', completed_at: { $ne: null } }, orderBy: [{ field: 'completed_at', order: 'asc' }], fields: ['completed_at'], limit: 1 });
    const since = last ? last.ended_at : first?.completed_at;
    if (since && nightOf(timezone, new Date(since)) < nightOf(timezone, new Date())) await askForCheck(ctx, { organization, why: 'night', by: null });
  }
};

// ---- One check at a time ----

/** Ends the check, whatever came of it, and asks for the one that is to follow. False when somebody else has it by now. */
const end = async (ctx: Ctx, check: Check, organization: Organization, outcome: object) => {
  const ended = await Checks(ctx).update({ ...outcome, slot: null, ended_at: now(), attempt: check.attempt! + 1 }, { multi: true, where: inForce(check) });
  if (ended !== 1) return false;
  const { followed, followed_for } = (await Checks(ctx).findOne({ where: { id: check.id }, fields: ['id', 'followed', 'followed_for'] }))!;
  if (followed) await askForCheck(ctx, { organization, why: 'button', by: followed_for ?? null });
  return true;
};
/** After the third beginning the check has failed. Before that the next run of the job begins it again. */
const giveUp = async (ctx: JobContext, check: Check, organization: Organization, why: { failed_because: 'stopped' | 'error'; error?: string }) => {
  if (check.tries! < MOST_TRIES) return void (await Checks(ctx).update({ sign_of_life: null, attempt: check.attempt! + 1 }, { multi: true, where: inForce(check) }));
  if (await end(ctx, check, organization, { status: 'failed', ...why })) await tellThatNoneEnds(ctx, check, organization, 'failed');
};
/** The check to work on, taken for this run, or null when there is nothing to do or somebody else is at it. */
const takeCheck = async (ctx: JobContext, organization: Organization): Promise<Check | null> => {
  const check = await checkNow(ctx, organization);
  if (!check) return null;
  if (check.status === 'running') {
    if (check.sign_of_life && Date.now() - new Date(check.sign_of_life).getTime() <= LONGEST_SILENCE) return null;
    if (check.tries! >= MOST_TRIES) {
      await giveUp(ctx, check, organization, { failed_because: 'stopped' });
      return null;
    }
  }
  const taken = { status: 'running' as const, attempt: check.attempt! + 1, tries: check.tries! + 1, began_at: now(), sign_of_life: now(), app_version: VERSION };
  return (await Checks(ctx).update(taken, { multi: true, where: inForce(check) })) === 1 ? { ...check, ...taken } : null;
};
/** Stops an attempt that is no longer in force. Inside a transaction it holds the check until that ends, so nobody gives it up meanwhile. */
const holdCheck = async (ctx: Ctx, check: Check) => {
  if ((await Checks(ctx).update({ sign_of_life: now() }, { multi: true, where: inForce(check) })) !== 1) throw GIVEN_UP;
};

// ---- What it finds ----

/** What one check has seen so far. */
interface Seen {
  check: Check;
  organization: Organization;
  currency: string | null;
  since: string | null;
  /** The open differences by kind and key. */
  open: Map<string, Difference>;
  /** Of the open ones, those whose number was there. */
  again: Set<string>;
  looked: number;
  found: number;
}

/**
 * Rule 404: takes the record, looks at its number once more, and only then writes what differs, or that an open difference is gone. `some` are numbers of one record. ⛔ One transaction for each record, or a check would
 * hold what people post.
 */
const settle = async (ctx: Ctx, seen: Seen, family: Family, some: Looked[]) => {
  const { check, organization, currency } = seen;
  const Differences = ctx.api.object('erp_difference');
  await ctx.api.transaction(async () => {
    await holdCheck(ctx, check);
    const there = await family.hold(ctx, some[0]);
    const again = there ? await family.look(ctx, own(organization), { $in: [family.idOf(some[0])] }, { currency }) : [];
    // An item that waits for the costing job by now is not looked at, and its difference stays as it is.
    if (family === FAMILIES.erp_item_cost && there && !(await valuedItems(ctx, own(organization), { $in: [some[0].item!] })).length) return;
    for (const one of some) {
      const open = seen.open.get(openKey(one));
      const found = again.find(({ kind, key }) => kind === one.kind && key === one.key);
      if (!found || found.same) {
        // Of the costs only: whoever pressed Rebuild has the costing job value the item anew.
        if (open) await Differences.update({ status: open.rebuilt_at ? 'rebuilt' : 'gone', open_key: null }, { multi: true, where: { id: open.id, status: 'open' } });
        continue;
      }
      seen.found++;
      if (open) await Differences.update({ ...numbersOf(found), looked_at: now() }, { multi: true, where: { id: open.id, status: 'open' } });
      else await Differences.insert({ ...(await rowOf(ctx, organization, found)), status: 'open', open_key: openKey(found), found_by: check.id, told: false });
    }
  }, { require: true });
};
/** Somebody posts for the record all the time. It is looked at by the next check. */
const isBusy = (error: any) => /_BUSY$/.test(error?.code ?? '');

const goOver = async (ctx: JobContext, seen: Seen, family: Family, alive: () => Promise<void>) => {
  const { organization, currency, open } = seen;
  const { lines } = family;
  for (let last = ''; ;) {
    const page = await rowsOf(ctx, family.pages).find({ where: { ...own(organization), ...family.where, ...(lines && inLedger(lines, seen.since)), id: { $gt: last } }, fields: ['id', ...(lines ? linesOf(lines) : [])], orderBy: [{ field: 'id', order: 'asc' }], limit: family.size });
    // Without an end the last page also has the sources of records that are not there any more.
    const which: Which = page.length < family.size ? { $gt: last } : { $gt: last, $lte: page[page.length - 1].id };
    const looked = await family.look(ctx, own(organization), which, { currency, ...(lines && { page, isWhole: !seen.since }) });
    seen.looked += looked.length;
    const records = new Map<string, Looked[]>();
    for (const one of looked) {
      if (one.same && !open.size) continue;
      const isOpen = open.has(openKey(one));
      if (isOpen) seen.again.add(openKey(one));
      if (!one.same || isOpen) records.set(one.key, [...(records.get(one.key) ?? []), one]);
    }
    for (const some of records.values()) {
      await settle(ctx, seen, family, some).catch((error) => { if (!isBusy(error)) throw error; });
      await alive();
    }
    await alive();
    if (page.length < family.size) return;
    last = page[page.length - 1].id;
  }
};

const work = async (ctx: JobContext, check: Check, organization: Organization) => {
  const last = check.all_lines ? undefined : await lastDone(ctx, organization);
  const seen: Seen = {
    check, organization, currency: await companyCurrency(ctx, organization), since: last?.began_at ? new Date(new Date(last.began_at).getTime() - STILL_NEW).toISOString() : null, open: new Map(), again: new Set(), looked: 0, found: 0,
  };
  for (let after = ''; ;) {
    const page = await ctx.api.object('erp_difference').find({ where: { ...own(organization), status: 'open', id: { $gt: after } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
    for (const one of page) seen.open.set(one.open_key!, one);
    if (page.length < 1000) break;
    after = page[page.length - 1].id;
  }
  let shown = Date.now();
  const alive = async () => {
    if (Date.now() - shown < 5000) return;
    await holdCheck(ctx, check);
    shown = Date.now();
  };
  for (const family of [...Object.values(FAMILIES), ...Object.values(LINES)]) await goOver(ctx, seen, family, alive);
  // A number that is no longer there, as a balance that was missing and of which nothing is left. ⛔ Not the costs of an item that waits, and not a line that was posted earlier.
  for (const [key, one] of seen.open) {
    if (seen.again.has(key) || one.kind === 'document_line' || one.object === 'erp_item_cost') continue;
    await settle(ctx, seen, familyOf(one as never), [{ ...one, same: false } as unknown as Looked]).catch((error) => { if (!isBusy(error)) throw error; });
  }
  if (await end(ctx, check, organization, { status: 'done', looked: seen.looked, found: seen.found })) await tellNews(ctx, check, organization);
};

/** Rule 406: whoever rebuilds an item in the costs has the costing job value it anew. This sees when that is done and both numbers agree, so that nobody waits for the next check. Where they still differ it stays open. */
const finishRebuiltCosts = async (ctx: Ctx, organization: Organization) => {
  const Differences = ctx.api.object('erp_difference');
  const waiting = await Differences.find({ where: { ...own(organization), status: 'open', object: 'erp_item_cost', rebuilt_at: { $ne: null } }, orderBy: [{ field: 'rebuilt_at', order: 'asc' }], limit: 500 });
  if (!waiting.length) return;
  const looked = await FAMILIES.erp_item_cost.look(ctx, own(organization), { $in: waiting.map(({ item }) => item!) }, { currency: await companyCurrency(ctx, organization) });
  for (const { id, kind, key } of waiting)
    if (looked.some((one) => one.same && one.kind === kind && one.key === key)) await Differences.update({ status: 'rebuilt', open_key: null, looked_at: now() }, { multi: true, where: { id, status: 'open' } });
};

/** Looks every minute for a check that waits or was given up, and works it. What nobody needs any more goes. */
export const workOnChecks = async (ctx: JobContext) => {
  for (const organization of await organizations(ctx)) {
    await finishRebuiltCosts(ctx, organization);
    const there = await checkNow(ctx, organization);
    if (there && Date.now() - new Date(there.asked_at!).getTime() >= LATE) await tellThatNoneEnds(ctx, there, organization, 'late');
    const check = await takeCheck(ctx, organization);
    if (!check) continue;
    try {
      await work(ctx, check, organization);
    } catch (error: any) {
      if (error === GIVEN_UP || error?.givenUp) continue;
      const why = String(error?.message ?? error?.code ?? error).slice(0, 1000);
      ctx.log.error(`A check of what is kept was stopped: ${why}`);
      await giveUp(ctx, check, organization, { failed_because: 'error', error: why });
    }
    const old = { ...own(organization), slot: null, asked_at: { $lt: ago(400 * DAY) } };
    if (await Checks(ctx).findOne({ where: old, fields: ['id'] })) await Checks(ctx).delete({ multi: true, where: old });
  }
};
