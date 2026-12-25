/** The stories of `maintenance-story.ts` with `meters`. */
import { describe, expect, it } from 'vitest';
import { addDays, dayAt } from './calendar';
import { createWorkshop } from './maintenance';
import { amiss, amissAfterCheck, rewritten, workshopBooksOf } from './maintenance-holds';
import { isDueByRun } from './meters-holds';
import { isMeterStep } from './meters-story';
import { furnish, playWorkshop, workplace, workshopStory, type WorkshopStoryOptions } from './maintenance-story';

const TODAY = '2025-12-20';
const SEEDS = [1, 2, 3, 4, 5, 6];
const zoneOf = (seed: number) => ['UTC', 'Pacific/Auckland', 'America/New_York'][seed % 3];
const METER_KINDS = ['corrected readings', 'deleted readings', 'new meters', 'copied plans'] as const;

/** Plays a story, looks at everything after each step, and gives what happened in it, each with how often. */
function retell(options: Omit<WorkshopStoryOptions, 'today' | 'meters'>) {
  const { timeZone = 'UTC' } = options;
  const steps = workshopStory({ today: TODAY, meters: true, ...options });
  let moment = steps[0].at;
  const workshop = createWorkshop({ timeZone, now: () => moment });
  furnish(workshop, workplace(TODAY, true));
  const look = () => workshopBooksOf(workshop, moment, timeZone);
  const happened = new Map<string, number>();
  const say = (what: string) => void happened.set(what, (happened.get(what) ?? 0) + 1);
  let before = look();
  for (const step of steps) {
    moment = step.at;
    const answer = playWorkshop(workshop, step);
    const books = look();
    expect([...amiss(books), ...(step.do === 'check' ? amissAfterCheck(books) : []), ...rewritten(before, books)]).toEqual([]);
    say(answer.ok ? step.do : `refused: ${step.do}, ${answer.rule}`);
    if (!answer.ok) expect({ ...books, now: before.now }).toEqual(before);
    else {
      if (step.do === 'check') {
        for (const { plan: id, due, dueAt } of books.jobs.slice(before.jobs.length)) {
          if (dueAt === null) continue;
          const isByDate = due !== null && addDays(due, -workshop.plan(id!).daysBefore) <= dayAt(moment, timeZone);
          say(due === null ? 'made, by a run alone' : isDueByRun(books, id!) ? (isByDate ? 'made, by both' : 'made, by the run first') : 'made, by the date first');
        }
        for (const [index, { overdue, due, dueAt }] of before.jobs.entries()) {
          if (!overdue && books.jobs[index].overdue && (due === null || due >= dayAt(moment, timeZone))) say('overdue by the run alone');
          if (overdue && !books.jobs[index].overdue && dueAt !== null) say('not overdue any more');
        }
      }
      if (step.do === 'cancel' && workshop.job(step.job).dueAt !== null) say(`cancelled with a run, ${workshop.job(step.job).cancelledWhenDue ? '' : 'not '}due`);
      if (step.do === 'finish' && step.how.reading !== undefined) say(step.how.day === undefined ? 'finished with a reading' : 'finished with a reading, with a day');
      if (step.do === 'reopen' && before.jobs.find(({ id }) => id === step.job)!.reading !== null) say('reopened, and a reading gone');
      if (step.do === 'correct a reading') {
        const [now, then] = [books, before].map(({ jobs }) => jobs.map(({ dueAt }) => dueAt).join());
        const plans = [books, before].map((all) => all.plans.map(({ nextDueAt }) => nextDueAt).join());
        say(now !== then ? 'corrected, and an unfinished job moved' : plans[0] !== plans[1] ? 'corrected, and only the plan moved' : 'corrected, and nothing moved');
      }
      if (step.do === 'copy a plan') {
        const { plans, leftOut } = answer as { plans: string[]; leftOut: string[] };
        if (plans.length > 0) say('copied');
        if (leftOut.length > 0) say('left out of a copy');
      }
      if (step.do === 'delete a reading' && before.readings.length - books.readings.length === 2) say('took back a new meter');
    }
    before = books;
  }
  const refused = [...happened].filter(([what]) => what.startsWith('refused')).reduce((sum, [, times]) => sum + times, 0);
  return { steps, workshop, happened, refused };
}

describe('a year in a workshop with meters', () => {
  const happened = new Map<string, number>();

  it.each(SEEDS)('seed %i leaves everything as the rules promise', (seed) => {
    const told = retell({ seed, days: 200, timeZone: zoneOf(seed) });
    for (const [what, times] of told.happened) happened.set(what, (happened.get(what) ?? 0) + times);
    expect(told.refused / told.steps.length).toBeLessThan(0.15);
  }, 60_000);

  it('is full of everything between them, and meets every reason to refuse', () => {
    const missing = [
      'made, by a run alone', 'made, by the run first', 'made, by the date first', 'overdue by the run alone', 'not overdue any more',
      'finished with a reading', 'finished with a reading, with a day', 'reopened, and a reading gone', 'cancelled with a run, due', 'cancelled with a run, not due',
      'enter a reading', 'delete a reading', 'took back a new meter', 'replace a meter', 'copied', 'left out of a copy',
      'corrected, and an unfinished job moved', 'corrected, and only the plan moved', 'corrected, and nothing moved',
      'refused: enter a reading, 151', 'refused: enter a reading, 152', 'refused: delete a reading, 154', 'refused: delete a reading, role',
      'refused: correct a reading, 152', 'refused: correct a reading, 154', 'refused: correct a reading, role', 'refused: replace a meter, 152', 'refused: replace a meter, role',
      'refused: copy a plan, 155', 'refused: copy a plan, role', 'refused: change a plan, 155', 'refused: finish, 152', 'refused: finish, 164',
    ].filter((what) => !happened.has(what));
    expect(missing).toEqual([]);
  });

  it('holds nothing that is refused when refusals are off, and only the kinds that are switched on', () => {
    for (const seed of SEEDS.slice(0, 2)) {
      const { refused, happened } = retell({ seed, days: 120, kinds: { refusals: false } });
      expect([refused, happened.has('replace a meter')]).toEqual([0, true]);
      const off = Object.fromEntries(METER_KINDS.map((kind) => [kind, false]));
      const { steps } = retell({ seed, days: 60, kinds: { ...off, refusals: false } });
      expect([...new Set(steps.map((step) => step.do))].filter((what) => isMeterStep({ do: what }))).toEqual(['enter a reading']);
    }
  });

  it('is the same for the same seed, and without meters has none of it', () => {
    const told = (more = {}) => workshopStory({ seed: 7, today: TODAY, days: 60, meters: true, ...more });
    expect(told()).toEqual(told());
    expect(told({ meters: false }).filter(isMeterStep)).toEqual([]);
  });
});
