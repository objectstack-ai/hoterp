import { defineAction } from '@objectstack/spec/ui';
import { QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';

/**
 * A new draft with the header and the lines of any movement, dated today by the default of the field. It refuses nothing that posting
 * would refuse, because a copy is there to be corrected.
 *
 * The body has the system's rights, so it checks for the caller that they may see the movement, which the platform read as the caller
 * for `ctx.record`, and that they may enter movements, and takes over what a line cost only when they see costs.
 */
const COPY = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
const Movement = ctx.api.object('erp_stock_movement');
const Line = ctx.api.object('erp_stock_movement_line');
const callerMay = (capability) => (ctx.user.systemPermissions ?? []).includes(capability);
if (!callerMay('erp_enter_stock')) throw { code: 'NOT_ALLOWED' };
const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

return ctx.api.transaction(async () => {
  const original = await Movement.findOne({ where: { id: ctx.recordId } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const lines = [];
  for (let page = []; ; ) {
    const after = page.length ? page[page.length - 1].line_number : 0;
    page = await Line.find({ where: { stock_movement: original.id, line_number: { $gt: after } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000 });
    lines.push(...page);
    if (page.length < 1000) break;
  }

  const items = new Map();
  const units = new Map();
  for (const some of inChunks([...new Set(lines.map((line) => line.item))], 100)) {
    for (const item of await ctx.api.object('erp_item').find({ where: { id: { $in: some } }, limit: 100 })) items.set(item.id, item);
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);
  }

  const { movement_type, reason, from_warehouse, to_warehouse, supplier, customer, party_document_number, equipment, maintenance_job, note } = original;
  const copy = await Movement.insert({
    movement_type, reason, from_warehouse, to_warehouse, supplier, customer, party_document_number, equipment, maintenance_job, note, last_line_number: lines.length,
  });
  const computed = [];
  const refused = [];
  for (const [i, line] of lines.entries()) {
    const { item, batch, quantity, unit } = line;
    const unit_cost = callerMay('erp_see_costs') ? line.unit_cost : null;
    const base = baseQuantity(line, items.get(item), units.get(item + '|' + unit));
    const { base_units_per_unit = null, base_quantity = null } = base;
    (base.refusal ? refused : computed).push({
      stock_movement: copy.id, line_number: i + 1, item, batch, quantity, unit, unit_cost, base_units_per_unit, base_quantity,
    });
  }
  for (const some of inChunks(computed, 100)) await Line.insert(some);
  // A line without a base quantity, which posting will refuse, goes through the line hook, and that gives it the number after the last one.
  for (const line of refused) {
    await Movement.update({ id: copy.id, last_line_number: line.line_number - 1 });
    await Line.insert(line);
  }
  if (refused.length) await Movement.update({ id: copy.id, last_line_number: lines.length });
  return { id: copy.id, movement_number: copy.movement_number };
}, { require: true });
`;

export const CopyMovement = defineAction({
  name: 'erp_copy_movement',
  label: 'Copy',
  objectName: 'erp_stock_movement',
  icon: 'copy',
  type: 'script',
  order: 10,
  locations: ['record'],
  requiredPermissions: ['erp_enter_stock'],
  description: 'Makes a new draft with the same lines, dated today.',
  successMessage: '{{ result.movement_number }} is a new draft with the same lines.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_stock_movement/record/${result.id}' },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED'),
  body: { language: 'js', source: `${QUANTITIES}${COPY}`, capabilities: ['api.read', 'api.write', 'api.transaction'], timeoutMs: 30_000 },
});
