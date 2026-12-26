import type { Installed } from './installed';
import { T } from './installed';

type Row = Record<string, any>;
const BY = { order: 'purchasing', request: 'purchasing', make: 'production' } as const;
const dayOf = (value: unknown) => String(value instanceof Date ? value.toISOString() : value).slice(0, 10);
const LINES = {
  purchase_order: ['erp_purchase_order', 'erp_purchase_order_line', 'expected_on'],
  purchase_request: ['erp_purchase_request', 'erp_purchase_request_line', 'needed_by'],
} as const;

/** *Order*, *Request* and *Make* on suggestions, in the words of docs/stages/05/examples.md: 'LEG', or 'PIN T+12' where an item has several. */
export const accepting = (app: Installed) => {
  const nameOfDay = (value: unknown) => {
    const days = Math.round((Date.parse(dayOf(value)) - Date.parse(T())) / 864e5);
    return days ? `T${days > 0 ? '+' : ''}${days}` : 'T';
  };
  const nameOf = (row: Row) => `${row.item_code} ${nameOfDay(row.needed_on)}`;
  /** The open suggestions by name, of all or of these names. */
  const open = async (...names: string[]) => {
    const rows = (await app.rows('erp_suggestion')).filter(({ status }) => status === 'open');
    const found = names.map((name) => rows.filter((row) => row.item_code === name || nameOf(row) === name));
    const wrong = names.find((_, i) => found[i].length !== 1);
    if (wrong) throw new Error(`${wrong} is not one suggestion of ${rows.map(nameOf).join(', ')}`);
    return names.length ? found.map(([row]) => row) : rows;
  };
  const press = (button: keyof typeof BY, ids: string[], params: Record<string, unknown> = {}, by: string = BY[button]) =>
    app.pressTicked('erp_suggestion', `erp_${button}_suggestions`, ids, by as never, params);

  return {
    open,
    press,
    /** Ticks these, presses, and says which were accepted, and why the others were not: `{ yes: ['LEG T+18'], no: { changed: 'BOARD 2026-01-09' } }`. */
    async accept(button: keyof typeof BY, names: string[], params: Record<string, unknown> = {}) {
      const ticked = await open(...names);
      const ids = ticked.map(({ id }) => id);
      const { ok, code, message, data } = await press(button, ids, params);
      const { made = [], ...no } = ok ? data.result ?? data : { [code!]: message };
      const after = (await app.rows('erp_suggestion')).filter(({ id }) => ids.includes(id));
      const yes = after.filter(({ status }) => status === 'accepted').map(nameOf).sort();
      if (ok !== Boolean(yes.length)) throw new Error(`${ok ? 'It worked' : 'It was refused'}, and ${yes.length} are accepted`);
      return { yes, no, made, after };
    },
    /** What was made of an accepted suggestion: '100 LEG for T+18' for each line of the order or request, or '26 DESK from T+18 to T+20'. Its messages are known by `name` then. */
    async draftOf(suggestion: Row, name: string): Promise<string[]> {
      if (suggestion.work_order) {
        const [order] = await app.rows('erp_work_order', { id: suggestion.work_order });
        app.named(name, order.id);
        return [`${order.status}: ${Number(order.quantity)} ${app.codeOf(order.product)} from ${nameOfDay(order.start_on)} to ${nameOfDay(order.due_on)} in ${app.codeOf(order.product_warehouse)}`];
      }
      const field = suggestion.purchase_order ? 'purchase_order' : 'purchase_request';
      const [object, lineObject, on] = LINES[field];
      const [head] = await app.rows(object, { id: suggestion[field] });
      app.named(name, head.id);
      const lines = (await app.rows(lineObject, { [field]: head.id })).sort((a, b) => a.line_number - b.line_number);
      lines.forEach((line, i) => app.named(`${name}/${i + 1}`, line.id));
      return lines.map((line) => `${head.status}: ${Number(line.quantity)}${line.unit === line.base_unit ? '' : ` ${line.unit}`} ${app.codeOf(line.item)} for ${nameOfDay(line[on])} in ${app.codeOf(line.warehouse)}`);
    },
    /** The table of *Plan* on the page of an item: 'T+18 Suggested +100 = 140'. */
    async planOf(item: string) {
      const { rows } = await app.good(app.press('erp_item', 'erp_plan_of_item', app.idOf(item), 'purchasing'));
      return (rows as Row[]).map(({ day, document, comes, needed, balance }) => `${nameOfDay(day)} ${document} ${comes == null ? `-${needed}` : `+${comes}`} = ${balance}`);
    },
  };
};
