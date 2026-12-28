import { expect, it } from 'vitest';
import { refusals } from '../../src/posting/refusals';
import { refusalsOf } from '../../src/translations/zh-Hans/refusals';

type Texts = { message: string; reasons?: Record<string, { message: string }> };
const formatted = (message: string) => new Set(message.match(/\{\{[^}]*\| unit\}\}/g));
const sentences = (declared: object) =>
  Object.entries(declared as Record<string, Texts>).flatMap(([code, { message, reasons = {} }]) => [
    [code, formatted(message)] as const,
    ...Object.entries(reasons).map(([reason, text]) => [`${code}/${reason}`, formatted(text.message)] as const),
  ]);

it('a refusal that names a unit in English names it in Chinese too, and shows its code in neither', () => {
  const declared = refusals('UNIT_NOT_OF_ITEM', 'BARCODE_CONTRADICTS', 'BARCODE_OF_ANOTHER_UNIT', 'UNIT_NOT_OF_REQUESTED', 'BILL_NOT_ACTIVATED');
  const english = Object.fromEntries(sentences(declared));
  expect(Object.values(english).filter(({ size }) => size)).toHaveLength(8);
  expect(Object.fromEntries(sentences(refusalsOf({ refusals: declared })))).toEqual(english);
});
