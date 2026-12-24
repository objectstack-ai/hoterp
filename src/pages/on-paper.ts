/**
 * What every print of stages 2 and 4 is put together from. Card 11 of stage 2 and card 8 of stage 4 lay the prints out.
 *
 * PLATFORM-CANDIDATE objectstack-ai/objectstack#44078: the company's name and address are asked for as a company profile. Until then an
 * administrator writes them once into the first text of each print, which is the same in every language.
 */
export const onPaper = {
  print: { paperSize: 'A4' as const, margins: { top: 15, right: 12, bottom: 15, left: 12 }, pageNumbers: true, repeatHeader: true },
};
export const companyHeader = {
  id: 'erp_company_header',
  type: 'element:text' as const,
  properties: { content: 'Your company, street, postcode and city', variant: 'body' as const },
};
export const heading = (content: { en: string; 'zh-Hans': string }, visibleWhen?: string) => ({
  type: 'element:text' as const, visibleWhen, properties: { content, variant: 'h1' as const },
});
export const details = (fields: string[], visibleWhen?: string) => ({
  type: 'record:details' as const, visibleWhen, properties: { sections: [{ columns: 3 as const, fields }] },
});
export const linesOf = (childObject: string, relationshipField: string, columns: string[], sortBy = 'line_number') => ({
  type: 'record:line_items' as const,
  properties: {
    childObject,
    relationshipField,
    readonly: true,
    sort: [{ field: sortBy, order: 'asc' as const }],
    columns: columns.map((name) => ({ name })),
  },
});
