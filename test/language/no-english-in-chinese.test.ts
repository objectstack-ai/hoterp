import { expect, it } from 'vitest';
import config from '../../objectstack.config';

// hoterp#857: an English word left among the Chinese passes `pnpm i18n:check`, which only asks whether there is a text.

/** What stays as it is: names of products and files, codes, units, and words that a spreadsheet has to have in English. */
const STAYS = ['HotERP', 'QuickBooks Online', 'Excel', 'CSV', 'CNY', 'BALANCE', 'mm', '°C'];
const KIND_OPENING = '每一行的 Kind 都要写 Opening';
/** The headings that QuickBooks Online knows: src/translations/zh-Hans/objects/export-invoice-row.ts says why. test/money/export holds them. */
const HEADINGS_OF_QUICKBOOKS = /^\.objects\.erp_export_invoice_row\.fields\.\w+\.label$/;

const englishIn = (text: string) => {
  let left = text.replace(/\{\{.*?\}\}|\$\{.*?\}/g, '').replace(KIND_OPENING, '');
  for (const word of STAYS) left = left.replaceAll(new RegExp(`(?<![A-Za-z])${word}(?![A-Za-z])`, 'g'), '');
  return /[A-Za-z]/.test(left);
};

/** Every text at or under a value, by where it stands. */
const textsOf = (value: unknown, path = ''): [string, string][] =>
  typeof value === 'string' ? [[path, value]] : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, inner]) => textsOf(inner, `${path}.${key}`)) : [];

/** The Chinese that is written beside the English where it is used, as the titles in src/pages. */
const besideEnglish = (value: unknown, path = ''): [string, string][] =>
  value && typeof value === 'object' ? Object.entries(value).flatMap(([key, inner]) => (key === 'zh-Hans' ? textsOf(inner, path) : besideEnglish(inner, `${path}.${key}`))) : [];

it('finds a word that was left in English, and knows what stays', () => {
  for (const left of ['Due Date', '到期日 Date', '{{ day }} Due', 'HotERPs']) expect(englishIn(left), left).toBe(true);
  for (const right of ['到期日', '下载 QuickBooks Online 用的 CSV', '{{ result.number }} 已过账', `只能导入期初账单，${KIND_OPENING}。`]) expect(englishIn(right), right).toBe(false);
});

it('no Chinese text of HotERP has a word in English', () => {
  const { translations, ...rest } = config;
  const translated = (translations as Record<string, unknown>[]).flatMap((some) => textsOf(some['zh-Hans']));
  const beside = besideEnglish(rest);
  expect(translated.length).toBeGreaterThan(10_000);
  expect(beside.length).toBeGreaterThan(100);
  expect([...translated, ...beside].filter(([path, text]) => !HEADINGS_OF_QUICKBOOKS.test(path) && englishIn(text)).map(([path, text]) => `${path}: ${text}`)).toEqual([]);
});
