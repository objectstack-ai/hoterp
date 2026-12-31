import { createModel, type Model } from '../oracle/model';
import { play, settle, story, world, type AnyStep, type World } from '../oracle/story';

/** What posts a document, or takes one back with another. */
export const POSTS: ReadonlySet<string> = new Set([
  'post', 'reverse', 'post document', 'reverse document', 'post material issue', 'post report', 'report work', 'reverse made',
  'post money bill', 'reverse money bill', 'post payment', 'reverse payment', 'cost entry', 'reverse cost entry',
] satisfies AnyStep['do'][]);
/** How many of these a story has, those that are refused too (docs/company-test/design.md, *3. Random*). */
export const POSTINGS = 150;

/** The company of a story, with everything that its steps may be about. */
export const worldOf = (today: string): World => world(today, true, true, true, true);
/** The second calculation of such a company, on the clock `now`. */
export const secondCalculation = (now: () => number): Model => createModel({ now, billing: true, costs: true, workOrderCosts: true, outsideWorkCosts: true, workOrderReservations: true });

/**
 * The story of a seed on a day: orders, requests, work orders, inspections, holds, bills, payments and costs at once, as far as its 150th posting. Left out are counts, which the design does not ask for; new versions of a bill of materials and released work orders that are reopened and changed, which test/making tells;
 * a second day; and closing the accounts, with the exports that follow, because on the real clock the app does it only when nothing was posted in the last two minutes.
 */
export const storyOf = (seed: number, today: string): AnyStep[] => {
  const steps = story({
    seed, today, length: 900,
    kinds: { count: false, 'next day': false },
    trade: true, requests: true,
    making: { bills: false, 'changed orders': false }, workOrderReservations: true, makeMissing: true,
    money: { 'closed accounts': false, exports: false, 'brought over': true }, costs: { 'closed accounts': false, exports: false },
    quality: { 'back from a hold': true, 'back from the workshop': true, 'missing while it waits': true },
  });
  let postings = 0;
  const last = steps.findIndex(({ do: what }) => POSTS.has(what) && ++postings === POSTINGS);
  if (last < 0) throw new Error(`The story of seed ${seed} has only ${postings} postings`);
  return steps.slice(0, last + 1);
};
