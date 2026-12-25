/**
 * For rule 107 of docs/stages/04/design.md: `isNamed(material, work_order)`, whether a line of an issue or a return names the material, or a row of the ledger that a
 * report wrote, whatever has become of that document. Source text, because a body cannot import. ⛔ Never copy it by hand.
 */
export const MATERIAL_NAMED = `
const isNamed = async (material, work_order) => {
  if (await ctx.api.object('erp_material_issue_line').findOne({ where: { material }, fields: ['id'] })) return true;
  const reports = await ctx.api.object('erp_production_report').find({ where: { work_order, status: { $ne: 'draft' } }, fields: ['id'], limit: 10000 });
  for (let i = 0; i < reports.length; i += 100) {
    const source_record = { $in: reports.slice(i, i + 100).map((report) => report.id) };
    if (await ctx.api.object('erp_stock_ledger').findOne({ where: { source_object: 'erp_production_report', source_record, source_line: material }, fields: ['id'] })) return true;
  }
  return false;
};
`;
