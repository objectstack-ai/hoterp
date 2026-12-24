import { beforeEach, describe, expect, it } from 'vitest';
import { createModel, type Model, type Movement, type MovementLine } from './model';
import { allowedOutcomes, type Deed } from './orders';
import { may, type PermissionSet } from './roles';

// The model against every worked example of docs/stages/01/examples.md. Each number below is the example's, not the model's.

const DAY = 86_400_000;
const HOUR = DAY / 24;
/** Midday on day T. */
const NOON = Date.UTC(2026, 11, 23, 12);
/** The day T + n. */
const T = (n = 0) => new Date(NOON + n * DAY).toISOString().slice(0, 10);

const clerk: PermissionSet[] = ['clerk'];
const manager: PermissionSet[] = ['manager'];

/** Moves on by a second with every look, so that nothing happens at the same moment. */
let clock: number;
let documents: number;
let model: Model;

function start(): Model {
  clock = NOON;
  documents = 0;
  const fresh = createModel({ now: () => (clock += 1000) });
  fresh.saveItem({ code: 'DESK', unit: 'piece', decimals: 0 });
  fresh.saveItem({ code: 'SCREW', unit: 'piece', decimals: 0 });
  fresh.saveUnit('SCREW', 'box', 200);
  fresh.saveItem({ code: 'OIL', unit: 'litre', decimals: 3 });
  fresh.saveUnit('OIL', 'US gallon', '3.78541');
  fresh.saveItem({ code: 'GLUE', unit: 'kilogram', decimals: 3, batches: true });
  fresh.saveWarehouse('MAIN');
  fresh.saveWarehouse('SHOP');
  return fresh;
}
beforeEach(() => {
  model = start();
});

type Rest = Partial<Omit<Movement, 'lines' | 'type'>> & { by?: PermissionSet[] };
type Line = [item: string, quantity: string | number, more?: string | Partial<MovementLine>];
const toLine = ([item, quantity, more]: Line): MovementLine => ({ item, quantity, ...(typeof more === 'string' ? { batch: more } : more) });

/** Saves a movement as a draft and returns its id. */
function draft(on: Model, type: Movement['type'], lines: Line[], { by, ...rest }: Rest = {}) {
  const id = rest.id ?? `${type} ${++documents}`;
  const usual = {
    receipt: { reason: 'purchase', to: 'MAIN' },
    issue: { reason: 'sale', from: 'MAIN' },
    transfer: { from: 'MAIN', to: 'SHOP' },
  }[type];
  expect(on.save({ ...usual, ...rest, id, type, lines: lines.map(toLine) }, by)).toEqual({ ok: true });
  return id;
}
/** Saves and posts one, and returns the answer to the posting. */
const receive = (lines: Line[], rest?: Rest) => model.post(draft(model, 'receipt', lines, rest), rest?.by);
const issue = (lines: Line[], rest?: Rest) => model.post(draft(model, 'issue', lines, rest), rest?.by);
const transfer = (lines: Line[], rest?: Rest) => model.post(draft(model, 'transfer', lines, rest), rest?.by);

const OK = { ok: true };
const refusedBy = (rule: number | 'role' | 'document') => expect.objectContaining({ ok: false, rule });
const quantities = () => model.ledger().map((row) => row.quantity);
/** Starts a count of MAIN with these quantities entered by hand. */
function count(id: string, entered: [item: string, quantity: number][], on = model) {
  expect(on.startCount({ id, warehouse: 'MAIN' })).toEqual(OK);
  for (const [item, quantity] of entered) expect(on.enter(id, item, null, quantity)).toEqual(OK);
}

describe('receiving and issuing', () => {
  it('EX-01-01 a receipt and an issue', () => {
    expect(receive([['DESK', 50]])).toEqual(OK);
    expect(issue([['DESK', 12]])).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('38');
    expect(quantities()).toEqual(['50', '-12']);
  });

  it('EX-01-02 an issue larger than the stock', () => {
    receive([['DESK', 38]]);
    const id = draft(model, 'issue', [['DESK', 40]]);
    expect(model.post(id)).toMatchObject({ rule: 6, short: [{ item: 'DESK', warehouse: 'MAIN', batch: null, asked: '40', onHand: '38' }] });
    expect(model.onHand('DESK', 'MAIN')).toBe('38');
    expect(quantities()).toEqual(['38']);
    expect(model.movement(id).status).toBe('draft');
  });

  it('EX-01-03 one line of several cannot be posted', () => {
    receive([['DESK', 10], ['SCREW', 100]]);
    expect(issue([['DESK', 3], ['SCREW', 150]])).toEqual(refusedBy(6));
    expect(model.onHand('DESK', 'MAIN')).toBe('10');
    expect(model.onHand('SCREW', 'MAIN')).toBe('100');
    expect(quantities()).toEqual(['10', '100']);
  });

  it('EX-01-04 the same item on two lines', () => {
    receive([['DESK', 10]]);
    const id = draft(model, 'issue', [['DESK', 6], ['DESK', 5]]);
    expect(model.post(id)).toMatchObject({ rule: 6, short: [{ asked: '11', onHand: '10' }] });
    draft(model, 'issue', [['DESK', 6, { line: 1 }], ['DESK', 4, { line: 2 }]], { id });
    expect(model.post(id)).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('0');
    expect(quantities()).toEqual(['10', '-6', '-4']);
  });

  it('EX-01-05 forty people at once', () => {
    const answers: boolean[] = [];
    const takeThree: Deed = (on) => answers.push(on.post(draft(on, 'issue', [['DESK', 3]])).ok);
    const outcomes = allowedOutcomes(
      () => {
        const on = start();
        answers.length = 0;
        on.post(draft(on, 'receipt', [['DESK', 50]]));
        return on;
      },
      Array<Deed>(40).fill(takeThree),
      (on) => ({
        posted: answers.filter(Boolean).length,
        refused: answers.filter((ok) => !ok).length,
        onHand: on.onHand('DESK', 'MAIN'),
        issued: on.ledger().filter((row) => row.reason === 'sale').reduce((sum, row) => sum + Number(row.quantity), 0),
      }),
    );
    expect(outcomes).toEqual([{ posted: 16, refused: 24, onHand: '2', issued: -48 }]);
  });

  it('EX-01-06 a new item received by many at once', () => {
    const receiveOne: Deed = (on) => expect(on.post(draft(on, 'receipt', [['DESK', 1]]))).toEqual(OK);
    const outcomes = allowedOutcomes(start, Array<Deed>(30).fill(receiveOne), (on) => ({ balances: on.balances(), rows: on.ledger().length }));
    expect(outcomes).toEqual([{ balances: [{ item: 'DESK', warehouse: 'MAIN', batch: null, onHand: '30' }], rows: 30 }]);
  });

  it('EX-01-07 one draft posted by two people', () => {
    const answers: unknown[] = [];
    const press: Deed = (on) => answers.push(on.post('R'));
    const outcomes = allowedOutcomes(
      () => {
        const on = start();
        draft(on, 'receipt', [['DESK', 5]], { id: 'R' });
        return on;
      },
      [press, press],
      (on) => ({ onHand: on.onHand('DESK', 'MAIN'), rows: on.ledger().length }),
    );
    expect(answers).toEqual([OK, refusedBy(8)]);
    expect(outcomes).toEqual([{ onHand: '5', rows: 1 }]);
  });
});

describe('units and rounding', () => {
  it('EX-01-08 boxes and pieces', () => {
    receive([['SCREW', 3, { unit: 'box' }], ['SCREW', 50]]);
    expect(model.onHand('SCREW', 'MAIN')).toBe('650');
    expect(issue([['SCREW', 1.5, { unit: 'box' }]])).toEqual(OK);
    expect(model.onHand('SCREW', 'MAIN')).toBe('350');
    expect(issue([['SCREW', 0.333, { unit: 'box' }]])).toEqual(refusedBy(2));
    expect(model.onHand('SCREW', 'MAIN')).toBe('350');
  });

  it('EX-01-09 rounding each line', () => {
    const gallon = { unit: 'US gallon' };
    receive([['OIL', 1, gallon], ['OIL', 1, gallon], ['OIL', 1, gallon]]);
    expect(model.onHand('OIL', 'MAIN')).toBe('11.355');
    receive([['OIL', 3, gallon]]);
    expect(quantities().at(-1)).toBe('11.356');
    expect(model.onHand('OIL', 'MAIN')).toBe('22.711');
  });

  it('EX-01-10 small amounts leave no crumbs', () => {
    for (let i = 0; i < 10; i++) receive([['OIL', 0.1]]);
    expect(model.onHand('OIL', 'MAIN')).toBe('1');
    expect(issue([['OIL', 1]])).toEqual(OK);
    expect(model.onHand('OIL', 'MAIN')).toBe('0');
    expect(model.balances()).toEqual([]);
  });

  it('EX-01-11 a unit changes what it holds', () => {
    receive([['SCREW', 2, { unit: 'box' }]]);
    model.saveUnit('SCREW', 'box', 100);
    receive([['SCREW', 1, { unit: 'box' }]]);
    expect(quantities()).toEqual(['400', '100']);
    expect(model.onHand('SCREW', 'MAIN')).toBe('500');
  });

  it('EX-01-12 an item that has moved cannot change its base unit', () => {
    receive([['DESK', 1]]);
    const desk = { code: 'DESK', unit: 'piece', decimals: 0 };
    expect(model.saveItem({ ...desk, unit: 'kilogram' })).toEqual(refusedBy(4));
    expect(model.saveItem({ ...desk, decimals: 2 })).toEqual(refusedBy(4));
    expect(model.saveItem({ ...desk, batches: true })).toEqual(refusedBy(4));
    // The model keeps no names. The group stands for what may change.
    expect(model.saveItem({ ...desk, group: 'Furniture' })).toEqual(OK);
  });
});

describe('transfers', () => {
  it('EX-01-13 moving goods', () => {
    receive([['DESK', 20]]);
    expect(transfer([['DESK', 8]])).toEqual(OK);
    expect(model.balances().map((b) => [b.warehouse, b.onHand])).toEqual([['MAIN', '12'], ['SHOP', '8']]);
    expect(model.ledger().slice(1).map((row) => [row.warehouse, row.quantity])).toEqual([['MAIN', '-8'], ['SHOP', '8']]);
  });

  it('EX-01-14 transfers that are refused', () => {
    receive([['DESK', 5]]);
    expect(transfer([['DESK', 6]])).toEqual(refusedBy(6));
    expect(transfer([['DESK', 2]], { to: 'MAIN' })).toEqual(refusedBy(9));
    expect(model.onHand('DESK', 'MAIN')).toBe('5');
    expect(model.onHand('DESK', 'SHOP')).toBe('0');
  });
});

describe('batches', () => {
  const batches = (expiry: Record<string, string | undefined>) => {
    for (const [number, expires] of Object.entries(expiry)) model.saveBatch({ item: 'GLUE', number, expires });
  };

  it('EX-01-15 stock is kept by batch', () => {
    batches({ L1: undefined, L2: undefined });
    receive([['GLUE', 5, 'L1'], ['GLUE', 7, 'L2']]);
    expect(receive([['GLUE', 1]])).toEqual(refusedBy(15));
    expect(issue([['GLUE', 6, 'L1']])).toMatchObject({ rule: 6, short: [{ batch: 'L1', asked: '6', onHand: '5' }] });
    expect(issue([['GLUE', 6, 'L2']])).toEqual(OK);
    expect(model.onHand('GLUE', 'MAIN', 'L1')).toBe('5');
    expect(model.onHand('GLUE', 'MAIN', 'L2')).toBe('1');
  });

  it('EX-01-16 the last day of a batch', () => {
    batches({ L1: T(), L2: T(-1) });
    receive([['GLUE', 5, 'L1'], ['GLUE', 5, 'L2']]);
    expect(issue([['GLUE', 1, 'L1']], { reason: 'own use' })).toEqual(OK);
    expect(issue([['GLUE', 1, 'L2']], { reason: 'own use' })).toEqual(refusedBy(16));
    expect(issue([['GLUE', 2, 'L2']], { reason: 'scrap' })).toEqual(OK);
    expect(transfer([['GLUE', 1, 'L2']])).toEqual(OK);
    expect(model.onHand('GLUE', 'MAIN', 'L1')).toBe('4');
    expect(model.onHand('GLUE', 'MAIN', 'L2')).toBe('2');
    expect(model.onHand('GLUE', 'SHOP', 'L2')).toBe('1');
  });

  const filled = (id: string) => model.movement(id).lines.map((line) => [line.batch, line.quantity]);

  it('EX-01-17 filling in batches', () => {
    batches({ L1: T(30), L2: T(10), L3: undefined, L4: T(-1) });
    receive([['GLUE', 5, 'L1'], ['GLUE', 4, 'L2'], ['GLUE', 10, 'L3'], ['GLUE', 6, 'L4']]);
    const before = model.balances();
    const twelve = draft(model, 'issue', [['GLUE', 12]]);
    expect(model.fillBatches(twelve)).toEqual(OK);
    expect(filled(twelve)).toEqual([['L2', '4'], ['L1', '5'], ['L3', '3']]);
    const twenty = draft(model, 'issue', [['GLUE', 20]]);
    expect(model.fillBatches(twenty)).toEqual(OK);
    expect(filled(twenty)).toEqual([['L2', '4'], ['L1', '5'], ['L3', '10'], [undefined, '1']]);
    expect(model.post(twenty)).toEqual(refusedBy(15));
    expect(model.balances()).toEqual(before);
  });

  it('EX-01-52 filling in several lines', () => {
    batches({ L5: T(30), L7: T(30) });
    model.saveUnit('GLUE', 'pail', '2.5');
    receive([['GLUE', 3, 'L5']], { date: T(-9), to: 'SHOP' });
    transfer([['GLUE', 3, 'L5']], { date: T(-1), from: 'SHOP', to: 'MAIN' });
    receive([['GLUE', 3, 'L7']], { date: T(-3) });
    const id = draft(model, 'issue', [['GLUE', 1, 'L7'], ['GLUE', 2, { unit: 'pail' }], ['GLUE', 1, { unit: 'pail' }]]);
    expect(model.fillBatches(id)).toEqual(OK);
    expect(model.movement(id).lines).toEqual([
      { line: 1, item: 'GLUE', batch: 'L7', quantity: 1 },
      { line: 2, item: 'GLUE', batch: 'L5', quantity: '3' },
      { line: 3, item: 'GLUE', quantity: 1, unit: 'pail' },
      { line: 4, item: 'GLUE', batch: 'L7', quantity: '2' },
    ]);
  });

  it('EX-01-46 batches with the same expiry', () => {
    batches({ L5: T(30), L7: T(30) });
    receive([['GLUE', 3, 'L7']], { date: T(-3) });
    receive([['GLUE', 3, 'L5']], { date: T(-2) });
    const id = draft(model, 'transfer', [['GLUE', 4]]);
    expect(model.fillBatches(id)).toEqual(OK);
    expect(filled(id)).toEqual([['L7', '3'], ['L5', '1']]);
  });
});

describe('dates', () => {
  it('EX-01-18 an issue dated back', () => {
    receive([['DESK', 10]], { date: T(-10) });
    issue([['DESK', 8]], { date: T(-5) });
    receive([['DESK', 20]], { date: T(-3) });
    expect(model.onHand('DESK', 'MAIN')).toBe('22');
    expect(issue([['DESK', 5]], { date: T(-4) })).toEqual(refusedBy(14));
    expect(issue([['DESK', 5]], { date: T(-3) })).toEqual(OK);
    expect(model.balances(T(-4)).map((b) => b.onHand)).toEqual(['2']);
    expect(model.balances(T(-3)).map((b) => b.onHand)).toEqual(['17']);
    expect(model.onHand('DESK', 'MAIN')).toBe('17');
  });

  it('EX-01-19 a gap further on', () => {
    receive([['DESK', 10]], { date: T(-10) });
    issue([['DESK', 7]], { date: T(-2) });
    receive([['DESK', 30]], { date: T(-1) });
    expect(issue([['DESK', 4]], { date: T(-8) })).toMatchObject({ rule: 14, day: T(-2), left: '-1' });
    expect(model.onHand('DESK', 'MAIN')).toBe('33');
  });

  it('EX-01-20 tomorrow', () => {
    expect(receive([['DESK', 1]], { date: T(1) })).toEqual(refusedBy(12));
  });

  it('EX-01-21 a closed period', () => {
    model.close(T(-7));
    expect(receive([['DESK', 1]], { date: T(-7) })).toEqual(refusedBy(13));
    expect(receive([['DESK', 1]], { date: T(-6) })).toEqual(OK);
    model.close(T(-9));
    expect(receive([['DESK', 1]], { date: T(-8) })).toEqual(OK);
    expect(receive([['DESK', 1]], { date: T(-9) })).toEqual(refusedBy(13));
    expect(model.onHand('DESK', 'MAIN')).toBe('2');
  });
});

describe('reversing', () => {
  it('EX-01-22 reversing an issue', () => {
    receive([['DESK', 50]], { id: 'R' });
    issue([['DESK', 12]], { id: 'I' });
    expect(model.onHand('DESK', 'MAIN')).toBe('38');
    expect(model.reverse('I', 'X')).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('50');
    expect(model.movement('I').status).toBe('reversed');
    expect(model.movement('X').status).toBe('reversal');
    const posted = ['R', 'I', 'X'].map((id) => model.movement(id)).filter(({ status }) => status === 'posted');
    expect(posted.map(({ type, lines }) => [type, lines[0].baseQuantity])).toEqual([['receipt', '50']]);
    expect(model.ledger().map((row) => [row.quantity, row.reverses])).toEqual([['50', null], ['-12', null], ['12', 2]]);
    expect(model.reverse('I', 'Y')).toEqual(refusedBy(8));
    expect(model.reverse('X', 'Z')).toEqual(refusedBy(18));
  });

  it('EX-01-23 reversing a receipt whose goods are gone', () => {
    receive([['DESK', 50]], { id: 'R' });
    issue([['DESK', 45]]);
    expect(model.reverse('R', 'X')).toMatchObject({ rule: 6, short: [{ asked: '50', onHand: '5' }] });
    expect(model.movement('R').status).toBe('posted');
  });

  it('EX-01-45 reversing after things have changed', () => {
    receive([['SCREW', 2, { unit: 'box' }]], { id: 'R' });
    model.saveUnit('SCREW', 'box', 100);
    expect(model.reverse('R', 'X')).toEqual(OK);
    expect(quantities().at(-1)).toBe('-400');
    expect(model.onHand('SCREW', 'MAIN')).toBe('0');

    receive([['DESK', 20]]);
    transfer([['DESK', 8]], { id: 'M' });
    issue([['DESK', 3]], { from: 'SHOP' });
    expect(model.reverse('M', 'Y')).toMatchObject({ rule: 6, short: [{ warehouse: 'SHOP', asked: '8', onHand: '5' }] });
    expect(model.onHand('DESK', 'MAIN')).toBe('12');
    expect(model.onHand('DESK', 'SHOP')).toBe('5');
  });
});

describe('counting', () => {
  const again = (...items: string[]) => ({ ok: false, again: items.map((item) => ({ item, batch: null })) });

  it('EX-01-24 goods leave after they were counted', () => {
    model.saveBatch({ item: 'GLUE', number: 'L1' });
    receive([['DESK', 100], ['SCREW', 400], ['OIL', 4], ['GLUE', 9, 'L1']]);
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.loadStock('C');
    expect(model.count('C').lines.map((line) => line.item)).toEqual(['DESK', 'GLUE', 'OIL', 'SCREW']);
    model.enter('C', 'DESK', null, 97, clerk);
    model.enter('C', 'SCREW', null, 400, clerk);
    model.enter('C', 'OIL', null, 0, clerk);
    issue([['DESK', 10]]);
    expect(model.postCount('C', manager)).toEqual(OK);
    expect(['DESK', 'SCREW', 'OIL', 'GLUE'].map((item) => model.onHand(item, 'MAIN'))).toEqual(['87', '400', '0', '9']);
    expect(model.ledger().filter((row) => row.reason === 'count').map((row) => [row.item, row.quantity])).toEqual([['DESK', '-3'], ['OIL', '-4']]);
  });

  it('EX-01-25 goods found that the system does not know', () => {
    receive([['DESK', 10]]);
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.loadStock('C');
    model.enter('C', 'DESK', null, 10);
    model.enter('C', 'SCREW', null, 35);
    expect(model.postCount('C')).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('10');
    expect(model.onHand('SCREW', 'MAIN')).toBe('35');
    expect(quantities()).toEqual(['10', '35']);
  });

  it('EX-01-26 a count that no longer fits', () => {
    receive([['DESK', 10]]);
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.loadStock('C');
    model.enter('C', 'DESK', null, 5);
    issue([['DESK', 9]]);
    expect(model.postCount('C')).toMatchObject({ ...again('DESK'), rule: 23 });
    model.enter('C', 'DESK', null, null);
    model.enter('C', 'DESK', null, 1);
    expect(model.postCount('C')).toEqual(OK);
    expect(quantities()).toEqual(['10', '-9']);
    expect(model.onHand('DESK', 'MAIN')).toBe('1');
  });

  it('EX-01-30 goods leave between loading and counting', () => {
    receive([['DESK', 100]]);
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.loadStock('C');
    issue([['DESK', 10]]);
    model.enter('C', 'DESK', null, 88);
    expect(model.postCount('C')).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('88');
    expect(quantities().at(-1)).toBe('-2');
  });

  it('EX-01-31 a count written on paper', () => {
    receive([['DESK', 100]]);
    const counting = clock;
    clock += HOUR;
    issue([['DESK', 10]]);
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.loadStock('C');
    model.setCountedAt('C', counting);
    model.enter('C', 'DESK', null, 97);
    expect(model.postCount('C')).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('87');
    expect(quantities().at(-1)).toBe('-3');
  });

  it('EX-01-32 two counts of the same goods', () => {
    receive([['DESK', 100]]);
    count('C1', [['DESK', 97]]);
    count('C2', [['DESK', 97]]);
    expect(model.postCount('C1')).toEqual(OK);
    expect(quantities().at(-1)).toBe('-3');
    expect(model.postCount('C2')).toMatchObject({ ...again('DESK'), rule: 22 });
    expect(model.onHand('DESK', 'MAIN')).toBe('97');
  });

  it('EX-01-42 a movement entered late', () => {
    clock = NOON - 5 * DAY;
    receive([['DESK', 100]]);
    clock = NOON;
    count('C', [['DESK', 90]]);
    expect(issue([['DESK', 10]], { date: T(-1) })).toEqual(OK);
    expect(model.postCount('C')).toMatchObject({ ...again('DESK'), rule: 22 });
    model.enter('C', 'DESK', null, null);
    model.enter('C', 'DESK', null, 90);
    expect(model.postCount('C')).toEqual(OK);
    expect(quantities()).toEqual(['100', '-10']);
    expect(model.onHand('DESK', 'MAIN')).toBe('90');
  });

  it('EX-01-43 broken goods written off between counting and posting', () => {
    receive([['DESK', 100]]);
    count('C', [['DESK', 97]]);
    expect(issue([['DESK', 3]], { reason: 'scrap', by: manager })).toEqual(OK);
    expect(model.postCount('C')).toMatchObject({ ...again('DESK'), rule: 22 });
    expect(model.onHand('DESK', 'MAIN')).toBe('97');
  });

  it('EX-01-44 a typing mistake in a count', () => {
    receive([['DESK', 100]]);
    count('C', [['DESK', 79]]);
    issue([['DESK', 10]]);
    model.enter('C', 'DESK', null, 97);
    expect(model.postCount('C')).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('87');
    expect(quantities().at(-1)).toBe('-3');
  });

  it('EX-01-47 closing and counting', () => {
    receive([['DESK', 10]]);
    expect(model.close(T(1), manager)).toEqual(refusedBy(12));
    expect(model.close(T(), manager)).toEqual(OK);
    count('C', [['DESK', 9]]);
    expect(model.postCount('C')).toEqual(refusedBy(13));
    expect(model.count('C').status).toBe('draft');
    expect(model.close(T(-1), manager)).toEqual(OK);
    expect(model.postCount('C')).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('9');
  });

  it('EX-01-51 two counts that disagree', () => {
    const postBoth = (first: string, second: string) => {
      model = start();
      receive([['DESK', 100]]);
      count('100', [['DESK', 100]]);
      count('97', [['DESK', 97]]);
      return { answers: [model.postCount(first), model.postCount(second)], ledger: quantities(), onHand: model.onHand('DESK', 'MAIN') };
    };
    expect(postBoth('100', '97')).toEqual({ answers: [OK, OK], ledger: ['100', '-3'], onHand: '97' });
    expect(postBoth('97', '100')).toMatchObject({ answers: [OK, { ...again('DESK'), rule: 22 }], ledger: ['100', '-3'], onHand: '97' });
  });

  it('EX-01-49 a paper count and a movement entered late', () => {
    clock = NOON - 5 * DAY;
    receive([['DESK', 100]]);
    clock = NOON;
    expect(issue([['DESK', 10]], { date: T(-1) })).toEqual(OK);
    model.startCount({ id: 'C', warehouse: 'MAIN', countedAt: NOON - DAY + 6 * HOUR });
    model.enter('C', 'DESK', null, 90);
    expect(model.postCount('C')).toMatchObject({ ...again('DESK'), rule: 22 });
    expect(model.onHand('DESK', 'MAIN')).toBe('90');
  });
});

describe('running low', () => {
  const setOnHand = (quantity: number) => {
    const change = quantity - Number(model.onHand('DESK', 'MAIN'));
    if (change !== 0) expect((change > 0 ? receive : issue)([['DESK', Math.abs(change)]])).toEqual(OK);
  };

  it('EX-01-27 below the minimum', () => {
    model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 20, target: 60 });
    setOnHand(20);
    model.checkLevels();
    expect(model.levels()).toMatchObject([{ usable: '20', low: false }]);
    setOnHand(19);
    model.checkLevels();
    expect(model.levels()).toMatchObject([{ usable: '19', low: true, suggested: '41' }]);
  });

  it('EX-01-28 expired goods do not count', () => {
    model.saveLevel({ item: 'GLUE', warehouse: 'MAIN', minimum: 20, target: 60 });
    model.saveBatch({ item: 'GLUE', number: 'L1' });
    model.saveBatch({ item: 'GLUE', number: 'L2', expires: T(-1) });
    receive([['GLUE', 15, 'L1'], ['GLUE', 10, 'L2']]);
    model.checkLevels();
    expect(model.levels()).toMatchObject([{ usable: '15', low: true, suggested: '45' }]);
    expect(model.onHand('GLUE', 'MAIN')).toBe('25');
  });

  it('EX-01-29 one notice for each time it runs low', () => {
    model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 20, target: 60 });
    const notices = [30, 19, 18, 18, 25, 19].map((quantity) => {
      setOnHand(quantity);
      return model.checkLevels().length;
    });
    expect(notices).toEqual([0, 1, 0, 0, 0, 1]);
  });
});

describe('purchases, sales and costs without orders', () => {
  it('EX-01-33 bought by the box, sold by the piece', () => {
    // The supplier, the customer and their document numbers change no quantity: the model leaves them out.
    expect(receive([['SCREW', 2, { unit: 'box', unitCost: '12.00' }]], { id: 'R', by: manager })).toEqual(OK);
    model.saveUnit('SCREW', 'box', 100);
    expect(issue([['SCREW', 30]], { by: clerk })).toEqual(OK);
    expect(model.onHand('SCREW', 'MAIN')).toBe('370');
    const line = { line: 1, item: 'SCREW', quantity: 2, unit: 'box', baseUnitsPerUnit: '200', baseQuantity: '400' };
    expect(model.movement('R', manager).lines).toEqual([{ ...line, unitCost: '12.00' }]);
    expect(model.movement('R', clerk).lines).toEqual([line]);
    expect(model.movement('R', ['clerk', 'sees costs']).lines).toEqual([{ ...line, unitCost: '12.00' }]);
  });
});

describe('more on quantities', () => {
  it('EX-01-34 exactly half', () => {
    model.saveUnit('OIL', 'can', '1.0005');
    receive([['OIL', 1, { unit: 'can' }]]);
    expect(model.onHand('OIL', 'MAIN')).toBe('1.001');
  });

  it('EX-01-35 quantities that are refused', () => {
    const gallon = { unit: 'US gallon' };
    expect(receive([['DESK', 0]])).toEqual(refusedBy(1));
    expect(receive([['DESK', -1]])).toEqual(refusedBy(1));
    expect(receive([['OIL', 1.0005]])).toEqual(refusedBy(2));
    expect(receive([['OIL', 0.123456, gallon]])).toEqual(refusedBy(1));
    expect(receive([['OIL', 0.0001, gallon]])).toEqual(refusedBy(2));
    expect(model.balances()).toEqual([]);
  });

  it('EX-01-36 five hundred lines', () => {
    const lines = Array.from({ length: 501 }, (): Line => ['DESK', 1]);
    const id = draft(model, 'receipt', lines);
    expect(model.post(id)).toEqual(refusedBy(10));
    expect(model.movement(id).status).toBe('draft');
    draft(model, 'receipt', lines.slice(1), { id });
    expect(model.post(id)).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('500');

    model = start();
    const batches = Array.from({ length: 750 }, (_, i) => `B${String(i).padStart(3, '0')}`);
    for (const number of batches) model.saveBatch({ item: 'GLUE', number });
    receive(batches.slice(0, 400).map((batch) => ['GLUE', 1, batch]));
    receive(batches.slice(400).map((batch) => ['GLUE', 1, batch]));
    const loaded = ['C1', 'C2'].map((id) => {
      model.startCount({ id, warehouse: 'MAIN' });
      expect(model.loadStock(id)).toEqual(OK);
      return model.count(id).lines.map((line) => line.batch);
    });
    expect(loaded).toEqual([batches.slice(0, 500), batches.slice(500)]);
  });

  it('EX-01-37 inactive items and warehouses', () => {
    receive([['DESK', 10]]);
    receive([['DESK', 1]], { to: 'SHOP' });
    expect(model.saveItem({ code: 'DESK', unit: 'piece', decimals: 0, active: false })).toEqual(OK);
    expect(receive([['DESK', 1]])).toEqual(refusedBy(11));
    expect(issue([['DESK', 4]])).toEqual(OK);
    expect(model.saveWarehouse('SHOP', false)).toEqual(refusedBy(11));
    expect(issue([['DESK', 1]], { from: 'SHOP' })).toEqual(OK);
    expect(model.saveWarehouse('SHOP', false)).toEqual(OK);
    expect(transfer([['DESK', 1]])).toEqual(refusedBy(11));
    expect(model.onHand('DESK', 'MAIN')).toBe('6');
    expect(model.onHand('DESK', 'SHOP')).toBe('0');
  });
});

describe('two people at once', () => {
  /** What each deed answered in the order just played, by name. */
  let answers: Record<string, unknown>;
  const startWith = (prepare: (on: Model) => void) => () => {
    const on = start();
    answers = {};
    prepare(on);
    return on;
  };
  const onHand = (on: Model) => on.onHand('DESK', 'MAIN');

  it('EX-01-38 one movement reversed by two people', () => {
    const presses: unknown[] = [];
    const press: Deed = (on, person) => presses.push(on.reverse('I', `X${person}`));
    const outcomes = allowedOutcomes(
      startWith((on) => {
        on.post(draft(on, 'receipt', [['DESK', 50]]));
        on.post(draft(on, 'issue', [['DESK', 12]], { id: 'I' }));
      }),
      [press, press],
      (on) => ({ onHand: onHand(on), rows: on.ledger().length }),
    );
    expect(presses).toEqual([OK, refusedBy(8)]);
    expect(outcomes).toEqual([{ onHand: '50', rows: 3 }]);
  });

  it('EX-01-39 two counts posted at once', () => {
    const outcomes = allowedOutcomes(
      startWith((on) => {
        on.post(draft(on, 'receipt', [['DESK', 100]]));
        count('C1', [['DESK', 97]], on);
        count('C2', [['DESK', 97]], on);
      }),
      [(on) => (answers.C1 = on.postCount('C1')), (on) => (answers.C2 = on.postCount('C2'))],
      (on) => ({ ...answers, onHand: onHand(on) }),
    );
    const refused = expect.objectContaining({ ok: false, again: [{ item: 'DESK', batch: null }] });
    expect(outcomes).toEqual([{ C1: OK, C2: refused, onHand: '97' }, { C1: refused, C2: OK, onHand: '97' }]);
  });

  it('EX-01-40 two issues dated back at once', () => {
    const outcomes = allowedOutcomes(
      startWith((on) => {
        on.post(draft(on, 'receipt', [['DESK', 10]], { date: T(-10) }));
        on.post(draft(on, 'receipt', [['DESK', 8]]));
        draft(on, 'issue', [['DESK', 5]], { id: 'five', date: T(-4) });
        draft(on, 'issue', [['DESK', 8]], { id: 'eight', date: T(-6) });
      }),
      [(on) => (answers.five = on.post('five')), (on) => (answers.eight = on.post('eight'))],
      (on) => ({ ...answers, onHand: onHand(on) }),
    );
    expect(outcomes).toEqual([{ five: OK, eight: refusedBy(14), onHand: '13' }, { eight: OK, five: refusedBy(14), onHand: '10' }]);
  });

  it('EX-01-41 a line changed while its document is posted', () => {
    const fifty: Movement = { id: 'I', type: 'issue', reason: 'sale', from: 'MAIN', lines: [{ line: 1, item: 'DESK', quantity: 50 }] };
    const outcomes = allowedOutcomes(
      startWith((on) => {
        on.post(draft(on, 'receipt', [['DESK', 100]]));
        draft(on, 'issue', [['DESK', 5]], { id: 'I' });
      }),
      [(on) => (answers.post = on.post('I')), (on) => (answers.change = on.save(fifty))],
      (on) => ({ ...answers, line: on.movement('I').lines[0].quantity, onHand: onHand(on) }),
    );
    expect(outcomes).toEqual([
      { post: OK, change: refusedBy(8), line: 5, onHand: '95' },
      { change: OK, post: OK, line: 50, onHand: '50' },
    ]);
  });

  it('EX-01-50 the reason is changed while a clerk posts', () => {
    const scrap: Movement = { id: 'I', type: 'issue', reason: 'scrap', from: 'MAIN', lines: [{ line: 1, item: 'DESK', quantity: 1 }] };
    const outcomes = allowedOutcomes(
      startWith((on) => {
        on.post(draft(on, 'receipt', [['DESK', 10]]));
        draft(on, 'issue', [['DESK', 1]], { id: 'I', by: clerk });
      }),
      [(on) => (answers.post = on.post('I', clerk)), (on) => (answers.change = on.save(scrap, clerk))],
      (on) => ({ ...answers, reason: on.movement('I').reason, onHand: onHand(on) }),
    );
    expect(outcomes).toEqual([
      { post: OK, change: refusedBy(8), reason: 'sale', onHand: '9' },
      { change: OK, post: refusedBy('role'), reason: 'scrap', onHand: '10' },
    ]);
  });
});

describe('who may do what', () => {
  it('EX-01-48 the role table', () => {
    receive([['DESK', 10]]);
    const employee: PermissionSet[] = ['employee'];
    const masterData: PermissionSet[] = ['master data'];
    const newMovement: Movement = { id: 'N', type: 'receipt', reason: 'purchase', to: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] };
    const newItem = { code: 'CHAIR', unit: 'piece', decimals: 0 };

    expect(may(employee, 'read on hand')).toBe(true);
    expect(may(employee, 'read the ledger')).toBe(false);
    expect(model.save(newMovement, employee)).toEqual(refusedBy('role'));

    expect(issue([['DESK', 1]], { id: 'sale', by: clerk })).toEqual(OK);
    expect(issue([['DESK', 1]], { id: 'scrap', reason: 'scrap', by: clerk })).toEqual(refusedBy('role'));
    expect(receive([['DESK', 1]], { reason: 'found', by: clerk })).toEqual(refusedBy('role'));
    expect(model.reverse('sale', 'X', { by: clerk })).toEqual(refusedBy('role'));
    count('C', [['DESK', 9]]);
    expect(model.postCount('C', clerk)).toEqual(refusedBy('role'));
    expect(may(clerk, "read a count's system quantity")).toBe(false);
    for (const sets of [clerk, manager, ['employee', 'clerk', 'manager', 'master data'] satisfies PermissionSet[]]) {
      expect(may(sets, 'write a balance')).toBe(false);
      expect(may(sets, 'write a ledger row')).toBe(false);
      expect(may(sets, "set a document's status")).toBe(false);
    }

    expect(model.post('scrap', manager)).toEqual(OK);
    expect(model.reverse('sale', 'X', { by: manager })).toEqual(OK);
    expect(model.close(T(-1), manager)).toEqual(OK);
    expect(model.saveItem(newItem, manager)).toEqual(refusedBy('role'));
    expect(model.saveItem(newItem, masterData)).toEqual(OK);
    expect(model.save(newMovement, masterData)).toEqual(refusedBy('role'));
    expect(model.onHand('DESK', 'MAIN')).toBe('9');
  });
});

describe('before the first release', () => {
  const again = (id: string) => ({ ok: true, again: [{ item: 'DESK', warehouse: 'MAIN', batch: null, count: id }] });
  /** What is to be counted again. */
  const marked = () => model.countings().filter(({ againSince }) => againSince !== null).map(({ item }) => item);
  const rows = () => model.ledger().map((row) => [row.item, row.quantity, row.date]);
  /** Each line of a count: what the system held, and the difference. */
  const worked = (id: string, by?: PermissionSet[]) => model.count(id, by).lines.map((line) => [line.item, line.system, line.difference]);
  /** Posts a receipt into MAIN on T−5 and then goes to noon of day T + n. */
  const heldSinceT5 = (lines: Line[], n = 0) => {
    clock = NOON - 5 * DAY;
    receive(lines);
    clock = NOON + n * DAY;
  };

  it('EX-01-53 a movement reversed after the count', () => {
    receive([['DESK', 100]]);
    receive([['DESK', 10]], { id: 'never came' });
    count('C1', [['DESK', 100]]);
    expect(model.postCount('C1', manager)).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('100');
    expect(model.reverse('never came', 'X', { by: manager })).toEqual(again('C1'));
    expect(model.onHand('DESK', 'MAIN')).toBe('90');
    expect(marked()).toEqual(['DESK']);
    count('C2', [['DESK', 100]]);
    expect(model.postCount('C2', manager)).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('100');
    expect(marked()).toEqual([]);
    expect(quantities()).toEqual(['100', '10', '-10', '-10', '10']);
  });

  it('EX-01-54 a movement entered late after the count', () => {
    heldSinceT5([['DESK', 100]]);
    count('C', [['DESK', 90]]);
    expect(model.postCount('C')).toEqual(OK);
    expect(issue([['DESK', 5]])).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('85');
    expect(marked()).toEqual([]);
    expect(issue([['DESK', 10]], { date: T(-1) })).toEqual(again('C'));
    expect(model.onHand('DESK', 'MAIN')).toBe('75');
    expect(marked()).toEqual(['DESK']);
  });

  it.each([false, true])('EX-01-55 a count posted the next day, closed before: %s', (closed) => {
    heldSinceT5([['DESK', 100]], -1);
    count('C', [['DESK', 97]]);
    issue([['DESK', 10]]);
    clock = NOON;
    if (closed) {
      expect(model.close(T(-1), manager)).toEqual(OK);
      expect(model.postCount('C', manager)).toEqual(refusedBy(13));
      expect(model.count('C').status).toBe('draft');
      expect(model.onHand('DESK', 'MAIN')).toBe('90');
    } else {
      expect(model.postCount('C', manager)).toEqual(OK);
      expect(rows()).toEqual([['DESK', '100', T(-5)], ['DESK', '-10', T(-1)], ['DESK', '-3', T(-1)]]);
      expect(model.onHand('DESK', 'MAIN')).toBe('87');
      expect(model.balances(T(-1))).toEqual([{ item: 'DESK', warehouse: 'MAIN', batch: null, onHand: '87' }]);
    }
  });

  it('EX-01-56 the differences before posting', () => {
    receive([['DESK', 100], ['SCREW', 400]]);
    count('C', [['DESK', 1000], ['SCREW', 398]]);
    expect(model.workOut('C', manager)).toEqual(OK);
    expect(worked('C')).toEqual([['DESK', '100', '900'], ['SCREW', '400', '-2']]);
    expect(worked('C', clerk)).toEqual([['DESK', undefined, undefined], ['SCREW', undefined, undefined]]);
    expect(model.count('C').status).toBe('draft');
    expect(quantities()).toEqual(['100', '400']);
    model.enter('C', 'DESK', null, 100, clerk);
    expect(worked('C')).toEqual([['DESK', '100', '0'], ['SCREW', '400', '-2']]);
    expect(model.postCount('C', manager)).toEqual(OK);
    expect(quantities()).toEqual(['100', '400', '-2']);
    expect([model.onHand('DESK', 'MAIN'), model.onHand('SCREW', 'MAIN')]).toEqual(['100', '398']);
  });

  it('EX-01-57 other is a correction', () => {
    receive([['DESK', 100]]);
    count('C', [['DESK', 103]]);
    expect(receive([['DESK', 3]], { id: 'R', reason: 'other', note: 'Behind the shelf', by: clerk })).toEqual(refusedBy('role'));
    expect(receive([['DESK', 3]], { id: 'R', reason: 'other', by: manager })).toEqual(refusedBy('document'));
    expect(model.onHand('DESK', 'MAIN')).toBe('100');
    expect(receive([['DESK', 3]], { id: 'R', reason: 'other', note: 'Behind the shelf', by: manager })).toEqual(OK);
    expect(model.postCount('C', manager)).toEqual(expect.objectContaining({ rule: 22, again: [{ item: 'DESK', batch: null }] }));
    expect(model.onHand('DESK', 'MAIN')).toBe('103');
  });

  it('EX-01-58 made in the workshop', () => {
    receive([['SCREW', 100]]);
    expect(receive([['DESK', 4]], { reason: 'made', by: clerk })).toEqual(OK);
    expect(issue([['SCREW', 64]], { reason: 'used in making', by: clerk })).toEqual(OK);
    expect([model.onHand('DESK', 'MAIN'), model.onHand('SCREW', 'MAIN')]).toEqual(['4', '36']);
    expect(model.ledger().slice(1).map((row) => row.reason)).toEqual(['made', 'used in making']);
  });

  it("EX-01-59 an expired batch and yesterday's date", () => {
    model.saveBatch({ item: 'GLUE', number: 'L2', expires: T(-1) });
    heldSinceT5([['GLUE', 5, 'L2']]);
    expect(issue([['GLUE', 1, 'L2']], { id: 'I', date: T(-1), by: clerk })).toEqual(refusedBy('role'));
    expect(model.post('I', manager)).toEqual(OK);
    expect(model.onHand('GLUE', 'MAIN')).toBe('4');
    expect(issue([['GLUE', 1, 'L2']], { reason: 'returned to supplier', by: clerk })).toEqual(OK);
    expect(model.onHand('GLUE', 'MAIN')).toBe('3');
  });

  it('EX-01-60 a receipt reversed after more arrived', () => {
    receive([['DESK', 50]], { id: 'first' });
    issue([['DESK', 45]]);
    receive([['DESK', 45]]);
    expect(model.reverse('first', 'X')).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('0');
    expect(quantities()).toEqual(['50', '-45', '45', '-50']);
  });

  it('EX-01-61 gallons out of litres', () => {
    receive([['OIL', 3, { unit: 'US gallon' }]]);
    expect(model.onHand('OIL', 'MAIN')).toBe('11.356');
    for (let i = 0; i < 3; i++) expect(issue([['OIL', 1, { unit: 'US gallon' }]])).toEqual(OK);
    expect(quantities()).toEqual(['11.356', '-3.785', '-3.785', '-3.785']);
    expect(model.onHand('OIL', 'MAIN')).toBe('0.001');
  });

  it('EX-01-62 a count that takes two days', () => {
    heldSinceT5([['DESK', 100], ['SCREW', 400]], -1);
    count('C', [['DESK', 97]]);
    clock = NOON;
    model.enter('C', 'SCREW', null, 398, clerk);
    expect(model.postCount('C', manager)).toEqual(OK);
    expect(rows().slice(2)).toEqual([['DESK', '-3', T(-1)], ['SCREW', '-2', T()]]);
    expect([model.onHand('DESK', 'MAIN'), model.onHand('SCREW', 'MAIN')]).toEqual(['97', '398']);
    expect(model.balances(T(-1)).map(({ item, onHand }) => [item, onHand])).toEqual([['DESK', '97'], ['SCREW', '400']]);
  });

  it("EX-01-63 the paper's time is corrected", () => {
    clock = NOON - 5 * HOUR;
    receive([['DESK', 100]]);
    clock = NOON;
    issue([['DESK', 10]]);
    clock = NOON + 2 * HOUR;
    expect(model.startCount({ id: 'C', warehouse: 'MAIN', countedAt: NOON + HOUR }, clerk)).toEqual(OK);
    model.enter('C', 'DESK', null, 97, clerk);
    expect(model.workOut('C', manager)).toEqual(OK);
    expect(worked('C')).toEqual([['DESK', '90', '7']]);
    expect(model.setCountedAt('C', NOON - 4 * HOUR, manager)).toEqual(OK);
    expect(worked('C')).toEqual([['DESK', undefined, undefined]]);
    expect(model.workOut('C', manager)).toEqual(OK);
    expect(worked('C')).toEqual([['DESK', '100', '-3']]);
    expect(model.postCount('C', manager)).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('87');
  });

  it('EX-01-64 material that comes back', () => {
    receive([['SCREW', 100]]);
    expect(issue([['SCREW', 64]], { reason: 'used in making', by: clerk })).toEqual(OK);
    expect(model.onHand('SCREW', 'MAIN')).toBe('36');
    expect(receive([['SCREW', 10]], { reason: 'brought back', by: clerk })).toEqual(OK);
    expect(model.onHand('SCREW', 'MAIN')).toBe('46');
    expect(model.ledger().slice(1).map((row) => [row.quantity, row.reason])).toEqual([['-64', 'used in making'], ['10', 'brought back']]);
  });

  it('EX-01-65 an old count entered after a newer one', () => {
    heldSinceT5([['DESK', 100]], -1);
    count('new', [['DESK', 100]]);
    expect(model.postCount('new', manager)).toEqual(OK);
    clock = NOON;
    model.startCount({ id: 'old', warehouse: 'MAIN', countedAt: NOON - 2 * DAY }, clerk);
    model.enter('old', 'DESK', null, 97, clerk);
    expect(model.postCount('old', manager)).toEqual(expect.objectContaining({ rule: 22, again: [{ item: 'DESK', batch: null }] }));
    expect(model.count('old').status).toBe('draft');
    expect(model.onHand('DESK', 'MAIN')).toBe('100');
    expect(quantities()).toEqual(['100']);
    expect(model.countings().map((counting) => counting.count)).toEqual(['new']);
  });

  it('EX-01-66 a closed day and a line that agrees', () => {
    heldSinceT5([['DESK', 100], ['SCREW', 400]], -1);
    count('C', [['DESK', 100], ['SCREW', 398]]);
    clock = NOON;
    expect(model.close(T(-1), manager)).toEqual(OK);
    const again = [{ item: 'SCREW', batch: null }];
    expect(model.workOut('C', manager)).toEqual({ ok: true, again });
    expect(worked('C')).toEqual([['DESK', '100', '0'], ['SCREW', '400', '-2']]);
    expect(model.postCount('C', manager)).toEqual(expect.objectContaining({ rule: 13, again }));
    expect(model.onHand('SCREW', 'MAIN')).toBe('400');
    model.enter('C', 'SCREW', null, null, clerk);
    model.enter('C', 'SCREW', null, 398, clerk);
    expect(model.postCount('C', manager)).toEqual(OK);
    expect(rows().slice(2)).toEqual([['SCREW', '-2', T()]]);
    expect([model.onHand('DESK', 'MAIN'), model.onHand('SCREW', 'MAIN')]).toEqual(['100', '398']);
  });
});
