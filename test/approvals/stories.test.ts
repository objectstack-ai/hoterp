import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';
import { approvalCompany, approvalStory, PEOPLE, playApproval, type ApprovalStep } from '../oracle/approval-story';
import type { Model } from '../oracle/model';
import { saveLines } from '../orders/storyteller';
import { openApprovalRoom, type ApprovalRoom, type Kind } from './approval-room';

/** How many stories, and from which seed: `STORIES=20 FROM_SEED=100 pnpm vitest run test/approvals/stories.test.ts` tells others. */
const SEEDS = process.env.SEEDS ? process.env.SEEDS.split(',').map(Number) : Array.from({ length: Number(process.env.STORIES ?? 3) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
const DAY = '2026-12-28';
const SETS = ['erp_purchasing', 'erp_sales', 'erp_stock_clerk'];
const UNIT: Record<string, string> = { piece: 'H87', box: 'XBX' };
const KIND: Record<string, Kind> = { 'purchase order': 'purchase_order', 'sales order': 'sales_order', 'purchase request': 'purchase_request', issue: 'issue', transfer: 'transfer' };
const OBJECT = { P: 'erp_purchase_order', S: 'erp_sales_order', R: 'erp_purchase_request', M: 'erp_stock_movement' } as const;
/** What the app answers where the second calculation names a rule. */
const TO_READ: Record<string, string> = { DRAFT_JUST_CHANGED: 'just changed', OPEN_TO_APPROVE: 'not opened' };
const WHY: Record<string, string> = { 'wrote it': 'writer', 'handed on': 'handed_on' };
const RULES: Record<string, string[]> = { 344: ['WAITS_FOR_APPROVAL', 'RECORD_LOCKED'], 345: ['NO_OTHER_APPROVER'] };
/** Asked by the platform, whose codes say less. */
const IN_THE_INBOX = ['approve', 'reject', 'stop asking', 'hand on'];

/** Random stories of documents that wait for an approval, played on the app and on the second calculation (test/oracle/README.md, *Checking approvals of documents*), and compared after every step. */
describe('Random approvals agree with the second calculation', () => {
  let room: ApprovalRoom;
  let assistant = false;
  const ids = new Map<string, string>();
  /** What each person had read at their last *open* of a document. */
  const pages = new Map<string, Record<string, unknown>>();
  beforeAll(async () => {
    room = await openApprovalRoom();
    const engine = room.stack.kernel.getService<any>('objectql');
    const createContext = engine.createContext.bind(engine);
    engine.createContext = (context: Record<string, unknown>) => createContext(assistant && context?.isSystem ? { ...context, performedBy: { agentId: 'assistant' } } : context);
    for (const name of PEOPLE) await room.person(name, SETS, false);
    await room.stack.seed('sys_user_permission_set', [{ user_id: room.personId('ADA'), permission_set: 'organization_admin' }]);
    room.know('LAMP', (await room.create('masterData', 'erp_item', { code: 'LAMP', name: 'Lamp', base_unit: 'H87', decimals: 0 })).id);
    await engine.update('erp_supplier', { id: room.idOf('PAINTCO'), currency: 'EUR' }, { context: { isSystem: true } });
  });
  afterAll(() => {
    vi.useRealTimers();
    return room?.close();
  });
  beforeEach(async () => {
    vi.useRealTimers();
    assistant = false;
    ids.clear();
    pages.clear();
    inactive.clear();
    await room.empty();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(`${DAY}T12:00:00Z`) });
    for (const name of PEOPLE) {
      await room.stopApprover(name);
      await room.write('sys_user', { id: room.personId(name), banned: false });
    }
    await room.rate(20, 'VAT');
    // From part 3C on a purchase order without a rate is not confirmed, and the second calculation has no costs here.
    await room.exchange('EUR', 0.8, DAY);
    await room.receive('MAIN', ['DESK', 'LAMP', 'SCREW'].map((item) => ({ item, quantity: 100_000 })));
  });

  const letter = (id: string) => id[0] as keyof typeof OBJECT;
  const kindOf = (model: Model, id: string): Kind => (id[0] === 'M' ? (model.movement(id).type as Kind) : ({ P: 'purchase_order', S: 'sales_order', R: 'purchase_request' } as const)[id[0] as 'P']);
  const press = (who: string, object: string, action: string, id: string, params: Record<string, unknown> = {}) => room.press(object, action, ids.get(id) ?? id, who as Role, params);
  const made = async (who: string, name: string, object: string, field: string, head: Record<string, unknown>, headNow: Record<string, unknown>, lines: { line?: number; values: Record<string, unknown> }[]): Promise<Answer> => {
    const old = ids.get(name);
    if (old) {
      const [now] = await room.rows(object, { id: old });
      const isChanged = Object.entries(headNow).some(([key, value]) => (now[key] ?? null) !== value);
      // A form of a document that takes no change sends something, so that the app refuses it.
      return saveLines({ room } as any, who, `${object}_line`, field, old, isChanged || now.approval === 'pending' || now.status !== 'draft' ? headNow : null, lines, { emptyIsZero: false });
    }
    const answer = await room.call(who as Role, 'POST', `/data/${object}`, head);
    if (!answer.ok) return answer;
    ids.set(name, (answer.data.record ?? answer.data).id);
    return saveLines({ room } as any, who, `${object}_line`, field, ids.get(name)!, null, lines);
  };

  const does = async (step: ApprovalStep, model: Model): Promise<Answer> => {
    const { who } = step;
    const by = who as Role;
    switch (step.do) {
      case 'save colleague': {
        const { who: name, approver, active = true } = step.colleague;
        inactive[active ? 'delete' : 'add'](name);
        await room.stopApprover(name);
        if (approver) await room.makeApprover(name);
        await room.write('sys_user', { id: room.personId(name), banned: !active });
        return { ok: true, status: 200 } as Answer;
      }
      case 'save row': {
        const { kind, above, approvers, active = true } = step.rule;
        const values = { kind: KIND[kind], above: Number(above), approvers: approvers.map(room.personId), active };
        const [old] = await room.rows('erp_approval_rule', { kind: values.kind, above: values.above });
        return room.call('accountsManager', old ? 'PATCH' : 'POST', `/data/erp_approval_rule${old ? `/${old.id}` : ''}`, values);
      }
      case 'save settings': await room.ownDocumentsToo(step.ownToo); return { ok: true, status: 200 } as Answer;
      case 'save exchange rate': {
        const [old] = await room.rows('sys_exchange_rate', { currency: 'EUR' });
        return room.call('accountsManager', old ? 'PATCH' : 'POST', `/data/sys_exchange_rate${old ? `/${old.id}` : ''}`, { currency: 'EUR', effective_date: step.from, rate: Number(step.buys) });
      }
      case 'save order': {
        const { id, kind, partner, lines } = step.order;
        const party = kind === 'sales' ? 'customer' : 'supplier';
        const head = { [party]: room.idOf(partner), order_date: DAY };
        return made(who, id, OBJECT[letter(id)], `${kind}_order`, head, { [party]: room.idOf(partner) }, lines.map(({ line, item, quantity, unit, warehouse, price, discount = 0, due = null, taxRate }) => ({
          line,
          values: {
            item: room.idOf(item), quantity: Number(quantity), unit: UNIT[unit!], warehouse: room.idOf(warehouse!), ...(price === undefined ? {} : { price: price === null ? null : Number(price) }), discount: Number(discount),
            [kind === 'sales' ? 'promised_on' : 'expected_on']: due, ...(taxRate === undefined ? {} : { tax_rate: taxRate && room.idOf(taxRate) }),
          },
        })));
      }
      case 'open': pages.set(`${who} ${step.id}`, await room.page(kindOf(model, step.id), ids.get(step.id)!, who)); return { ok: true, status: 200 } as Answer;
      case 'confirm': case 'submit': case 'post':
        return room.pressOnPage(kindOf(model, step.id), ids.get(step.id)!, who, step.page === 'none' ? {} : step.page ? pages.get(`${who} ${step.id}`) : undefined);
      case 'reopen': case 'cancel order': case 'close order':
        return press(who, OBJECT[letter(step.id)], `erp_${step.do.split(' ')[0]}_${step.id[0] === 'P' ? 'purchase' : 'sales'}_order`, step.id);
      case 'delete order': return room.call(by, 'DELETE', `/data/${OBJECT[letter(step.id)]}/${ids.get(step.id)}`);
      case 'copy order': {
        const answer = await press(who, OBJECT[letter(step.id)], `erp_copy_${step.id[0] === 'P' ? 'purchase' : 'sales'}_order`, step.id);
        if (answer.ok) ids.set(step.as, answer.data.id);
        return answer;
      }
      case 'save request': {
        const { id, lines } = step.request;
        return made(who, id, OBJECT.R, 'purchase_request', {}, {}, lines.map(({ line, item, description = null, quantity, unit, warehouse }) => ({
          line, values: { item: item ? room.idOf(item) : null, description, quantity: Number(quantity), ...(unit ? { unit: UNIT[unit] } : {}), warehouse: warehouse ? room.idOf(warehouse) : null },
        })));
      }
      case 'withdraw': return press(who, OBJECT.R, 'erp_withdraw_request', step.id);
      case 'set item': {
        const row = (await room.rows('erp_purchase_request_line', { purchase_request: ids.get(step.request) })).find(({ line_number }) => line_number === step.line)!;
        return press(who, 'erp_purchase_request_line', 'erp_set_requested_item', row.id, { item: room.idOf(step.item), warehouse: row.warehouse });
      }
      case 'save movement': {
        const { id, type, reason, from, to, lines } = step.movement;
        const head = { movement_type: type, ...(reason ? { reason: reason.replaceAll(' ', '_') } : {}), from_warehouse: room.idOf(from!), ...(to ? { to_warehouse: room.idOf(to) } : {}) };
        return made(who, id, OBJECT.M, 'stock_movement', head, head, lines.map(({ line, item, quantity, unit }) => ({ line, values: { item: room.idOf(item), quantity: Number(quantity), unit: UNIT[unit!] } })));
      }
      case 'approve': case 'reject': case 'stop asking': case 'hand on': {
        const open = (await room.requests(kindOf(model, step.id), ids.get(step.id)!)).find(({ status }) => status === 'pending');
        if (!open) return { ok: false, status: 404, code: 'WAITS_FOR_APPROVAL', message: 'nobody is asked' } as Answer;
        const [door, body] = step.do === 'hand on' ? ['reassign', { to: room.personId(step.to), ...(step.of && !open.pending_approvers.includes(room.personId(who)) ? { from: room.personId(step.of) } : {}) }] : step.do === 'reject' ? ['reject', { comment: step.words }] : [step.do === 'approve' ? 'approve' : 'recall', {}];
        return room.call(by, 'POST', `/approvals/requests/${open.id}/${door}`, body);
      }
    }
  };

  /** The platform takes no row without an approver and none with somebody who is switched off, also where the row is not active. The second calculation wants one active approver of an active row. */
  const inactive = new Set<string>();
  const isNotTaken = ({ approvers }: { approvers: string[] }, _: Model) => approvers.length === 0 || approvers.some((who) => inactive.has(who));

  /** What a step did, in the same words for both. */
  const wordsOfModel = (answer: ReturnType<typeof playApproval>, writers: string[] = []) => {
    // Of two reasons not to count somebody's approval either is right.
    const isWriter = answer.ok && answer.notCounted && writers.includes(answer.notCounted.who);
    if (!answer.ok) return answer.toRead ? `refused, ${answer.toRead}` : RULES[answer.rule] ? `refused by ${answer.rule}` : 'refused';
    if (answer.asked) return `asks ${[...answer.asked].sort().join(', ')}${answer.notCounted ? `; ${answer.notCounted.who} ${isWriter && answer.notCounted.why === 'inactive' ? 'writer' : (WHY[answer.notCounted.why] ?? 'no_approver')}` : ''}`;
    const { byPressing } = answer;
    if (!byPressing) return 'done';
    if (!('total' in byPressing)) return `done, approved ${byPressing.lines}`;
    return `done, approved ${Number(byPressing.total).toFixed(2)} ${byPressing.currency}${byPressing.withoutPrice ? ` without ${byPressing.withoutPrice.join(', ')}` : ''}`;
  };
  const wordsOfApp = async (step: ApprovalStep, { ok, code, data }: Answer, model: Model) => {
    if (!ok) return TO_READ[code!] ? `refused, ${TO_READ[code!]}` : `refused${Object.entries(RULES).flatMap(([rule, codes]) => (codes.includes(code!) ? [` by ${rule}`] : [])).join('')}`;
    const { outcome, person } = data ?? {};
    if (!('id' in step) || !String(outcome ?? '').startsWith('asked')) return String(outcome ?? '').startsWith('approved') ? `done, approved ${data.total ?? data.lines}${outcome === 'approved_without_price' ? ` without ${data.lines}` : ''}` : 'done';
    const asked = await room.askedFor(kindOf(model, step.id), ids.get(step.id)!);
    return `asks ${asked.join(', ')}${outcome === 'asked' ? '' : `; ${PEOPLE.find((name) => name.toLowerCase() === person)} ${outcome.replace(/^asked_(again_)?/, '')}`}`;
  };

  const compare = async (model: Model) => {
    const app: Record<string, unknown> = {};
    const expected: Record<string, unknown> = {};
    const nameOf = new Map(PEOPLE.map((name) => [room.personId(name), name]));
    const open = (await room.rows('sys_approval_request')).filter(({ status }) => status === 'pending');
    const rows = new Map<string, Record<string, any>>();
    for (const object of Object.values(OBJECT)) for (const row of await room.rows(object)) rows.set(row.id, row);
    for (const id of model.approval.documents()) {
      if (id === 'START') continue;
      const { approval, askedOf, writers, approvedBy } = model.approval.of(id);
      const { status } = id[0] === 'M' ? model.movement(id) : id[0] === 'R' ? model.request(id) : model.order(id);
      expected[id] = [status, approval, [...askedOf].sort().join(), approvedBy, [...writers].sort().join()];
      const row = rows.get(ids.get(id)!);
      const list = (value: unknown) => (Array.isArray(value) ? value : value ? JSON.parse(String(value)) : []) as string[];
      app[id] = row && [
        row.status, row.approval === 'recalled' ? 'withdrawn' : (row.approval ?? null), open.filter(({ record_id }) => record_id === row.id).flatMap(({ pending_approvers }) => String(pending_approvers).split(',')).filter(Boolean).map((one) => nameOf.get(one) ?? one).sort().join(),
        row.approved_by ? nameOf.get(row.approved_by) : null, [...new Set([row.created_by, ...list(row.changed_by)])].map((one) => nameOf.get(one) ?? one).sort().join(),
      ];
    }
    const lines = await room.rows('erp_sales_order_line');
    const reserved = (id: string) => lines.filter(({ sales_order }) => sales_order === ids.get(id)).sort((a, b) => a.line_number - b.line_number).map(({ reserved_quantity }) => Number(reserved_quantity ?? 0));
    for (const id of model.orders().filter((one) => one[0] === 'S')) [expected[`${id} reserved`], app[`${id} reserved`]] = [model.order(id).lines.map((line) => Number(line.reserved)), reserved(id)];
    expected['on hand'] = Object.fromEntries(model.balances().filter(({ onHand }) => Number(onHand) !== 0).map(({ item, warehouse, onHand }) => [`${item} ${warehouse}`, Number(onHand)]).sort());
    app['on hand'] = Object.fromEntries(Object.entries(await room.onHand()).sort());
    expect(app).toEqual(expected);
  };

  it.each(SEEDS)('seed %i', async (seed) => {
    const model = approvalCompany();
    model.money.saveExchangeRate({ currency: 'EUR', from: DAY, buys: '0.8' });
    const seen = new Map<string, number>();
    const steps = approvalStory({ seed });
    for (const [at, step] of steps.entries()) {
      if (step.do === 'save row' && isNotTaken(step.rule, model)) continue;
      // The platform hands nothing on to somebody who is asked already, or to whoever asked.
      if (step.do === 'hand on' && [...model.approval.of(step.id).askedOf, model.approval.of(step.id).askedBy].includes(step.to)) continue;
      // For somebody who is not asked, the platform lets an administrator put the new one in the place of all.
      if (step.do === 'hand on' && step.of && ![step.who, step.of].some((who) => model.approval.of(step.id).askedOf.includes(who))) continue;
      assistant = step.agent === true;
      // Whoever is switched off cannot sign in, and the platform lets an administrator decide what they asked themselves: the next press says that it does not count.
      if (IN_THE_INBOX.includes(step.do) && 'id' in step && step.who === 'ADA' && (inactive.has('ADA') || (step.do !== 'stop asking' && model.approval.of(step.id).askedBy === 'ADA'))) continue;
      let answer: Answer;
      try {
        answer = await does(step, model);
      } finally {
        assistant = false;
      }
      const expected = playApproval(model, step);
      const about = `seed ${seed}, step ${at + 1}: ${JSON.stringify(step)}\napp ${JSON.stringify([answer.code, answer.message, (answer.data as any)?.outcome])}\nmodel ${JSON.stringify(expected)}`;
      const word = await wordsOfApp(step, answer, model);
      if (IN_THE_INBOX.includes(step.do) || answer.code === 'RECORD_LOCKED') expect(answer.ok, about).toBe(expected.ok);
      // Of several reasons to refuse either is right, except for the buttons that ask.
      else if (['confirm', 'submit', 'post'].includes(step.do)) expect(word, about).toBe(wordsOfModel(expected, 'id' in step ? model.approval.of(step.id).writers : []));
      else expect(word.split(/[ ,]/)[0], about).toBe(wordsOfModel(expected).split(/[ ,]/)[0]);
      seen.set(`${step.do} ${word.replace(/ [A-Z].*/, '')}`, (seen.get(`${step.do} ${word.replace(/ [A-Z].*/, '')}`) ?? 0) + 1);
      try {
        await compare(model);
      } catch (thrown) {
        throw new Error(`${about}\n${(thrown as Error).message}`, { cause: thrown });
      }
      vi.setSystemTime(Date.now() + 1000);
    }
    await room.approvalsAreInStep();
    if (process.env.TELL) (await import('node:fs')).appendFileSync(process.env.TELL, `${seed} ${JSON.stringify([...seen].sort())}\n`);
  }, 600_000);
});
