import { expect, test } from '@playwright/test';
import { extractText, getDocumentProxy } from 'unpdf';
import { tidy, type Desk, type Said } from './desk';

/** In columns and headings the platform's font sets figures of one width, and the PDF names those by the font's own codes instead of by the character. */
const FIGURES: Record<string, string> = Object.fromEntries([...[...'0123456789'].map((figure, at) => [String.fromCharCode(0xe071 + at), figure]), ['\ue093', ','], ['\ue094', '.'], ['\ue095', ':']]);

interface Paper {
  /** The page of the app that is printed, and its heading there in English. The number of the document stands in it. */
  page: string;
  heading: string;
  /** What stands under the names of these fields. */
  says: Said;
  /** Of each line what stands in it, from left to right. */
  lines?: (string | number)[][];
}

/**
 * Presses the button that prints the open document, looks at the paper on the screen, and reads what comes out of the printer. ⚠ A machine without a Chinese font, as in CI, prints boxes, and those have no text: so of a
 * paper in Chinese the words are read on the screen, and only the figures on the paper.
 */
export const prints = async (desk: Desk, object: string, action: string, { page: name, heading, says, lines = [] }: Paper) => {
  const { page, main, words } = desk;
  const number = await desk.itsNumber();
  await desk.press(words.action(object, action));
  await expect(page).toHaveURL(new RegExp(`/page/${name}`));
  const title = words.written('pages', name, heading).replace(/\$\{record\.\w+\}/g, number);
  await expect(main.getByRole('heading', { name: title, exact: true })).toBeVisible();
  const fields = Object.entries(says).map(([field, value]) => `${words.field(object, field)} ${desk.written(object, field, value)}`);
  // The names of the items come after the lines.
  await expect(main.getByRole('cell', { name: desk.platform('common.loading').replace('…', '') })).toHaveCount(0);
  const onScreen = async () => tidy(await main.innerText());
  for (const text of fields) await expect.poll(onScreen, `${title} on the screen`).toContain(text);
  const inOrder = (parts: (string | number)[]) => new RegExp(parts.map((part) => `(?<![\\w.,])${String(part).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w,]|\\.\\d)`).join('.*?'));
  for (const line of lines) await expect.poll(async () => (await main.getByRole('row').allInnerTexts()).map(tidy).some((row) => inOrder(line).test(row)), `${title} has the line ${line.join(' ')}`).toBe(true);

  const file = await page.pdf({ preferCSSPageSize: true });
  await test.info().attach(`${title}.pdf`, { body: file, contentType: 'application/pdf' });
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(file)), { mergePages: false });
  const paper = tidy(text.join(' ').replace(/[\ue000-\uf8ff]/g, (code) => FIGURES[code] ?? code));
  expect(paper, 'the number on the paper').toContain(number);
  const figures = (text: string) => (text.match(/[\w$][\w$.,-]*/g) ?? []).filter((part) => /\d/.test(part)); // such as PO-000003, US$90.00, and 2027, 3 and 10 of a day
  if (words.language === 'en') for (const expected of [title, ...fields]) expect(paper).toContain(expected);
  else for (const expected of fields.flatMap(figures)) expect(paper).toMatch(inOrder([expected]));
  for (const line of lines) expect(paper).toMatch(inOrder(words.language === 'en' ? line : line.filter((part) => !/[\u4e00-\u9fff]/.test(String(part)))));
  await page.goBack();
  await expect(desk.number).toHaveText(number);
};
