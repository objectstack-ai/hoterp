import { definePage } from '@objectstack/spec/ui';
import { Conversion } from '../objects/conversion.object.js';
import { linesToRead } from './lines.js';
import { companyHeader, details, heading, onPaper, table } from './on-paper.js';
import { ownFieldsOf } from './own-fields.js';

const side = (value: string, title: { en: string; 'zh-Hans': string }, columns: string[]) =>
  linesToRead({ objectName: 'erp_conversion_line', relationshipField: 'conversion', title, filter: [{ field: 'side', operator: 'in', value: [value] }], columns });

/**
 * The page of a conversion: what went out and what came in as two tables, with the loss above them. The platform's own page has one table. Edit opens a form over it with all lines in one: see `linesToRead`. There
 * each line says its side, because the platform's grid does not give a new row the values of its filter.
 */
export const ConversionPage = definePage({
  name: 'erp_conversion',
  label: 'Conversion',
  type: 'record',
  object: 'erp_conversion',
  kind: 'slotted',
  isDefault: true,
  slots: {
    details: [
      { type: 'record:details', properties: { sections: [{ group: 'conversion' }, { group: 'loss' }] } },
      side('out', { en: 'Out', 'zh-Hans': '转出' }, ['line_number', 'item', 'batch', 'shelf', 'quantity', 'base_quantity']),
      side('in', { en: 'In', 'zh-Hans': '转入' }, ['line_number', 'item', 'batch', 'new_batch', 'expires_on', 'shelf', 'quantity', 'base_quantity', 'share', 'share_percentage']),
      { type: 'record:details', properties: { sections: [{ group: 'more' }] } },
      ownFieldsOf(Conversion),
    ],
  },
});

const NUMBER = '${record.conversion_number}';
const DRAFT = "record.status == 'draft'";
/** One table for a warehouse without shelves and one with them: an empty column cannot be left out (rule 392 of docs/stages/07/design.md). */
const lines = (value: string, title: string, before: string[], after: string[]) =>
  [false, true].map((shelves) => table(
    `erp_${value}${shelves ? '_shelves' : ''}`, { childObject: 'erp_conversion_line', relationshipField: 'conversion', title, only: [{ field: 'side', operator: 'in', value: [value] }], sort: ['line_number'] },
    [...before, ...(shelves ? ['shelf'] : []), ...after], `record.on_shelves ${shelves ? '==' : '!='} true`,
  ));

/** For whoever fills the bottles: what to take and what to bring in, each with a place to tick. ⛔ Never what it costs, and no shares. Opened by *Print Sheet*. */
export const ConversionSheet = definePage({
  name: 'erp_conversion_sheet',
  label: 'Conversion Sheet',
  type: 'record',
  object: 'erp_conversion',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        heading({ en: `Conversion ${NUMBER} (Draft)`, 'zh-Hans': `转换单 ${NUMBER}（草稿）` }, DRAFT),
        heading({ en: `Conversion ${NUMBER}`, 'zh-Hans': `转换单 ${NUMBER}` }, "record.status == 'posted'"),
        heading({ en: `Reversed Conversion ${NUMBER}`, 'zh-Hans': `转换单 ${NUMBER}（已冲销）` }, "record.status == 'reversed'"),
        heading({ en: `Reversal ${NUMBER} of a Conversion`, 'zh-Hans': `转换单 ${NUMBER}（冲销单）` }, "record.status == 'reversal'"),
      ],
    },
    {
      name: 'main',
      components: [
        details(['conversion_date', 'warehouse', 'note']),
        ...lines('out', 'Out', ['line_number', 'item_code', 'item', 'batch'], ['quantity', 'unit', 'to_tick']),
        ...lines('in', 'In', ['line_number', 'item_code', 'item', 'batch', 'new_batch', 'expires_on'], ['quantity', 'unit', 'to_tick']),
      ],
    },
  ],
});
