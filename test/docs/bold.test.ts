import { readFileSync, readdirSync } from 'node:fs';
import { parse, postprocess, preprocess } from 'micromark';
import { gfm } from 'micromark-extension-gfm';
import { describe, expect, it } from 'vitest';

/**
 * What is wrong with the bold text of a page, with the line, as the parser of the website reads it. In Chinese a `**` between a punctuation mark and a letter does not end the words before it, or does not begin
 * those after it: a space beside it does. The first such mark of a paragraph either shows, or begins bold text inside other bold text.
 */
const wrongBold = (text: string) => {
  // What stands before a page is no Markdown. Its lines stay, so that the numbers are those of the file.
  const page = text.replace(/^---\n[\s\S]*?\n---\n/, (head) => head.replace(/[^\n]/g, ''));
  const lines = page.split('\n');
  const wrong = new Set<string>();
  const say = (line: number, what: string) => wrong.add(`${line}: ${what}: ${lines[line - 1].trim().slice(0, 60)}`);
  let open = 0;
  for (const [what, token, context] of postprocess(parse({ extensions: [gfm()] }).document().write(preprocess()(page, undefined, true)))) {
    if (token.type === 'strong') {
      if (what === 'enter' && open++ > 0) say(token.start.line, 'bold inside bold');
      if (what === 'exit') open--;
    }
    if (what === 'enter' && token.type === 'data' && context.sliceSerialize(token).includes('**')) say(token.start.line, 'stars that show');
  }
  return [...wrong];
};
const pagesIn = (folder: string) => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => /\.mdx?$/.test(name)).map((name) => `${folder}/${name}`).sort();

describe('Bold text', () => {
  it('shows as bold on every page of the website, where the author meant it', () => {
    const pages = [...pagesIn('src/docs'), ...pagesIn('apps/site/content'), 'README.md', 'CHANGELOG.md'];
    expect(pages.length).toBeGreaterThan(170);
    expect(pages.flatMap((page) => wrongBold(readFileSync(page, 'utf8')).map((what) => `${page}:${what}`))).toEqual([]);
  });

  it.each([
    ['点 **“过账”**。', []],
    ['**没有出现登录页？** 请联系管理员。', []],
    ['`**`', []],
    ['第一行\n**仓库：**每个仓库有多少。', ['2: stars that show: **仓库：**每个仓库有多少。']],
    ['提示**… 不是**，见下。', ['1: stars that show: 提示**… 不是**，见下。']],
    ['**已经收回来了？**数量照样可以录入。请清空**件数**再过账。', ['1: bold inside bold: **已经收回来了？**数量照样可以录入。请清空**件数**再过账。']],
  ])('%s', (text, wrong) => expect(wrongBold(text)).toEqual(wrong));
});
