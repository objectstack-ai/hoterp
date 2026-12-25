import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, onPaper, remark, table } from './on-paper.js';

// ⛔ Card 6 finishes these three.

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
        remark({ en: `Rejected: ${RULE} Date: ${RULE} Signature: ${RULE}`, 'zh-Hans': `不合格数量：${RULE} 日期：${RULE} 签名：${RULE}` }, UNFINISHED),
        details(['accepted_quantity', 'rejected_quantity', 'inspector', 'finished_at', 'note'], DONE),
      ],
    },
  ],
});

/** Large, for the goods. An A5 sheet, because no smaller one can be chosen (docs/stages/06-quality/trials.md). Opened by *Print Label*. */
const large = (content: { en: string; 'zh-Hans': string }, variant: 'h1' | 'h2' = 'h2', visibleWhen?: string) => ({ type: 'element:text' as const, visibleWhen, properties: { content, variant } });
export const HeldLabel = definePage({
  name: 'erp_held_label',
  label: 'Label of Held Goods',
  type: 'record',
  object: 'erp_hold',
  print: { paperSize: 'A5', orientation: 'landscape', margins: { top: 10, right: 10, bottom: 10, left: 10 }, pageNumbers: false },
  regions: [
    {
      name: 'main',
      components: [
        large({ en: 'HELD', 'zh-Hans': '已扣留' }, 'h1', "record.status == 'open'"),
        large({ en: 'NOT HELD ANY MORE', 'zh-Hans': '已解除扣留' }, 'h1', "record.status != 'open'"),
        large({ en: '${record.hold_number}', 'zh-Hans': '${record.hold_number}' }),
        large({ en: '${record.item.code} ${record.item.name}', 'zh-Hans': '${record.item.code} ${record.item.name}' }),
        details(['quantity', 'batch', 'reason', 'warehouse', 'where_they_stand', 'responsible']),
      ],
    },
  ],
});

/** For the supplier: what is wrong and the pictures. ⛔ No price, and nothing of what is thought about it inside the company. Opened by *Print Complaint*. */
export const Complaint = definePage({
  name: 'erp_complaint',
  label: 'Complaint to a Supplier',
  type: 'record',
  object: 'erp_hold',
  ...onPaper,
  regions: [
    { name: 'header', components: [companyHeader, heading({ en: 'Complaint ${record.hold_number}', 'zh-Hans': '质量投诉 ${record.hold_number}' })] },
    { name: 'main', components: [details(['supplier', 'item', 'batch', 'quantity', 'reason', 'source_document_number']), details(['what_is_wrong']), details(['pictures'])] },
  ],
});
