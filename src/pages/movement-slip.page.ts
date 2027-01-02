import { definePage } from '@objectstack/spec/ui';
import { table } from './on-paper.js';

const heading = (content: { en: string; 'zh-Hans': string }, visibleWhen: string) => ({ type: 'element:text' as const, visibleWhen, properties: { content, variant: 'h1' as const } });

/** Says at once whether the goods have moved: a slip of a draft, or of what was taken back, must not pass for a real one. */
const headings = [
  { type: 'receipt', label: 'Receipt', of: 'a Receipt', zh: '入库单' },
  { type: 'issue', label: 'Issue', of: 'an Issue', zh: '出库单' },
  { type: 'transfer', label: 'Transfer', of: 'a Transfer', zh: '调拨单' },
].flatMap(({ type, label, of, zh }) => [
  heading({ en: `Draft ${label}`, 'zh-Hans': `${zh}（草稿）` }, `record.movement_type == '${type}' && record.status == 'draft'`),
  heading({ en: label, 'zh-Hans': zh }, `record.movement_type == '${type}' && record.status == 'posted'`),
  heading({ en: `Reversal of ${of}`, 'zh-Hans': `${zh}（冲销单）` }, `record.movement_type == '${type}' && record.status == 'reversal'`),
  heading({ en: `Reversed ${label}`, 'zh-Hans': `${zh}（已冲销）` }, `record.movement_type == '${type}' && record.status == 'reversed'`),
]);

const details = (fields: string[], visibleWhen?: string) => ({ type: 'record:details' as const, visibleWhen, properties: { sections: [{ columns: 3 as const, fields }] } });

const WAITS = ['open', 'in_progress'];
/** Which documents have goods that wait. A thousand inspections that are not done are more than anybody has; the newest are read, and a slip is printed when the goods come. */
const WAITING_NOW = `/api/v1/data/erp_inspection?filter=${encodeURIComponent(JSON.stringify({ status: { $in: WAITS } }))}&select=id,source_record&sort=-created_at&limit=1000`;
/**
 * Of a receipt: the lines that nobody may use before they are inspected (docs/stages/06-quality/design.md, *Screens*), by the number of the line, as they are when it is printed.
 * The table itself cannot say that it is not there when it is empty, so it is asked first whether anything of this receipt waits.
 */
const waiting = {
  type: 'page:section' as const,
  id: 'erp_waiting_asked',
  // Somebody who may not read inspections would get a refusal on the paper.
  visibleWhen: "record.movement_type == 'receipt' && record.status == 'posted' && current_user.can('erp_inspection', 'read')",
  properties: {
    children: [{
      ...table(
        'erp_waiting',
        {
          childObject: 'erp_inspection', relationshipField: 'source_record', title: 'Lines That Wait for Inspection', sort: ['source_line_number', 'inspection_number'],
          only: [{ field: 'status', operator: 'in', value: WAITS }],
        },
        ['source_line_number', 'inspection_number', 'item', 'batch', 'quantity', 'where_they_stand'],
        // `data` is what `dataSource` below has read. In brackets, because the linter takes `data.` for a mistake here, though the platform documents it.
        '(data).exists(one, one.source_record == record.id)',
      ),
      dataSource: { provider: 'api' as const, read: { url: WAITING_NOW }, path: 'records', face: 'quiet' as const },
    }],
  },
};

/** The table cannot leave out a column that is empty, so there is one for each: a warehouse without shelves shows none (rule 392 of docs/stages/07/design.md). */
const lines = (shelves: string[], visibleWhen: string) => ({
  type: 'record:line_items' as const,
  visibleWhen,
  properties: {
    childObject: 'erp_stock_movement_line',
    relationshipField: 'stock_movement',
    readonly: true,
    sort: [{ field: 'line_number', order: 'asc' as const }],
    columns: ['line_number', 'item_code', 'item', 'batch', ...shelves, 'quantity', 'unit'].map((name) => ({ name })),
  },
});

/** The receipt, issue or transfer slip that goes with the goods. ⛔ Never what they cost. Opened by *Print Slip*. */
export const MovementSlip = definePage({
  name: 'erp_movement_slip',
  label: 'Movement Slip',
  type: 'record',
  object: 'erp_stock_movement',
  print: { paperSize: 'A4', margins: { top: 15, right: 12, bottom: 15, left: 12 }, pageNumbers: true, repeatHeader: true },
  regions: [
    { name: 'header', components: [...headings, details(['movement_number', 'movement_date', 'reverses']), details(['replaces'], '!isBlank(record.replaces)')] },
    {
      name: 'main',
      components: [
        details(['reason', 'from_warehouse', 'to_warehouse']),
        // An empty field prints as a dash, so whichever of the two there is none of is left out.
        details(['supplier', 'party_document_number', 'note'], '!isBlank(record.supplier) && isBlank(record.customer)'),
        details(['customer', 'party_document_number', 'note'], 'isBlank(record.supplier) && !isBlank(record.customer)'),
        details(['supplier', 'customer', 'party_document_number', 'note'], '!isBlank(record.supplier) && !isBlank(record.customer)'),
        details(['party_document_number', 'note'], 'isBlank(record.supplier) && isBlank(record.customer)'),
        lines([], 'record.slip_with_shelves != true'),
        lines(['shelf'], "record.slip_with_shelves == true && record.movement_type != 'transfer'"),
        lines(['shelf', 'to_shelf'], "record.slip_with_shelves == true && record.movement_type == 'transfer'"),
        waiting,
      ],
    },
  ],
});
