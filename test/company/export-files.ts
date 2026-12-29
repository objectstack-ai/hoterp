import { expect } from 'vitest';
import type { Month, Row } from './month';

/** The rows of a file with commas between its fields: quotes around a field, and two of them for one inside it. */
export const csvRows = (text: string): string[][] => {
  const rows: string[][] = [[]];
  // A field in quotes or without them, and what ends it.
  for (const [, quoted, plain, end] of text.replace(/^\uFEFF/, '').replace(/\r?\n$/, '').matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    rows.at(-1)!.push(quoted === undefined ? plain : quoted.replaceAll('""', '"'));
    if (!end) break;
    if (end !== ',') rows.push([]);
  }
  return rows;
};

/** Downloads every file of an export, by the link that the button *CSV* has, and reads it: by the sheet its rows, each by the headings. */
export const downloaded = async (m: Month, name: string): Promise<Record<string, Row[]>> => {
  const files = (await m.rows('accounts', 'erp_export_file', { accounting_export: m.of(name) })).sort((a, b) => a.position - b.position);
  const sheets: Record<string, Row[]> = {};
  for (const { id, sheet, part, columns, rows: count } of files) {
    expect(part, `the files of ${sheet}`).toBe(1);
    const rows = sheet === 'quickbooks_invoices' ? 'erp_export_invoice_row' : 'erp_export_row';
    const link = (format: string) => `/api/v1/data/${rows}/export?format=${format}&fields=${columns}&orderby=row_number:asc&limit=50000&filter=${encodeURIComponent(JSON.stringify({ export_file: id }))}`;
    const response = await m.day.people.accounts.download(link('csv'));
    expect(response.status, sheet).toBe(200);
    const [headings, ...read] = csvRows(await response.text());
    expect(headings).toHaveLength(columns.split(',').length);
    expect(read, sheet).toHaveLength(Number(count));
    sheets[sheet] = read.map((row) => Object.fromEntries(headings.map((heading, i) => [heading, row[i]])));
    if (sheet === 'quickbooks_invoices') continue;
    const excel = Buffer.from(await (await m.day.people.accounts.download(link('xlsx'))).arrayBuffer());
    expect(excel.subarray(0, 2).toString(), `${sheet} for Excel`).toBe('PK');
  }
  return sheets;
};
