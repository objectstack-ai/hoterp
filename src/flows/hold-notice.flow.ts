import { P } from '@objectstack/spec';
import { defineFlow } from '@objectstack/spec/automation';

type Value = ReturnType<typeof P>;
const next = (source: string, target: string) => ({ id: `${source}_${target}`, source, target, type: 'default' as const });
const when = (source: string, target: string, label: string, condition: Value) => ({ ...next(source, target), type: 'conditional' as const, label, condition });
const otherwise = (source: string, target: string, label: string) => ({ ...next(source, target), isDefault: true, label });
/** Stores words in the language of the company, and not in that of whoever reads them. Their Chinese is under `records` of this flow. */
const write = (id: string, label: string, notice_title: string, notice_message: string) => ({
  id,
  type: 'update_record' as const,
  label,
  config: {
    objectName: 'erp_hold',
    filter: { id: P`record.id` },
    fields: { notice_title: { dialect: 'template' as const, source: notice_title }, notice_message: { dialect: 'template' as const, source: notice_message } },
  },
});

const TITLE = '{{ record.hold_number }}: {{ the_item.name }} is held';
const MESSAGE = '{{ record.quantity }} {{ the_item.code }} wait for a decision. {{ record.what_is_wrong }}';

/**
 * Rule 220: whoever is responsible is told that something is held, unless they held it themselves. It starts when the hold is committed, so a hold that is taken
 * back with its transaction tells nobody. ⛔ An action that makes a hold leaves *responsible* empty where that person is banned or has left, as rule 25 has it: then the
 * administrators are told, and why. ⛔ Card 6 finishes this file.
 */
export const HoldNotice = defineFlow({
  name: 'erp_hold_notice',
  label: 'Held Goods Notice',
  description: 'Tells whoever is responsible that goods are held.',
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  nodes: [
    { id: 'start', type: 'start', label: 'Something is held', config: { objectName: 'erp_hold', triggerType: 'record-after-create' } },
    { id: 'whom', type: 'decision', label: 'Who is to be told?' },
    { id: 'item', type: 'get_record', label: 'Read the item', config: { objectName: 'erp_item', filter: { id: P`record.item` }, outputVariable: 'the_item' } },
    { id: 'reader', type: 'decision', label: 'Is somebody responsible?' },
    write('say', 'Say what is held', TITLE, MESSAGE),
    // The wide space: see `WHY` in src/flows/maintenance-notice.flow.ts.
    write(
      'say_nobody', 'Say why it comes to them', TITLE,
      `${MESSAGE}\u2003This goes to the administrators because nobody who is responsible for these goods can read it. See to the inspection plan of the item, or the keeper of the warehouse.`,
    ),
    { id: 'read', type: 'get_record', label: 'Read what it says', config: { objectName: 'erp_hold', filter: { id: P`record.id` }, outputVariable: 'the_hold' } },
    {
      id: 'tell',
      type: 'notify',
      label: 'Tell them',
      config: {
        recipients: P`record.responsible != null ? [record.responsible] : ['role:owner', 'role:admin']`,
        channels: ['inbox'],
        title: '{{ the_hold.notice_title }}',
        message: '{{ the_hold.notice_message }}',
        sourceObject: 'erp_hold',
        sourceId: P`record.id`,
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    next('start', 'whom'),
    when('whom', 'end', 'They held it themselves', P`record.responsible != null && record.created_by == record.responsible`),
    otherwise('whom', 'item', 'Somebody else'),
    next('item', 'reader'),
    when('reader', 'say_nobody', 'No', P`record.responsible == null`),
    otherwise('reader', 'say', 'Yes'),
    next('say', 'read'),
    next('say_nobody', 'read'),
    next('read', 'tell'),
    next('tell', 'end'),
  ],
});
