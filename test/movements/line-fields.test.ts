import { expect, it } from 'vitest';
import config from '../../objectstack.config';

type Field = { type: string; reference?: string; inlineEdit?: string; readonly?: boolean; inlineColumns?: { name: string; autofill?: boolean }[] };
type Fields = Record<string, Field>;
const objects = new Map((config.objects as unknown as { name: string; fields: Fields }[]).map(({ name, fields }) => [name, fields]));

/** What choosing a record is meant to fill in, as `line object.field from chosen object`. */
const MEANT: string[] = [];

/**
 * A grid of lines copies what a chosen record has under the name of a column into that column, and nothing on the screen says so. The
 * barcode of a chosen item once came onto the line that way, and turned a typed box into a piece. A column with `autofill: false` copies nothing
 * (test/browser/orders.spec.ts), and what a field declares in `lookupAutofill` is filled in all the same.
 */
it('choosing a record on a line of a document fills in nothing that the line only happens to call by the same name', () => {
  const lines = [...objects].filter(([, fields]) => Object.values(fields).some(({ type, inlineEdit }) => type === 'master_detail' && inlineEdit));
  expect(lines.map(([name]) => name)).toEqual(expect.arrayContaining(['erp_stock_movement_line', 'erp_stock_count_line']));

  const isTyped = ({ type, readonly }: Field) => !readonly && !['lookup', 'master_detail', 'formula'].includes(type);
  const copied = lines.flatMap(([line, fields]) => {
    const columns = Object.values(fields).flatMap(({ inlineColumns = [] }) => inlineColumns);
    return Object.entries(fields)
      .filter(([name, { type, readonly }]) => type === 'lookup' && !readonly && columns.find((column) => column.name === name)?.autofill !== false)
      .flatMap(([, { reference }]) => {
        const chosen = objects.get(reference!) ?? {};
        return Object.keys(fields).filter((name) => name in chosen && isTyped(fields[name])).map((name) => `${line}.${name} from ${reference}`);
      });
  });
  expect(copied).toEqual(MEANT);
});
