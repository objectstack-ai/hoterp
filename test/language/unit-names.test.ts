import { expect, it } from 'vitest';
import { refusals } from '../../src/posting/refusals';
import { refusalsOf } from '../../src/translations/zh-Hans/refusals';

type Texts = { message: string; reasons?: Record<string, { message: string }> };
/** What a sentence fills in, each as it is written: `{{unit}}` shows the code of a unit, and `{{unit | unit}}` its name. */
const filledIn = (message: string) => new Set(message.match(/\{\{[^}]*\}\}/g));
const sentences = (declared: object) =>
  Object.fromEntries(
    Object.entries(declared as Record<string, Texts>).flatMap(([code, { message, reasons = {} }]) => [
      [code, filledIn(message)] as const,
      ...Object.entries(reasons).map(([reason, text]) => [`${code}/${reason}`, filledIn(text.message)] as const),
    ]),
  );

it('a refusal of a unit fills in the same in English and in Chinese, and shows a code in neither', () => {
  const declared = refusals('UNIT_NOT_OF_ITEM', 'BARCODE_CONTRADICTS', 'BARCODE_OF_ANOTHER_UNIT', 'UNIT_NOT_OF_REQUESTED', 'BILL_NOT_ACTIVATED');
  const english = sentences(declared);
  const having = (pattern: RegExp) => Object.keys(english).filter((name) => [...english[name]].some((place) => pattern.test(place)));
  expect(having(/\| unit\}\}$/)).toHaveLength(10);
  // These three show what was sent, which is no code and has no name.
  expect(having(/^\{\{(named_)?units?\}\}$/)).toEqual(['no_code', 'no_item', 'price_no_code'].map((reason) => `UNIT_NOT_OF_ITEM/${reason}`));
  expect(sentences(refusalsOf({ refusals: declared }))).toEqual(english);
});
