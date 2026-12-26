import { CALCULATE, type Calculate, type Day, type Plan, type PlanBill, type PlanBillLine, type PlanInput, type PlanItem, type PlanMaterial, type PlanWarehouse, type PlanWorkOrder } from '../../src/planning/calculate';

/** The text as a body has it: whatever it uses beside itself is missing here too. */
export const answered = new Function(`${CALCULATE}\nreturn calculate;`)() as Calculate;
export async function calculate(...asked: Parameters<Calculate>): Promise<Plan> {
  const answer = await answered(...asked);
  if ('refused' in answer) throw new Error(answer.refused[0]);
  return answer;
}

/** T of docs/stages/05/examples.md, and the days around it. */
export const TODAY = '2026-12-25';
export const T = (days = 0): Day => new Date(Date.parse(TODAY) + days * 864e5).toISOString().slice(0, 10);
const nameOf = (day: Day | null, today: Day) => {
  if (day === null) return 'never';
  const days = (Date.parse(day) - Date.parse(today)) / 864e5;
  return days ? `T${days > 0 ? '+' : ''}${days}` : 'T';
};
const whole = (quantity: number) => Math.round(quantity * 1e5);

type Item = Partial<Omit<PlanItem, 'smallest_order' | 'in_multiples_of'>> & { smallest_order?: number; in_multiples_of?: number; minimum?: number };

const item = (id: string, get_it_by: PlanItem['get_it_by'], days_to_get_it: number, more: Item = {}): Item => ({ id, get_it_by, days_to_get_it, ...more });

/** *Items for planning* in docs/stages/05/examples.md, and PIN. */
const ITEMS: Item[] = [
  item('DESK', 'making', 2),
  item('TOP', 'making', 3),
  item('LEG', 'buying', 10, { in_multiples_of: 50 }),
  item('SCREW', 'buying', 5, { in_multiples_of: 200, minimum: 100 }),
  item('GLUE', 'buying', 4, { in_multiples_of: 2.5, decimals: 3 }),
  item('BOARD', 'buying', 7, { in_multiples_of: 10 }),
];
const PIN = item('PIN', 'buying', 5);

/** Of one of the product: `[item, quantity, waste in %]`. */
type Materials = [item: string, quantity: number, waste?: number][];
const BILLS: Record<string, Materials> = {
  DESK: [['TOP', 1], ['LEG', 4], ['SCREW', 16, 5], ['GLUE', 0.05]],
  TOP: [['BOARD', 2]],
};

/**
 * What a run finds, in the words of the examples: quantities in base units, items and warehouses by their code. A line is known by the number of its document and its
 * own, such as 'S1/1'.
 */
export class Company {
  private items: Item[];
  private bills: Record<string, Materials>;
  private readonly input: PlanInput;

  constructor(of: 'desks' | 'pins', pin: Item = {}) {
    this.items = of === 'desks' ? ITEMS.map((one) => ({ ...one })) : [{ ...PIN, ...pin }];
    this.bills = of === 'desks' ? { ...BILLS } : {};
    this.input = {
      today: TODAY,
      settings: { main_warehouse: 'MAIN', too_early_days: 7, less_needed_percent: 5 },
      warehouses: [{ id: 'MAIN', active: true, planned: 'with_main', planned_with: null }],
      items: [],
      bills: [],
      bill_lines: [],
      minimums: [],
      stock: [],
      sales_order_lines: [],
      purchase_order_lines: [],
      purchase_request_lines: [],
      work_orders: [],
      work_order_materials: [],
    };
  }

  /** *The usual stock*, without a DESK: those four are reserved. */
  usualStock(): this {
    return this.stock('TOP', 10).stock('LEG', 40).stock('SCREW', 500).stock('GLUE', 1).stock('BOARD', 15);
  }
  /** EX-05-01: the usual stock and S1, which has reserved the four desks. */
  static first(): Company {
    return new Company('desks').usualStock().stock('DESK', 4).sales('S1', 'DESK', 30, { promised_on: T(20), reserved: 4 });
  }

  today(day: Day): this {
    this.input.today = day;
    return this;
  }
  change(id: string, values: Item): this {
    this.items = this.items.map((one) => (one.id === id ? { ...one, ...values } : one));
    return this;
  }
  add(id: string, get_it_by: PlanItem['get_it_by'], days: number, more: Item = {}): this {
    this.items.push(item(id, get_it_by, days, more));
    return this;
  }
  /** Not planned by need any more. */
  byLevel(id: string): this {
    this.items = this.items.filter((one) => one.id !== id);
    return this;
  }
  bill(product: string, materials: Materials | undefined): this {
    if (materials) this.bills[product] = materials;
    else delete this.bills[product];
    return this;
  }
  settings(values: Partial<PlanInput['settings']>): this {
    Object.assign(this.input.settings, values);
    return this;
  }
  warehouse(id: string, planned: PlanWarehouse['planned'], more: Partial<PlanWarehouse> = {}): this {
    this.input.warehouses = [...this.input.warehouses.filter((one) => one.id !== id), { id, active: true, planned, planned_with: null, ...more }];
    return this;
  }
  minimum(id: string, minimum: number, warehouse = 'MAIN'): this {
    this.input.minimums.push({ item: id, warehouse, minimum: whole(minimum) });
    return this;
  }
  stock(id: string, usable: number, warehouse = 'MAIN'): this {
    this.input.stock.push({ item: id, warehouse, usable: whole(usable) });
    return this;
  }
  sales(order: string, id: string, open: number, more: Partial<PlanInput['sales_order_lines'][number]> = {}): this {
    const line_number = this.input.sales_order_lines.filter(({ order_number }) => order_number === order).length + 1;
    const line = { id: `${order}/${line_number}`, order_number: order, line_number, item: id, warehouse: 'MAIN', promised_on: null, wanted_on: null, ...more };
    this.input.sales_order_lines.push({ ...line, open: whole(open), reserved: whole(more.reserved ?? 0) });
    return this;
  }
  /** One order for each need of PIN: 'needs 4 on T+10'. */
  needs(...needs: [quantity: number, day: number][]): this {
    for (const [quantity, day] of needs) this.sales(`S${this.input.sales_order_lines.length + 1}`, this.items[0].id!, quantity, { promised_on: T(day) });
    return this;
  }
  purchase(order: string, id: string, quantity: number, more: Partial<PlanInput['purchase_order_lines'][number]> = {}): this {
    const line_number = this.input.purchase_order_lines.filter(({ order_number }) => order_number === order).length + 1;
    const line = { id: `${order}/${line_number}`, order_number: order, line_number, item: id, warehouse: 'MAIN', confirmed: true, expected_on: null, order_date: TODAY, entered_on: TODAY };
    this.input.purchase_order_lines.push({ ...line, request_line: null, for_sales_order_line: null, for_material: null, ...more, quantity: whole(quantity) });
    return this;
  }
  request(number: string, id: string, quantity: number, more: Partial<PlanInput['purchase_request_lines'][number]> = {}): this {
    const line = { id: `${number}/1`, request_number: number, line_number: 1, item: id, warehouse: 'MAIN', submitted: true, needed_by: null, entered_on: TODAY };
    this.input.purchase_request_lines.push({ ...line, for_sales_order_line: null, for_material: null, ...more, quantity: whole(quantity) });
    return this;
  }
  /** With its materials, by the bill of its product or as they are given: `[item, still needed, reserved]`. */
  work(order: string, product: string, quantity: number, more: Partial<PlanWorkOrder> = {}, materials?: [item: string, quantity: number, reserved?: number, warehouse?: string | null][]): this {
    const product_days = this.items.find((one) => one.id === product)?.days_to_get_it ?? 0;
    const values = { id: order, order_number: order, product, product_days, product_warehouse: 'MAIN', released: true, start_on: null, due_on: null, entered_on: TODAY };
    this.input.work_orders.push({ ...values, for_sales_order_line: null, for_material: null, ...more, quantity: whole(quantity) });
    const ofBill = (this.bills[product] ?? []).map(([id, each, waste = 0]): [string, number] => {
      const step = this.items.find((one) => one.id === id)?.decimals ? 100 : 1e5; // three decimals or none
      return [id, (Math.ceil((whole(each) * quantity * (100 + waste)) / 100 / step) * step) / 1e5];
    });
    for (const [i, [id, needed, reserved = 0, warehouse = 'MAIN']] of (materials ?? ofBill).entries()) {
      const material: PlanMaterial = { id: `${order}/${i + 1}`, work_order: order, line_number: i + 1, item: id, warehouse, quantity: whole(needed), reserved: whole(reserved) };
      this.input.work_order_materials.push(material);
    }
    return this;
  }
  /** Takes away a document by its number. */
  without(number: string): this {
    this.input.sales_order_lines = this.input.sales_order_lines.filter((line) => line.order_number !== number);
    this.input.purchase_order_lines = this.input.purchase_order_lines.filter((line) => line.order_number !== number);
    this.input.purchase_request_lines = this.input.purchase_request_lines.filter((line) => line.request_number !== number);
    this.input.work_orders = this.input.work_orders.filter((order) => order.order_number !== number);
    this.input.work_order_materials = this.input.work_order_materials.filter((material) => material.work_order !== number);
    return this;
  }

  asInput(more: Partial<PlanInput> = {}): PlanInput {
    const items = this.items.map(({ minimum: _, smallest_order, in_multiples_of, ...one }) => ({
      code: one.id!, active: true, base_unit: 'piece', decimals: 0, days_together: 0, ...one, smallest_order: smallest_order ? whole(smallest_order) : null, in_multiples_of: in_multiples_of ? whole(in_multiples_of) : null,
    })) as PlanItem[];
    const minimums = this.items.flatMap(({ id, minimum }) => (minimum ? [{ item: id!, warehouse: 'MAIN', minimum: whole(minimum) }] : []));
    const bills: PlanBill[] = Object.keys(this.bills).map((product) => ({ id: `bill of ${product}`, item: product, base_unit: 'piece', makes: whole(1) }));
    const bill_lines: PlanBillLine[] = Object.entries(this.bills).flatMap(([product, materials]) =>
      materials.map(([id, quantity, waste = 0], i) => ({ bill: `bill of ${product}`, line_number: i + 1, item: id, base_quantity: whole(quantity), waste_percent: waste })),
    );
    return { ...this.input, items, bills, bill_lines, minimums: [...minimums, ...this.input.minimums], ...more };
  }
  async plan(more: Partial<PlanInput> = {}): Promise<Answer> {
    const input = this.asInput(more);
    return new Answer(await calculate(input), input);
  }
  /** Rule 264: these items once more, while suggestions to make `standing` of others are open. */
  async again(only: string[], ...standing: [item: string, quantity: number, start: number][]): Promise<string[]> {
    const open = standing.map(([id, quantity, start]) => ({ item: id, place: 'MAIN', quantity: whole(quantity), start_on: T(start), minimum_only: false }));
    return (await this.plan({ only, standing: open })).suggested();
  }
}

/** A plan in the words of the examples. */
export class Answer {
  constructor(readonly plan: Plan, private readonly input: PlanInput) {}
  private day = (day: Day | null) => nameOf(day, this.input.today);

  /** 'make 26 DESK for T+20 on T+18': the kind, the quantity, *needed on* and *start on* or *order on*. */
  suggested(): string[] {
    return this.plan.suggestions.map((one) => `${one.kind} ${one.quantity / 1e5} ${one.item} for ${this.day(one.needed_on)} on ${this.day(one.start_on)}${one.place === 'MAIN' ? '' : ` in ${one.place}`}`);
  }
  /** 'DESK ready T+12, late by 6', or 'DESK waits for TOP'. */
  ready(): string[] {
    return this.plan.suggestions.map((one) => {
      if (one.waits_for.length) return `${one.item} waits for ${one.waits_for.join(', ')}`;
      return `${one.item} ready ${this.day(one.ready_on)}${one.late_by === null ? '' : `, late by ${one.late_by}`}`;
    });
  }
  /** 'P1/1 needed_earlier T+10' or 'P1/1 less_needed 30'. */
  messages(): string[] {
    return this.plan.messages.map(({ kind, id, wanted_on, wanted_quantity }) =>
      [id, kind, ...(wanted_on ? [this.day(wanted_on)] : []), ...(wanted_quantity === null ? [] : [wanted_quantity / 1e5])].join(' '));
  }
  /** '10 DESK of S1/1, T+6, possible T+12'. */
  late(): string[] {
    return this.plan.lateLines.map((line) => {
      const possible = line.waits_for.length ? `waits for ${line.waits_for.join(', ')}` : `possible ${this.day(line.possible_on)}`;
      return `${line.quantity / 1e5} ${line.item} of ${line.sales_order_line}, ${this.day(line.day)}, ${possible}`;
    });
  }
  cover(): Record<string, number> {
    return Object.fromEntries(this.plan.items.map(({ item: id, place, cover }) => [place === 'MAIN' ? id : `${id} in ${place}`, cover / 1e5]));
  }
  problems(): string[] {
    return this.plan.items.flatMap(({ item: id, problems }) => problems.map(({ reason, items, work_orders }) => [id, reason, ...items, ...work_orders].join(' ')));
  }
}
