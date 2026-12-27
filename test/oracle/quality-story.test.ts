import { describe, expect, it } from 'vitest';
import { booksOf, broken, takenFromReserved, type Books } from './holds';
import { brokenInMaking, makingBooksOf } from './making-holds';
import { createModel, type Answer, type Model } from './model';
import { brokenInQuality, qualityBooksOf } from './quality-holds';
import { parseDecimal } from './decimal';
import { ONLY_WHEN_ASKED, QUALITY_KINDS, QUALITY_STEPS } from './quality-story';
import { KINDS, play, settle, story, world, type AnyStep, type Kind, type StoryOptions } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
/** Without orders, with one of the two, and with both. */
const STAGES = [{}, { trade: true }, { making: true }, { trade: true, making: true }];
const stagesOf = (seed: number) => ({ seed, length: 260, ...STAGES[seed % STAGES.length] });

/** Plays a story with inspections from the beginning, the way a posting card's test does. */
function retell(options: Omit<StoryOptions, 'today'>, look: (model: Model, step: AnyStep, answer: Answer) => void = () => {}) {
  const steps = story({ today: TODAY, quality: true, ...options });
  const moments: number[] = [];
  const places = world(TODAY, Boolean(options.trade), Boolean(options.making), Boolean(options.money), options.quality !== false);
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment, billing: Boolean(options.money), workOrderReservations: options.workOrderReservations });
  settle(model, places);
  const answers = steps.map((step) => {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    const answer = play(model, step, moments, places);
    look(model, step, answer);
    return answer;
  });
  return { steps, answers, model };
}
const state = (model: Model) => {
  const { making, quality } = model;
  return JSON.stringify([
    model.ledger(), model.countings(), model.movements().map((id) => model.movement(id)), model.documents().map(model.document), model.orders().map((id) => model.order(id)),
    making.orders().map(making.order), making.issues().map(making.issue), making.reports().map(making.reportOf),
    quality.plans().map(quality.plan), quality.inspections().map(quality.inspection), quality.holds().map(quality.hold), quality.blocked(), quality.notices(),
  ]);
};

describe('random stories with inspections', () => {
  it('are the same for the same seed, and leave the stories without inspections as they were', () => {
    expect(story({ seed: 7, today: TODAY, making: true, quality: true })).toEqual(story({ seed: 7, today: TODAY, making: true, quality: true }));
    expect(story({ seed: 7, today: TODAY, making: true, quality: false })).toEqual(story({ seed: 7, today: TODAY, making: true }));
  });

  it.each(SEEDS)('seed %i leaves what the design promises', (seed) => {
    let before = '';
    let books: Books = { orders: [], documents: [], items: [], free: [] };
    retell(stagesOf(seed), (model, step, answer) => {
      const now = state(model);
      // Rule 5: a refused document leaves no trace.
      if (!answer.ok && before) expect(now, JSON.stringify(step)).toBe(before);
      before = now;
      const after = booksOf(model);
      expect([...brokenInQuality(qualityBooksOf(model)), ...broken(after), ...brokenInMaking(makingBooksOf(model))], JSON.stringify(step)).toEqual([]);
      // Rule 42, which lets goods be put aside, looked at and blocked.
      const mayTake = ['post count', 'next day', 'correct batch', 'hold goods', 'inspect goods', 'block batch'].includes(step.do) ||
        (step.do === 'post' && model.movement(step.movement).reason === 'scrap');
      if (!mayTake) expect(takenFromReserved(books, after), JSON.stringify(step)).toEqual([]);
      books = after;
    });
  });

  it('*Request What Is Missing* and *Make What Is Missing* ask for what waits only when its batch is expired or blocked (rule 218)', () => {
    const number = (value: string | null | undefined) => parseDecimal(value ?? '0')!;
    const met = new Set<string>();
    for (const seed of SEEDS) {
      let today = TODAY;
      retell({ seed, trade: true, requests: true, making: true, workOrderReservations: true, makeMissing: true, length: 300, quality: true }, (model, step, answer) => {
        if (step.do === 'next day') today = step.day;
        if (!answer.ok || (step.do !== 'request missing' && step.do !== 'make missing' && step.do !== 'request materials')) return;
        const { making, quality } = model;
        const { order: id } = step;
        const isWork = making.orders().includes(id);
        const lines = isWork
          ? making.order(id).materials.map(({ line, item, warehouse, stillNeeded, reserved }) => ({ line, item, warehouse, lacks: number(stillNeeded) - number(reserved) }))
          : model.order(id).lines.map(({ line, item, warehouse, open, reserved }) => ({ line, item, warehouse, lacks: number(open) - number(reserved) }));
        for (const { line, item, warehouse, lacks } of lines) {
          if (warehouse === null) continue;
          const isIts = (ref?: { order: string; line: number; isMaterial?: boolean } | null) => ref?.order === id && ref.line === line && Boolean(ref.isMaterial) === isWork;
          const purchases = model.orders().map((one) => model.order(one)).filter(({ kind }) => kind === 'purchase').flatMap((one) => one.lines.filter((other) => isIts(other.for)).map((other) => ({ ...other, order: one.id })));
          // How much a line that was never confirmed asks for depends on its unit.
          if (purchases.some(({ confirmed, request }) => !confirmed && request === null)) continue;
          const requests = model.requests().map((one) => model.request(one)).flatMap((one) => one.lines.filter((other) => isIts(other.for) && other.item === item).map((other) => (one.status === 'draft' ? number(String(other.quantity)) : number(other.open))));
          const works = making.orders().map(making.order).filter((one) => isIts(one.for) && one.product === item).map((one) => (one.revision === 0 && one.status === 'draft' ? number(one.quantity) : number(one.open)));
          const comes = [...purchases.filter((one) => one.item === item).map(({ open }) => number(open)), ...requests, ...works]
            // A draft may say anything.
            .reduce((all, one) => (one > 0n ? all + one : all), 0n);
          const waits = quality.inspections().map(quality.inspection).filter((one) => one.isGoods && one.item === item && ['open', 'in progress'].includes(one.status) && one.source !== null && model.documents().includes(one.source.document))
            .filter(({ source }) => {
              const document = model.document(source!.document);
              const from = document.lines.find((one) => one.line === source!.line)!;
              return document.kind === 'receipt' && isIts(model.order(from.order).lines.find((one) => one.line === from.orderLine)!.for);
            });
          const isExpired = (batch: string | null) => batch !== null && (model.batch(item, batch).expires ?? today) < today;
          const isBlocked = (batch: string | null) => quality.blocked().some((one) => one.item === item && one.batch === batch);
          const good = waits.filter(({ batch }) => !isExpired(batch) && !isBlocked(batch)).reduce((all, { quantity }) => all + number(quantity), 0n);
          const asked = answer.made!.length > 0 && (step.do === 'make missing'
            ? answer.made!.some((one) => isIts(making.order(one).for))
            : answer.made!.some((one) => model.request(one).lines.some((other) => isIts(other.for))));
          const canBeMade = making.bills().some((one) => making.bill(one).item === item && making.bill(one).status === 'active');
          const free = number(model.available(item, warehouse).free);
          const what = `${JSON.stringify(step)} line ${line}: lacks ${lacks}, free ${free}, comes ${comes}, waits ${good}`;
          if (step.do !== 'make missing' || canBeMade) expect(lacks <= comes + good + (free > 0n ? free : 0n), what).toBe(true);
          if (asked) expect(comes + good <= lacks, what).toBe(true);
          if (lacks <= 0n) continue;
          if (good > 0n) met.add(`something waits, ${asked ? 'the rest is asked for' : 'nothing is asked for'}`);
          for (const { batch } of waits) {
            if (isExpired(batch)) met.add('an expired batch waits');
            if (isBlocked(batch)) met.add('a blocked batch waits');
          }
        }
      });
    }
    expect([...met].sort()).toEqual(['a blocked batch waits', 'an expired batch waits', 'something waits, nothing is asked for', 'something waits, the rest is asked for']);
  });

  it('can be told together with bills', () => {
    const answers = new Set<string>();
    for (const seed of SEEDS.slice(0, 20)) {
      retell({ seed, trade: true, money: true, length: 300 }, (model, step, answer) => {
        expect(brokenInQuality(qualityBooksOf(model)), JSON.stringify(step)).toEqual([]);
        if (answer.ok && answer.notSettled) answers.add(step.do);
      });
    }
    expect([...answers]).toContain('bill');
  });

  it('between them do everything and meet every reason to refuse', () => {
    const met = new Set<number | string>();
    const accepted = new Set<string>();
    // More of them than above: some of it is rare.
    for (const seed of Array.from({ length: 60 }, (_, i) => i + 1)) {
      retell(stagesOf(seed), (model, step, answer) => {
        const { quality, making } = model;
        if (!answer.ok) {
          met.add(answer.rule);
          if (answer.broughtBack) met.add(`nothing is left to return: ${step.do}`);
          if (answer.rule === 204 && step.do === 'post document' && model.document(step.document).kind === 'return') met.add('good goods in the place of others');
          if (answer.rule === 214 && step.do === 'post document') met.add('a line that somebody added to a return');
          if (step.do === 'finish inspection' && answer.rule === 207 && step.rejected === undefined && (step.reason ?? step.what ?? step.pictures)) met.add('what is wrong, and nothing is rejected');
          if (answer.outFrom) met.add(`less would be used than is out from a hold: ${step.do}`);
          if (answer.returnedBy) met.add('a rework whose goods are back is not reversed');
          if (answer.rule === 214 && step.do === 'reverse made' && making.issue(step.document).kind === 'return') met.add('what came back was decided');
          if (answer.rule === 211 && step.do === 'finish') met.add('finish while pieces wait');
          return;
        }
        accepted.add(step.do);
        if (step.do === 'decide') {
          const { isGoods, inspection } = quality.hold(step.hold);
          accepted.add(`${step.decision} of ${isGoods ? 'goods' : 'pieces'}`);
          if (step.decision === 'Return to Supplier') accepted.add(`back to the supplier, ${step.how.replacement ? 'replaced' : 'not replaced'}`);
          if (inspection !== null && quality.inspection(inspection).hold !== null) accepted.add('a decision after a second inspection');
        }
        if (step.do === 'post material issue' || step.do === 'reverse made') {
          const { kind = 'report', lines = [] } = making.issues().includes(step.do === 'reverse made' ? step.document : step.issue) ? making.issue(step.do === 'reverse made' ? step.document : step.issue) : {};
          const held = lines.filter(({ hold }) => hold !== undefined).length;
          if (kind === 'return' && held > 0) accepted.add(step.do === 'reverse made' ? 'what came back from the workshop goes there again' : held === lines.length ? 'back from the workshop' : 'back from the workshop, with others');
        }
        if (step.do === 'post document') {
          const { kind, side, lines } = model.document(step.document);
          const held = lines.filter(({ hold }) => hold !== undefined).length;
          if (kind === 'return' && side === 'purchase') accepted.add(held === 0 ? 'a return of good goods' : 'a return from a hold');
          if (kind === 'return') expect([0, lines.length], 'what Post took').toContain(held);
        }
        if ((step.do === 'deliver' || step.do === 'issue materials') && answer.keptBy) accepted.add(`${step.do}, kept back`);
        if (answer.reservedBeyond) accepted.add('less is there than is reserved');
        for (const { kind, isGoods, status, hold, sourceReversed } of quality.inspections().map(quality.inspection)) {
          accepted.add(kind);
          if (sourceReversed) accepted.add(`${status}, and its ${isGoods ? 'goods' : 'report'} taken back`);
          if (hold !== null && status === 'done') accepted.add('inspected again');
        }
        for (const { decisions, isGoods, inspection, pictures } of quality.holds().map(quality.hold)) {
          const taken = inspection === null ? 0 : quality.inspection(inspection).rows.filter(({ result, picture }) => result === 'not OK' && picture !== null).length;
          if (taken > 0) accepted.add('a picture of a row goes to the hold');
          if (pictures.length > taken) accepted.add(inspection === null ? 'a picture of goods put aside' : 'a picture given to Finish');
          for (const { decision, takenBack, broughtBack } of decisions) {
            if (takenBack && !broughtBack) accepted.add(`${decision} of ${isGoods ? 'goods' : 'pieces'} taken back`);
            if (broughtBack) accepted.add(takenBack ? 'a rework that is back' : 'a rework of which some is back');
            if (broughtBack && broughtBack.length > 1) accepted.add('a rework that came back in parts');
          }
        }
        for (const id of making.orders()) {
          if (making.order(id).operations.some(({ toInspect = '0', leftToDo, number }, index, all) => toInspect !== '0' && leftToDo !== '0' && number === all.at(-1)!.number)) accepted.add('pieces wait at the last operation');
        }
      });
    }
    for (const rule of [
      201, 204, 205, 206, 207, 208, 209, 211, 212, 213, 214, 215, 216, 217, 'role', 'finish while pieces wait', 'good goods in the place of others', 'a line that somebody added to a return',
      'nothing is left to return: decide', 'nothing is left to return: post document', 'what is wrong, and nothing is rejected',
      'less would be used than is out from a hold: post material issue', 'less would be used than is out from a hold: reverse made', 'a rework whose goods are back is not reversed', 'what came back was decided',
    ]) expect([...met]).toContain(rule);
    const all = [
      ...QUALITY_STEPS, 'Good after All of goods', 'Use as Is of goods', 'Inspect Again of goods', 'Scrap of goods', 'Return to Supplier of goods', 'Rework of goods',
      'Good after All of pieces', 'Use as Is of pieces', 'Inspect Again of pieces', 'Scrap of pieces', 'a decision after a second inspection', 'deliver, kept back',
      'issue materials, kept back', 'less is there than is reserved', 'received', 'returned by a customer', 'made', 'in stock', 'inspected again', 'cancelled, and its goods taken back',
      'done, and its goods taken back', 'cancelled, and its report taken back', 'done, and its report taken back', 'Scrap of goods taken back', 'Scrap of pieces taken back',
      'Return to Supplier of goods taken back', 'Rework of goods taken back', 'pieces wait at the last operation',
      'a return of good goods', 'a return from a hold', 'back to the supplier, replaced', 'back to the supplier, not replaced',
      'a picture of a row goes to the hold', 'a picture given to Finish', 'a picture of goods put aside',
      'back from the workshop', 'back from the workshop, with others', 'what came back from the workshop goes there again', 'a rework that is back', 'a rework of which some is back',
      'a rework that came back in parts',
    ];
    expect(all.filter((name) => !accepted.has(name))).toEqual([]);
  });

  it('hold nothing that is refused when refusals are off', () => {
    for (const seed of SEEDS) {
      const { steps, answers } = retell({ ...stagesOf(seed), kinds: { refusals: false } });
      expect(steps.length).toBeGreaterThanOrEqual(260);
      expect(answers.filter((answer) => !answer.ok)).toEqual([]);
    }
  });

  it('tell of returns by rule 213 only when they are asked to', () => {
    const said = new Set<string>();
    for (const seed of SEEDS.slice(0, 20)) {
      for (const asked of [false, true]) {
        const { steps, answers } = retell({ seed, trade: true, making: true, length: 260, quality: { plans: false, 'back from a hold': asked } });
        for (const step of steps) if (step.do === 'propose return') said.add(`${asked}: ${step.do}`);
        for (const answer of answers) if (!answer.ok && (answer.broughtBack || answer.fromItsHold)) said.add(`${asked}: ${answer.rule}`);
      }
    }
    expect([...said].sort()).toEqual(['true: 204', 'true: 213', 'true: propose return']);
  });

  it('tell of what comes back from the workshop only when they are asked to', () => {
    const said = new Set<string>();
    for (const seed of SEEDS.slice(0, 20)) {
      for (const asked of [false, true]) {
        const { answers, model } = retell({ seed, trade: true, making: true, length: 260, quality: { plans: false, 'back from a hold': true, 'back from the workshop': asked } });
        const lines = (kind: string) => model.making.issues().map(model.making.issue).filter((issue) => issue.kind === kind).flatMap((issue) => issue.lines);
        for (const kind of ['issue', 'return']) if (lines(kind).some(({ hold }) => hold !== undefined)) said.add(`${asked}: ${kind}`);
        for (const answer of answers) if (!answer.ok && answer.outFrom) said.add(`${asked}: refused`);
      }
    }
    expect([...said].sort()).toEqual(['false: issue', 'true: issue', 'true: refused', 'true: return']);
  });

  it('tell of pictures and of what is missing while it waits only when they are asked to', () => {
    const newer = ONLY_WHEN_ASKED.filter((kind) => !kind.startsWith('back from'));
    const told = (quality: StoryOptions['quality']) => SEEDS.slice(0, 10).flatMap((seed) => story({ seed, today: TODAY, trade: true, requests: true, length: 200, quality }));
    const hasPictures = (steps: AnyStep[]) => steps.some((step) => 'picture' in step || 'pictures' in step || 'what' in step);
    const blocksWhatWaits = (steps: AnyStep[]) => steps.some((step, index) => step.do === 'block batch' && ['post document', 'request missing'].includes(steps[index - 1].do) && steps[index + 1]?.do === 'request missing');
    const look = (steps: AnyStep[]) => [hasPictures(steps), blocksWhatWaits(steps)];
    expect(look(told({}))).toEqual([false, false]);
    expect(newer.map((kind) => look(told({ [kind]: true })))).toEqual([[true, false], [false, true]]);
  });

  it('hold only the kinds that are switched on', () => {
    const off = Object.fromEntries(KINDS.map((kind) => [kind, false])) as Record<Kind, boolean>;
    const none = Object.fromEntries(QUALITY_KINDS.map((kind) => [kind, false]));
    const doneBy = (quality: StoryOptions['quality'], kinds = {}) =>
      new Set(SEEDS.slice(0, 10).flatMap((seed) => retell({ seed, kinds: { ...off, receipt: true, ...kinds }, quality }).steps.map((step) => step.do)));
    const onlyInspections = doneBy(none);
    for (const step of ['finish inspection', 'accept', 'split inspection'] as const) expect(onlyInspections).toContain(step);
    for (const step of ['save inspection plan', 'set item plans', 'hold goods', 'inspect goods', 'decide', 'take back', 'block batch'] as const) expect(onlyInspections).not.toContain(step);
    expect(doneBy({ ...none, holds: true })).toContain('hold goods');
    expect(doneBy({ ...none, rejections: true, decisions: true })).toContain('decide');
    expect(doneBy({ ...none, 'blocked batches': true }, { batches: true })).toContain('block batch');
    for (const seed of SEEDS.slice(0, 10)) expect(retell({ seed, quality: none }).model.quality.holds()).toEqual([]);
  });
});
