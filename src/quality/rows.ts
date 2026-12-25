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
 * Rule 206, after `rowOf`. ⛔ Card 3 writes it, and nothing but it. Still to come: the result of what is measured, from its value and its limits
 * (RESULT_NOT_POSSIBLE), and the device where one is needed (DEVICE_NOT_USABLE).
 */
export const rowFilledIn = `
`;
