import { describe, expect, it } from 'vitest';
import { dayAt } from './calendar';
import { createWorkshop, type Workshop } from './maintenance';
import { amiss, amissAfterCheck, rewritten, workshopBooksOf, type WorkshopBooks } from './maintenance-holds';
import { furnish, playWorkshop, WORKSHOP_KINDS, workplace, workshopStory, type WorkshopStep, type WorkshopStoryOptions } from './maintenance-story';

const TODAY = '2025-12-20';
const SEEDS = Array.from({ length: 8 }, (_, i) => i + 1);
const zoneOf = (seed: number) => ['UTC', 'Europe/Berlin', 'America/New_York', 'Pacific/Auckland'][seed % 4];
type Told = ReturnType<typeof playWorkshop>;

/** Plays a story from the beginning, the way a test of the app does. */
function retell(options: Omit<WorkshopStoryOptions, 'today'>, look: (workshop: Workshop, step: WorkshopStep, answer: Told) => void = () => {}) {
  const steps = workshopStory({ today: TODAY, ...options });
  let moment = steps[0].at;
  const workshop = createWorkshop({ timeZone: options.timeZone, now: () => moment });
  furnish(workshop, workplace(TODAY, options.meters));
  const answers = steps.map((step) => {
    expect(step.at).toBeGreaterThanOrEqual(moment);
    moment = step.at;
    const answer = playWorkshop(workshop, step);
    look(workshop, step, answer);
    return answer;
  });
  return { steps, answers, workshop };
}

describe('a year in a workshop', () => {
  it('is the same for the same seed', () => {
    const told = (seed: number) => workshopStory({ seed, today: TODAY, days: 60 });
    expect(told(7)).toEqual(told(7));
    expect(told(7)).not.toEqual(told(8));
  });

  it.each(SEEDS)('seed %i leaves everything as the rules promise', (seed) => {
    const timeZone = zoneOf(seed);
    let before: WorkshopBooks | undefined;
    let written = [0, 0];
    retell({ seed, timeZone }, (workshop, step, answer) => {
      const books = workshopBooksOf(workshop, step.at, timeZone);
      const lengths = [workshop.ledger().length, workshop.workshopNotices().length];
      // A refused step leaves no trace.
      if (!answer.ok) expect([{ ...books, now: before!.now }, lengths]).toEqual([before, written]);
      expect(amiss(books)).toEqual([]);
      if (step.do === 'check') expect(amissAfterCheck(books)).toEqual([]);
      if (before) expect(rewritten(before, books)).toEqual([]);
      before = books;
      written = lengths;
    });
  });

  it('is full of everything between them, and meets every reason to refuse', () => {
    const met = new Set<number | string>();
    const accepted = new Set<string>();
    let [all, refused] = [0, 0];
    for (const seed of SEEDS) {
      const { workshop } = retell({ seed, timeZone: zoneOf(seed) }, (workshop, step, answer) => {
        all++;
        if (!answer.ok) {
          refused++;
          met.add(answer.rule);
          return;
        }
        accepted.add(step.do);
        if ('repair' in answer && answer.repair) accepted.add('a repair from a step');
        if ('drafts' in answer && answer.drafts?.length) accepted.add('drafts of a cancelled job');
        if ('there' in answer && answer.there?.length) accepted.add(`${step.do}, with one there`);
        if (step.do === 'finish' || step.do === 'cancel') {
          const { due, doneOn, cancelledOn, cancelledWhenDue, certificateRequired, plan: id } = workshop.job(step.job);
          const plan = id === null ? null : workshop.plan(id);
          const day = doneOn ?? cancelledOn!;
          if (due !== null) accepted.add(`${step.do}, ${day < due ? 'early' : day > due ? 'late' : 'in time'}`);
          if (cancelledWhenDue !== null) accepted.add(`cancel, ${cancelledWhenDue ? '' : 'not '}due`);
          if (step.do === 'cancel' && plan?.active === false) accepted.add('cancel, while the plan rests');
          if (step.do === 'finish' && plan && certificateRequired !== (plan.certificate ?? false)) accepted.add('finish, with another certificate than the plan');
          if (step.do === 'finish' && step.how.runsAgain !== undefined) accepted.add('runs again with a job');
        }
      });
      for (const { overdue } of workshop.jobs().map((id) => workshop.job(id))) if (overdue) accepted.add('overdue');
      const months = new Set(workshop.standstillsByMonth().map(({ month }) => month));
      expect(months.size).toBeGreaterThan(8);
    }
    // Of stage 1's rules, only those that an issue may meet.
    expect([...met].filter((rule) => typeof rule === 'string' || rule > 150).sort()).toEqual([151, 155, 159, 162, 163, 164, 166, 167, 169, 170, 172, 'document', 'role'].sort());
    expect([...accepted].sort()).toEqual([
      'a repair from a step', 'add a part', 'add a step', 'ask for parts', 'cancel', 'cancel, due', 'cancel, early', 'cancel, in time', 'cancel, late', 'cancel, not due',
      'cancel, while the plan rests',
      'change a plan', 'check', 'correct a standstill', 'delete a machine', 'delete a movement', 'delete a standstill', 'drafts of a cancelled job', 'edit a job',
      'enter a machine', 'enter a standstill', 'finish', 'finish, early', 'finish, in time', 'finish, late', 'finish, with another certificate than the plan', 'make a job now', 'make a job now, with one there', 'overdue',
      'post', 'remove a part', 'remove a step', 'reopen', 'report a fault', 'report a fault, with one there', 'reverse', 'runs again', 'runs again with a job', 'save a job',
      'save a movement', 'set a step', 'stands still', 'start', 'switch a machine',
    ]);
    expect(refused / all).toBeLessThan(0.15);
  });

  it('holds nothing that is refused when refusals are off', () => {
    for (const seed of SEEDS) {
      const { steps, answers } = retell({ seed, kinds: { refusals: false } });
      expect(steps.length).toBeGreaterThan(600);
      expect(answers.filter((answer) => !answer.ok)).toEqual([]);
    }
  });

  it('holds only the kinds that are switched on', () => {
    const off = Object.fromEntries(WORKSHOP_KINDS.map((kind) => [kind, false]));
    for (const seed of SEEDS) {
      const { steps, workshop } = retell({ seed, kinds: off });
      expect([...new Set(steps.map((step) => step.do))].sort()).toEqual(['check', 'edit a job', 'finish', 'set a step', 'start']);
      expect(workshop.standstills()).toEqual([]);
      expect(workshop.movements()).toEqual([]);
      expect(steps.filter((step) => step.do === 'finish' && step.how.day !== undefined && step.how.day !== dayAt(step.at, 'UTC'))).toEqual([]);
    }
  });
});
