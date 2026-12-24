import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { TEXTS_BEFORE } from '../maintenance/job-buttons.js';
import { LOCKS } from '../maintenance/locks.js';
import { NOTICES } from '../maintenance/notices.js';
import { HOLDS_PART_OF } from '../maintenance/parts.js';
import { QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 172: a draft issue with a line for every part of the job that has not been asked for. It takes the job first, so of two people who press at once the second
 * finds the draft of the first (EX-06-54). When a part has been asked for says `holdsPartOf`.
 *
 * It refuses nothing about a quantity that posting would refuse, because the draft is there to be corrected by who hands the parts out (rule 2).
 *
 * The lines pass their hook by, as those of Copy do. So this numbers them and gives them their base quantity; one without that goes through the hook.
 *
 * The body has the system's rights, so it checks for the caller that they may see the job, which the platform read as the caller for `ctx.record`, that they work on
 * maintenance, and that the warehouse is one of the job's organization.
 */
const ASK = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('erp_work_on_maintenance')) throw { code: 'NOT_ALLOWED' };
const MOST_LINES = 500; // as many as a movement can have when it is posted. What is left is asked for by pressing again
const Part = ctx.api.object('erp_maintenance_job_part');
const Movement = ctx.api.object('erp_stock_movement');
const Line = ctx.api.object('erp_stock_movement_line');
const title = await ctx.text('title', holes('draft', 'job'));
const message = await ctx.text('message', holes('machine', 'subject', 'warehouse'));
const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const byId = async (object, ids, fields) => {
  const found = new Map();
  for (const some of inChunks([...new Set(ids.filter(Boolean))], 100))
    for (const row of await ctx.api.object(object).find({ where: { id: { $in: some } }, limit: 100, fields: ['id', ...fields] })) found.set(row.id, row);
  return found;
};

return ctx.api.transaction(async () => {
  const job = await takeJob(ctx.recordId);
  if (!job) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { job_number } = job;
  if (job.status === 'done') throw { code: 'JOB_ALREADY_DONE', params: { job: job_number } };
  if (job.status === 'cancelled') throw { code: 'JOB_IS_CANCELLED', params: { job: job_number } };
  const warehouse = input.from_warehouse && (await ctx.api.object('erp_warehouse').findOne({ where: { id: input.from_warehouse } }));
  if (!warehouse || warehouse.organization_id !== job.organization_id) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (warehouse.active === false) throw { code: 'WAREHOUSE_INACTIVE', params: { warehouse: warehouse.code } };

  const parts = await Part.find({ where: { maintenance_job: job.id }, orderBy: [{ field: 'position', order: 'asc' }, { field: 'id', order: 'asc' }], limit: 5000 });
  if (!parts.length) throw { code: 'NOTHING_TO_ASK_FOR', reason: 'no_parts', params: { job: job_number } };
  const named = await byId('erp_stock_movement_line', parts.map((part) => part.movement_line), ['stock_movement']);
  const movements = await byId('erp_stock_movement', [...named.values()].map((line) => line.stock_movement), ['status', 'movement_type', 'maintenance_job']);
  const isAskedFor = ({ movement_line }) => holdsPartOf(job.id, movements.get(named.get(movement_line)?.stock_movement));
  const wanted = parts.filter((part) => !isAskedFor(part)).slice(0, MOST_LINES);
  if (!wanted.length) throw { code: 'NOTHING_TO_ASK_FOR', params: { job: job_number } };

  const items = await byId('erp_item', wanted.map((part) => part.item), ['code', 'kind', 'base_unit', 'decimals']);
  const units = new Map();
  const inOtherUnits = wanted.filter((part) => part.unit !== items.get(part.item).base_unit).map((part) => part.item);
  for (const some of inChunks([...new Set(inOtherUnits)], 100))
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);
  const lines = wanted.map(({ item: id, quantity, unit, position }, i) => {
    const item = items.get(id);
    if (item.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params: { line: String(Number(position) + 1), item: item.code } };
    const line = { line_number: i + 1, item: id, quantity: Number(quantity), unit: unit || item.base_unit };
    const { base_units_per_unit = null, base_quantity = null } = baseQuantity(line, item, units.get(id + '|' + line.unit));
    return { ...line, base_units_per_unit, base_quantity };
  });

  // Its hook fills in the machine of the job. From its number on, nobody else can save a new movement until this transaction ends, so all is ready by now.
  const draft = await Movement.insert({
    movement_type: 'issue', reason: 'own_use', from_warehouse: warehouse.id, maintenance_job: job.id, last_line_number: lines.length,
  });
  const lineIds = new Map();
  const complete = lines.filter((line) => line.base_quantity !== null).map((line) => ({ ...line, stock_movement: draft.id }));
  for (const some of inChunks(complete, 100)) for (const { id, line_number } of await Line.insert(some)) lineIds.set(line_number, id);
  // The hook gives a line the number after the last one.
  const others = lines.filter((line) => line.base_quantity === null);
  for (const line of others) {
    await Movement.update({ id: draft.id, last_line_number: line.line_number - 1 });
    lineIds.set(line.line_number, (await Line.insert({ ...line, stock_movement: draft.id })).id);
  }
  if (others.length) await Movement.update({ id: draft.id, last_line_number: lines.length });
  for (const [i, { id }] of wanted.entries()) await Part.update({ id, movement_line: lineIds.get(i + 1), asked_document: draft.movement_number });

  const machine = await ctx.api.object('erp_equipment').findOne({ where: { id: job.equipment } });
  await tell([warehouse.keeper], {
    about: 'parts_asked_for:' + draft.id,
    title: filled(title, { draft: draft.movement_number, job: job_number }),
    message: filled(message, { machine: machine.name, subject: job.subject, warehouse: warehouse.name }),
    maintenance_job: job.id,
    stock_movement: draft.id,
  });
  return { id: draft.id, movement_number: draft.movement_number };
}, { require: true });
`;

/** Card 6: rule 172. */
export const AskForMaintenanceParts = defineAction({
  name: 'erp_ask_for_maintenance_parts',
  label: 'Ask for Parts',
  objectName: 'erp_maintenance_job',
  icon: 'package-open',
  type: 'script',
  order: 4,
  locations: ['record'],
  requiredPermissions: ['erp_work_on_maintenance'],
  visible: P`record.status in ['open', 'in_progress']`,
  description: 'Makes a draft issue with every part that has not been asked for yet, and tells the keeper of the warehouse.',
  submitText: 'Ask',
  params: [{ field: 'from_warehouse', objectOverride: 'erp_stock_movement', required: true }],
  successMessage: '{{ result.movement_number }} asks for the parts.',
  refreshAfter: true,
  refusals: refusals(
    'DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'JOB_ALREADY_DONE', 'JOB_IS_CANCELLED', 'NOTHING_TO_ASK_FOR', 'WAREHOUSE_INACTIVE', 'SERVICE_NOT_IN_STOCK', 'DOCUMENT_BUSY',
  ),
  // What the keeper is told (rule 174).
  texts: {
    title: { message: '{{draft}} asks for the parts of {{job}}', params: ['draft', 'job'] },
    message: { message: '{{machine}}: {{subject}}. Check the draft, hand the parts out from {{warehouse}} and post it.', params: ['machine', 'subject', 'warehouse'] },
  },
  body: {
    language: 'js',
    source: `${LOCKS}${QUANTITIES}${NOTICES}${TEXTS_BEFORE}${HOLDS_PART_OF}${ASK}`,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30_000,
  },
});
