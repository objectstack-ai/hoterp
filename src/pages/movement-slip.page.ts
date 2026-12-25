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

/** Of a receipt: the lines that nobody may use before they are inspected (docs/stages/06-quality/design.md, *Screens*), by the number of the line, as they are when it is printed. */
const waiting = table(
  'erp_waiting',
  {
    childObject: 'erp_inspection', relationshipField: 'source_record', title: 'Lines That Wait for Inspection', sort: ['source_line_number', 'inspection_number'],
    only: [{ field: 'status', operator: 'in', value: ['open', 'in_progress'] }],
  },
  ['source_line_number', 'inspection_number', 'item', 'batch', 'quantity', 'where_they_stand'],
  // For somebody who may not read inspections the table would print a refusal.
  "record.movement_type == 'receipt' && record.status == 'posted' && current_user.can('erp_inspection', 'read')",
);

/** The receipt, issue or transfer slip that goes with the goods. ⛔ Never what they cost. Opened by *Print Slip*. */
export const MovementSlip = definePage({
  name: 'erp_movement_slip',
  label: 'Movement Slip',
  type: 'record',
  object: 'erp_stock_movement',
  print: { paperSize: 'A4', margins: { top: 15, right: 12, bottom: 15, left: 12 }, pageNumbers: true, repeatHeader: true },
  regions: [
    { name: 'header', components: [...headings, details(['movement_number', 'movement_date', 'reverses'])] },
    {
      name: 'main',
      components: [
        details(['reason', 'from_warehouse', 'to_warehouse']),
        // An empty field prints as a dash, so whichever of the two there is none of is left out.
        details(['supplier', 'party_document_number', 'note'], '!isBlank(record.supplier) && isBlank(record.customer)'),
        details(['customer', 'party_document_number', 'note'], 'isBlank(record.supplier) && !isBlank(record.customer)'),
        details(['supplier', 'customer', 'party_document_number', 'note'], '!isBlank(record.supplier) && !isBlank(record.customer)'),
        details(['party_document_number', 'note'], 'isBlank(record.supplier) && isBlank(record.customer)'),
        {
          type: 'record:line_items',
          properties: {
            childObject: 'erp_stock_movement_line',
            relationshipField: 'stock_movement',
            readonly: true,
            sort: [{ field: 'line_number', order: 'asc' }],
            columns: [{ name: 'line_number' }, { name: 'item_code' }, { name: 'item' }, { name: 'batch' }, { name: 'quantity' }, { name: 'unit' }],
          },
        },
        waiting,
      ],
    },
  ],
});
