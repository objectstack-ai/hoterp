import { DAYS } from '../posting/days.js';
import { QUANTITIES } from '../posting/quantities.js';

/**
 * What a person fills in on an inspection. Source text for the hook in src/hooks/inspection-check.hook.ts, after `QUALITY_LOCKS`, before update.
 *
 * Every such change takes the inspection first. So it waits for a Finish under way and is refused then, and because it is in one transaction with the change, a Finish
 * waits for the change and sees it (rule 8, as for a line). A row stays on its inspection, or one that is not OK could be put on another. Leaves `row`, the row as
 * it will be, and `inspection`.
 */
export const rowOf = `
      const row = { ...ctx.previous, ...ctx.input };
      if (row.inspection !== ctx.previous.inspection) throw { code: 'LINE_STAYS', reason: 'inspection' };
      const inspection = await takeInspection(ctx.previous.inspection);
      const { status, inspection_number } = inspection;
      if (status !== 'in_progress') throw { code: 'CHECK_NOT_OPEN', reason: status === 'open' ? undefined : 'closed', params: { inspection: inspection_number } };
`;

/**
 * Rule 206, after `rowOf`. The result of what is measured follows from its value and its limits, and `ctx.input` gets it, so a person sees at once whether a value is OK.
 * They are compared as whole numbers of hundred-thousandths. A table sends the result it shows together with a new value, so an old one that comes along refuses nothing;
 * one that a person chose does (RESULT_NOT_POSSIBLE).
 *
 * A device is looked at when a value or the device is saved, and not again later (DEVICE_NOT_USABLE). It is refused by its date. ⛔ With part 6E-2 of the equipment half
 * it is refused by its run too, *next due at* below the run of the machine: whichever of the two is merged second adds it.
 */
export const rowFilledIn = `${QUANTITIES}${DAYS}
      const { what } = row;
      const isEmpty = (value) => value === null || value === undefined || value === '';
      const other = (field) => (row[field] ?? null) !== (ctx.previous[field] ?? null);
      if (row.kind !== 'measured') {
        if (!isEmpty(row.value)) throw { code: 'RESULT_NOT_POSSIBLE', reason: 'value', params: { what } };
        return;
      }
      const value = isEmpty(row.value) ? null : whole(row.value);
      const isBeyond = (!isEmpty(row.lowest) && value < whole(row.lowest)) || (!isEmpty(row.highest) && value > whole(row.highest));
      const result = value === null ? null : isBeyond ? 'not_ok' : 'ok';
      if (ctx.input.result && ctx.input.result !== result && other('result')) throw { code: 'RESULT_NOT_POSSIBLE', params: { what } };
      ctx.input.result = result;

      const otherValue = value !== (isEmpty(ctx.previous.value) ? null : whole(ctx.previous.value));
      if (!row.device_needed || !(otherValue || other('device')) || (value === null && !row.device)) return;
      const machine = row.device ? await ctx.api.object('erp_equipment').findOne({ where: { id: row.device } }) : null;
      if (!machine) throw { code: 'DEVICE_NOT_USABLE', params: { what } };
      const device = machineOf(machine);
      if (!machine.active) throw { code: 'DEVICE_NOT_USABLE', reason: 'inactive', params: { what, device } };
      const [first] = await ctx.api.object('erp_maintenance_plan').find({
        where: { equipment: machine.id, active: true, certificate_required: true }, orderBy: [{ field: 'next_due_on', order: 'asc' }], fields: ['id', 'name', 'next_due_on'], limit: 1,
      });
      if (!first) throw { code: 'DEVICE_NOT_USABLE', reason: 'no_certificate', params: { what, device } };
      const due_on = String(first.next_due_on).slice(0, 10);
      if (due_on < dayOf(new Date())) throw { code: 'DEVICE_NOT_USABLE', reason: 'overdue', params: { what, device, plan: first.name, due_on } };
`;
