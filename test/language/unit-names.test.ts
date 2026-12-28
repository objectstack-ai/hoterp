import { expect, it } from 'vitest';
import { refusals } from '../../src/posting/refusals';
import { refusalsOf } from '../../src/translations/zh-Hans/refusals';

type Texts = { message: string; reasons?: Record<string, { message: string }> };
const formatted = (message: string) => new Set(message.match(/\{\{[^}]*\| unit\}\}/g));
const bare = (message: string) => message.match(/\{\{(named_)?units?\}\}/g) ?? [];
const sentences = (declared: object) =>
  Object.entries(declared as Record<string, Texts>).flatMap(([code, { message, reasons = {} }]) => [
    [code, { names: formatted(message), codes: bare(message) }] as const,
    ...Object.entries(reasons).map(([reason, text]) => [`${code}/${reason}`, { names: formatted(text.message), codes: bare(text.message) }] as const),
  ]);

it('a refusal that names a unit in English names it in Chinese too, and shows a code in neither', () => {
  const declared = refusals('UNIT_NOT_OF_ITEM', 'BARCODE_CONTRADICTS', 'BARCODE_OF_ANOTHER_UNIT', 'UNIT_NOT_OF_REQUESTED', 'BILL_NOT_ACTIVATED');
  const english = Object.fromEntries(sentences(declared));
  expect(Object.values(english).filter(({ names }) => names.size)).toHaveLength(10);
  // These three show what was sent, which is no code and has no name.
  expect(Object.keys(english).filter((name) => english[name].codes.length)).toEqual(['no_code', 'no_item', 'price_no_code'].map((reason) => `UNIT_NOT_OF_ITEM/${reason}`));
  expect(Object.fromEntries(sentences(refusalsOf({ refusals: declared })))).toEqual(english);
});
