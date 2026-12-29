/**
 * The clock of a server that lives on a day of the story (docs/company-test/design.md, *Days*). Node loads this file before everything else, into the server, into every process that it
 * starts and into every thread, because `NODE_OPTIONS` says so (company.ts). It moves what `Date` says by a fixed number of milliseconds, so time goes on as it does for everybody.
 * ⛔ It leaves alone what measures how long something takes: timers and `performance`.
 * It does not reach `Intl.DateTimeFormat().format()` without a moment, a new `node:vm` context, or the `Date` header of an HTTP answer: they say the real day.
 */
const by = Number(process.env.COMPANY_CLOCK_MOVED_BY);
if (!Number.isFinite(by)) throw new Error('COMPANY_CLOCK_MOVED_BY has to say by how many milliseconds the clock is moved.');

const RealDate = Date;
const now = Date.now;
RealDate.now = () => now() + by;
// Without arguments a date is the moment it is, and `Date()` without `new` is that as a text. Everything else, also `instanceof` and a class that extends it, is that of the real one.
globalThis.Date = new Proxy(RealDate, {
  construct: (target, args, called) => Reflect.construct(target, args.length ? args : [target.now()], called),
  apply: (target) => new target(target.now()).toString(),
});
RealDate.prototype.constructor = globalThis.Date;
