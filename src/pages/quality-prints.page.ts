import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, onPaper, remark, table } from './on-paper.js';

const UNFINISHED = "record.status in ['open', 'in_progress']";
const DONE = "record.status == 'done'";
const CANCELLED = "record.status == 'cancelled'";
const RULE = '_'.repeat(18);

/** Empty to fill in on paper, or with its results. Before Start there are no rows, because the plan can still change (rule 205). Opened by *Print Inspection Sheet*. */
export const InspectionSheet = definePage({
  name: 'erp_inspection_sheet',
  label: 'Inspection Sheet',
  type: 'record',
  object: 'erp_inspection',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        heading({ en: 'Inspection ${record.inspection_number}', 'zh-Hans': '检验单 ${record.inspection_number}' }, `!(${CANCELLED})`),
        heading({ en: 'Cancelled Inspection ${record.inspection_number}', 'zh-Hans': '已取消的检验单 ${record.inspection_number}' }, CANCELLED),
      ],
    },
    {
      name: 'main',
      components: [
        details(['item', 'quantity', 'look_at_quantity', 'warehouse', 'batch', 'where_they_stand', 'supplier', 'source_document_number', 'plan']),
        table(
          'erp_checks', { childObject: 'erp_inspection_check', relationshipField: 'inspection', title: 'Checks', sort: ['position'] },
          ['what', 'how_to', 'piece', 'lowest', 'highest', 'unit', 'value', 'result', 'note'],
        ),
        remark({ en: 'The checks are printed once the inspection is started.', 'zh-Hans': '开始检验后才会打印检验项目。' }, "record.status == 'open'"),
        remark({ en: `Rejected: ${RULE} Date: ${RULE} Signature: ${RULE}`, 'zh-Hans': `不合格数量：${RULE} 日期：${RULE} 签名：${RULE}` }, UNFINISHED),
        details(['accepted_quantity', 'rejected_quantity', 'inspector', 'finished_at', 'note'], DONE),
      ],
    },
  ],
});

/**
 * To be read from across the hall: `times` the largest text of a screen, 30 px. ⛔ Not in rem: the linter knows only the sizes of a screen and refuses any other, also on paper.
 * `style` does not reach the text.
 */
const large = (id: string, content: { en: string; 'zh-Hans': string }, times: number, visibleWhen?: string) => ({
  type: 'element:text' as const,
  id,
  visibleWhen,
  responsiveStyles: { large: { fontSize: `calc(${times} * var(--font-size-3xl))`, lineHeight: '1.15' } },
  properties: { content, variant: 'h1' as const },
});
const PIECES = 'record.operation != null';
/** An A5 sheet, because no smaller one can be chosen (docs/stages/06-quality/trials.md). */
const onLabel = { print: { paperSize: 'A5' as const, orientation: 'landscape' as const, margins: { top: 10, right: 10, bottom: 10, left: 10 }, pageNumbers: false } };
/** For pieces that stay in the workshop until somebody has inspected them, so that nobody takes them on. Opened by *Print Label* of an inspection. */
export const WaitingLabel = definePage({
  name: 'erp_waiting_label',
  label: 'Label of Pieces to Inspect',
  type: 'record',
  object: 'erp_inspection',
  ...onLabel,
  regions: [
    {
      name: 'main',
      components: [
        large('erp_to_inspect', { en: 'TO INSPECT', 'zh-Hans': '待检验' }, 2.6, UNFINISHED),
        large('erp_not_waiting', { en: 'NOT WAITING ANY MORE', 'zh-Hans': '不再等待检验' }, 1.6, `!(${UNFINISHED})`),
        large('erp_inspection_number', { en: '${record.inspection_number}', 'zh-Hans': '${record.inspection_number}' }, 1.4),
        large('erp_waiting_item', { en: '${record.item.code} ${record.item.name}', 'zh-Hans': '${record.item.code} ${record.item.name}' }, 1),
        details(['quantity', 'batch', 'work_order', 'operation', 'where_they_stand', 'plan']),
      ],
    },
  ],
});
/** For the goods, and for pieces in the workshop. Opened by *Print Label* of what is held. */
export const HeldLabel = definePage({
  name: 'erp_held_label',
  label: 'Label of Held Goods',
  type: 'record',
  object: 'erp_hold',
  ...onLabel,
  regions: [
    {
      name: 'main',
      components: [
        large('erp_held', { en: 'HELD', 'zh-Hans': '已扣留' }, 3, "record.status == 'open'"),
        large('erp_not_held', { en: 'NOT HELD ANY MORE', 'zh-Hans': '已解除扣留' }, 1.6, "record.status != 'open'"),
        large('erp_hold_number', { en: '${record.hold_number}', 'zh-Hans': '${record.hold_number}' }, 1.4),
        large('erp_held_item', { en: '${record.item.code} ${record.item.name}', 'zh-Hans': '${record.item.code} ${record.item.name}' }, 1),
        // What is left, because decisions have taken the rest from the pile.
        details(['left_quantity', 'batch', 'reason', 'warehouse', 'where_they_stand', 'responsible'], `!(${PIECES})`),
        // Pieces in the workshop are in no warehouse yet.
        details(['left_quantity', 'batch', 'reason', 'work_order', 'operation', 'where_they_stand', 'responsible'], PIECES),
      ],
    },
  ],
});

/**
 * `record:details` draws a picture as wide as a fingernail, and of more than three only the first three. So each has a block of its own, two on a sheet, and none for what is not there.
 * The blocks have to be declared one by one. On a paper with more pictures than that, a sentence says so.
 */
const PICTURES = 20;
const has = (count: number) => `!isBlank(record.pictures) && size(record.pictures) > ${count}`;
const picture = (at: number) => ({
  type: 'page:section' as const,
  id: `erp_picture_${at + 1}`,
  visibleWhen: has(at),
  // Not in `responsiveStyles`: see `totalOf` in on-paper.ts.
  style: { breakInside: 'avoid' },
  properties: { children: [{ type: 'element:image' as const, properties: { src: `/api/v1/storage/files/\${record.pictures[${at}].id}`, fit: 'contain' as const, height: 430 } }] },
});
/** For the supplier: what is wrong and the pictures. ⛔ No price, and nothing of what is thought about it inside the company. Opened by *Print Complaint*. */
export const Complaint = definePage({
  name: 'erp_complaint',
  label: 'Complaint to a Supplier',
  type: 'record',
  object: 'erp_hold',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        heading({ en: 'Complaint ${record.hold_number}', 'zh-Hans': '质量投诉 ${record.hold_number}' }, `!(${CANCELLED})`),
        heading({ en: 'Cancelled Complaint ${record.hold_number}', 'zh-Hans': '已取消的质量投诉 ${record.hold_number}' }, CANCELLED),
      ],
    },
    {
      name: 'main',
      components: [
        details(['supplier', 'item', 'batch', 'not_ok_quantity', 'reason', 'source_document_number']),
        details(['what_is_wrong']),
        ...Array.from({ length: PICTURES }, (_, at) => picture(at)),
        remark({ en: `There are more pictures than the ${PICTURES} that are printed here.`, 'zh-Hans': `照片较多，这里只打印前 ${PICTURES} 张。` }, has(PICTURES)),
      ],
    },
  ],
});
