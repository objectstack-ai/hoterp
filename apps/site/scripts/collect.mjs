// Collects what the site shows from the files that own it, so that nothing is written twice:
//
//   src/docs/*.md     the manual inside the app   → /docs/stock/…, a chapter for each prefix (erp_stock_*, erp_trade_*)
//                     the templates to import     → /templates/*.csv, /docs/templates
//   README.md         trying, installing          → /docs/try, /docs/install, /docs/change, /docs/what
//                     and "no release yet"        → the home page, /docs, /docs/install
//   docs/ROADMAP.md   the stages and their state  → the home page
//   docs/images/      the screenshots             → /images
//   src/books/        the names and the order of the chapters
//   content/          the pages only the site has; content/run/ is for whoever runs the server, content/make/ for whoever changes HotERP
//
// The same pages in Simplified Chinese → /zh-Hans/docs/…, from <page>.zh-Hans.md beside the English one. A page that has none is shown there in English,
// and says so.
//
// It stops with a message when a file no longer has the shape it reads. A page that is quietly missing would be worse.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(site, '../..');
const out = join(site, '.collected');
const github = 'https://github.com/objectstack-ai/hoterp/blob/main/';

const read = (path) => readFileSync(join(repo, path), 'utf8');
const fail = (message) => {
  console.error(`collect: ${message}`);
  process.exit(1);
};
const write = (path, text) => {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), text);
};
const front = (text, from) => /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text) ?? fail(`${from} has no front matter`);

// ── Two languages ───────────────────────────────────────────────────────────
// Every page is there in both, so that a reader stays in their language and the switch between them always leads somewhere.
/** The path of a page → its English text, and its Chinese one if there is one. The Chinese tree is written at the end, when all pages are known. */
const written = new Map();
const publish = (path, english, chinese) => {
  write(`docs/${path}`, english);
  written.set(path, { english, chinese });
};
const addressOf = (path) => `/docs/${path.replace(/\([^)]+\)\//, '').replace(/\.md$/, '')}`.replace(/\/index$/, '');

rmSync(out, { recursive: true, force: true });
rmSync(join(site, 'public/images'), { recursive: true, force: true });
cpSync(join(repo, 'docs/images'), join(site, 'public/images'), { recursive: true });

// ── The manual ──────────────────────────────────────────────────────────────
// erp_setup_master_data.md → chapter "setup", page "master-data"
const pageOf = (file) => {
  const [, chapter, page] = /^erp_([a-z0-9]+)_([a-z0-9_]+)\.md$/.exec(file) ?? fail(`src/docs/${file}: expected a name like erp_stock_counting.md`);
  return { chapter, page: page.replaceAll('_', '-') };
};

/** Links as they work in the repository or in the app → links as they work on the site. */
const relink = (text, from, docs = '/docs') =>
  text.replace(/(?<!!)\[([^\]]+)\]\(([^)\s]+)(?: "[^"]*")?\)/g, (whole, label, href) => {
    if (/^(https?:|mailto:|#)/.test(href)) return whole;
    // A screen of the running app. The site cannot open it.
    if (href.startsWith('/_console/')) return label;
    const [path, anchor] = href.split('#');
    const hash = anchor ? `#${anchor}` : '';
    const file = new URL(path, `file:///${from}`).pathname.slice(1);
    if (!existsSync(join(repo, file))) fail(`${from}: ${href} leads nowhere`);
    if (!file.startsWith('src/docs/')) return `[${label}](${github}${file}${hash})`;
    const { chapter, page } = pageOf(file.slice('src/docs/'.length));
    return `[${label}](${docs}/${chapter}/${page}${hash})`;
  });

// The Chinese page stands beside the English one, as erp_basics_lists.zh-Hans.md. The app shows it as well.
const chapters = new Map();
for (const file of readdirSync(join(repo, 'src/docs')).filter((f) => /^[^.]+\.md$/.test(f))) {
  const { chapter, page } = pageOf(file);
  // The site prints the title from the front matter.
  const manual = (path, docs) => {
    const [, head, body] = front(read(path), path);
    return { head, text: `---\n${head}\n---\n${relink(body, path, docs).replace(/^\s*# .+\n/, '')}` };
  };
  const { head, text } = manual(`src/docs/${file}`);
  const order = Number(/^order: (\d+)$/m.exec(head)?.[1] ?? fail(`src/docs/${file} has no order`));
  chapters.set(chapter, [...(chapters.get(chapter) ?? []), { page, order }]);
  const beside = `src/docs/${file.replace(/\.md$/, '.zh-Hans.md')}`;
  publish(`(manual)/${chapter}/${page}.md`, text, existsSync(join(repo, beside)) ? manual(beside, '/zh-Hans/docs').text : undefined);
}
const meta = (path, english, chinese = {}) => {
  write(`docs/${path}/meta.json`, JSON.stringify(english));
  write(`zh/${path}/meta.json`, JSON.stringify({ ...english, ...chinese }));
};
// The chapters have the names and the order they have in the app.
const book = read('src/books/user-manual.book.ts');
const groups = [...book.matchAll(/\{ key: '\w+', label: '([^']+)', order: (\d+), include: 'erp_(\w+)_\*' \}/g)]
  .map(([, title, order, chapter]) => ({ title, order: Number(order), chapter }))
  .sort((a, b) => a.order - b.order);
for (const { chapter } of groups) if (!chapters.has(chapter)) fail(`src/books/user-manual.book.ts: no page is named erp_${chapter}_*`);
// Their Chinese names are those of the app.
const chineseGroups = /erp_user_manual: \{[\s\S]*?groups: \{(.*)\}/.exec(read('src/translations/zh-Hans.translation.ts'))?.[1] ?? fail('src/translations/zh-Hans.translation.ts names no chapters of the manual');
for (const [chapter, pages] of chapters) {
  const { title } = groups.find((group) => group.chapter === chapter) ?? fail(`src/books/user-manual.book.ts has no group for erp_${chapter}_*`);
  pages.sort((a, b) => a.order - b.order || a.page.localeCompare(b.page));
  const chinese = new RegExp(`\\b${chapter}: \\{ label: '([^']+)'`).exec(chineseGroups)?.[1] ?? fail(`src/translations/zh-Hans.translation.ts has no name for the chapter ${chapter}`);
  meta(`(manual)/${chapter}`, { title, pages: pages.map((p) => p.page) }, { title: chinese });
}

// ── Sections of the README ──────────────────────────────────────────────────
const readme = read('README.md');
const section = (heading) => {
  const start = readme.indexOf(`\n## ${heading}\n`);
  if (start < 0) fail(`README.md has no section "${heading}"`);
  const lines = readme.slice(start + heading.length + 5).split('\n');
  // A line that starts with ## inside a code block is a comment of the shell, not the next section.
  let code = false;
  const end = lines.findIndex((line) => {
    if (line.startsWith('```')) code = !code;
    return !code && line.startsWith('## ');
  });
  return relink(lines.slice(0, end < 0 ? undefined : end).join('\n'), 'README.md');
};
// The README stands beside docs/images, the site serves them from /images. HTML would leave its pictures out here, so it goes, with the line that leads to it.
const pictures = (text) => text.replace(/^[^\n]+:\n\n<p[ >][\s\S]*?<\/p>\n/gm, '').replaceAll('docs/images/', '/images/');
const page = (area, name, title, description, body) =>
  pair(`(${area})/${name}.md`, `---\ntitle: ${title}\ndescription: ${description}\n---\n\n${body.trim()}\n`, `content/readme/${name}.zh-Hans.md`, body.startsWith('> '));

// ── Before the first release ────────────────────────────────────────────────
// The README says at its top that HotERP is a preview version, until its final acceptance. While it does, the site says the same words, and a banner on every page.
// While no version is released, both the quotation and the roadmap say that too.
const notice = readme.split('\n## ')[0].split('\n').filter((line) => line.startsWith('> ')).map((line) => line.slice(2)).join(' ');
const roadmap = read('docs/ROADMAP.md');
if (/no version is released yet/i.test(notice) !== roadmap.includes('No version is released yet'))
  fail('README.md (the quotation at its top) and docs/ROADMAP.md ("Where it stands") disagree about whether a version is released');
const quoted = notice && `> ${notice}\n\n`;
// The Chinese pages take it from the Chinese home page, which stops the build when the English has changed.
const plain = notice.replaceAll('**', '');
const chineseNotice = readFileSync(join(site, 'lib/home/zh.tsx'), 'utf8').split(`${JSON.stringify(plain)}:`)[1]?.match(/^\s*'([^']+)'/)?.[1];
if (notice && !chineseNotice)
  fail(`apps/site/lib/home/zh.tsx, COLLECTED, has no words for the quotation at the top of README.md. Its key stands in double quotes:\n${plain}`);
const warn = (text, words) => (words ? text.replace(/^---\n[\s\S]*?\n---\n\n/, (head) => `${head}> ${words}\n\n`) : text);
/** The Chinese pages that belong to a page of the site, whether they are there or not. */
const besides = new Set();
/** A page of the site beside its Chinese one, if there is one. */
const pair = (path, english, beside, noticed = false) => {
  besides.add(beside);
  const chinese = existsSync(join(site, beside)) ? readFileSync(join(site, beside), 'utf8') : undefined;
  publish(path, english, chinese && warn(chinese, noticed && chineseNotice));
};

// ⚠️ The sections named here stand in scripts/check-chinese-pages.sh too, which asks for the Chinese of a changed one.
page('start', 'try', 'Try the Demo Company', 'Start HotERP on your own computer, with a furniture maker’s stock in it.', section('Try it'));
page('run', 'install', 'Install', 'The preview version is not installed with Docker. This is how a later version will be.', quoted + section('Install it for your company'));
if (/<(p|img)[ >]/.test(pictures(section('What works today')))) fail('README.md, "What works today": HTML that the site would leave out');
page('start', 'what', 'What HotERP Does', 'What it does today, why you can trust its numbers, and what comes next.',
  quoted + pictures(section('What works today')) + '\n\n## Numbers You Can Trust\n' + section('Numbers you can trust') + '\n\n## What Comes Next\n' + section('What comes next'));
page('make', 'change', 'Change HotERP', 'Where the definitions of HotERP are, and how to check a change.', section('Change it'));

// ── Pages of the site itself ────────────────────────────────────────────────
pair('(start)/index.md', warn(readFileSync(join(site, 'content/index.md'), 'utf8'), notice), 'content/index.zh-Hans.md', true);
const menu = (folder, names) => {
  for (const file of readdirSync(join(site, 'content', folder)).filter((name) => !name.endsWith('.zh-Hans.md'))) {
    if (!names.includes(file.replace(/\.md$/, ''))) fail(`content/${folder}/${file} is not in the menu`);
    pair(`(${folder})/${folder}/${file}`, readFileSync(join(site, 'content', folder, file), 'utf8'), `content/${folder}/${file.replace(/\.md$/, '.zh-Hans.md')}`);
  }
  return names.map((name) => `${folder}/${name}`);
};
const run = menu('run', ['people', 'address', 'mail', 'backup', 'update', 'trouble']);
const make = menu('make', ['first-change', 'api']);

// ── The import templates ────────────────────────────────────────────────────
// Each heading of the manual page that has a template becomes a file. Excel reads UTF-8 only with the mark at the start.
rmSync(join(site, 'public/templates'), { recursive: true, force: true });
mkdirSync(join(site, 'public/templates'), { recursive: true });
const slug = (heading) => heading.toLowerCase().replaceAll(' ', '-');
const templatesOf = (file) =>
  [...read(file).matchAll(/^## (.+)$|^```csv\n([\s\S]*?)^```$/gm)].reduce(
    (all, [, heading, csv]) => (heading ? { ...all, heading } : { ...all, files: [...all.files, { heading: all.heading, csv }] }),
    { files: [] },
  ).files;
const templates = templatesOf('src/docs/erp_setup_import.md');
const chineseTemplates = templatesOf('src/docs/erp_setup_import.zh-Hans.md');
if (templates.length !== chineseTemplates.length || templates.some(({ csv }, i) => csv !== chineseTemplates[i].csv))
  fail('src/docs/erp_setup_import.zh-Hans.md: its templates are not those of the English page');
if (templates.length < 7) fail(`src/docs/erp_setup_import.md: ${templates.length} templates found, at least 7 expected`);
for (const { heading, csv } of templates) writeFileSync(join(site, `public/templates/${slug(heading)}.csv`), `\ufeff${csv.replaceAll('\n', '\r\n')}`);
const downloads = (file, header, how) =>
  readFileSync(join(site, file), 'utf8').replace(
    '<!-- templates -->',
    [header, '|---|---|', ...templates.map(({ heading }, i) => `| [${slug(heading)}.csv](https://hoterp.ai/templates/${slug(heading)}.csv) | ${how(heading, chineseTemplates[i].heading)} |`)].join('\n'),
  );
publish(
  '(start)/templates.md',
  downloads('content/templates.md', '| Download | How to fill it in |', (heading) => `[${heading}](/docs/setup/import#${slug(heading)})`),
  downloads('content/templates.zh-Hans.md', '| 下载 | 怎样填写 |', (_, heading) => `[${heading}](/zh-Hans/docs/setup/import#${slug(heading)})`),
);
// The areas of the documentation. Each is a tab, and the menu at the left shows the pages of one area only. The name in brackets is not in the address.
const areas = {
  start: [['Start', 'What it does, and the demo company'], ['入门', '它能做什么，以及演示公司'], ['index', 'what', 'try', 'templates']],
  manual: [['User Manual', 'For everyone who works in HotERP'], ['用户手册', '给每一位使用 HotERP 的人'], groups.map((group) => group.chapter)],
  run: [['Install and Run', 'For the administrator of the server'], ['安装和运行', '给管理服务器的人'], ['install', ...run]],
  make: [['Make It Yours', 'Fields of your own, the API, the source'], ['二次开发', '自己的字段、API 和源代码'], [...make, 'change']],
};
for (const [area, [[title, description], [chineseTitle, chineseDescription], pages]] of Object.entries(areas)) {
  const lost = readdirSync(join(out, `docs/(${area})`)).filter((name) => !pages.some((path) => path.split('/')[0] === name.replace(/\.md$/, '')));
  if (lost.length > 0) fail(`docs/(${area}): ${lost.join(', ')} is not in the menu`);
  meta(`(${area})`, { title, description, root: true, pages }, { title: chineseTitle, description: chineseDescription });
}
meta('.', { title: 'Docs', pages: Object.keys(areas).map((area) => `(${area})`) }, { title: '文档' });

// ── Chinese pages without an English one ────────────────────────────────────
for (const file of readdirSync(join(repo, 'src/docs')).filter((name) => name.endsWith('.zh-Hans.md')))
  if (!existsSync(join(repo, 'src/docs', file.replace('.zh-Hans.md', '.md')))) fail(`src/docs/${file} has no English page beside it`);
for (const file of readdirSync(join(site, 'content'), { recursive: true }).filter((name) => name.endsWith('.zh-Hans.md')))
  if (!besides.has(`content/${file}`) && !existsSync(join(site, 'content', file.replace('.zh-Hans.md', '.md')))) fail(`content/${file} has no English page`);

// ── The Chinese tree ────────────────────────────────────────────────────────
const inChinese = new Set([...written].filter(([, { chinese }]) => chinese).map(([path]) => addressOf(path)));
// A heading of an English page is not in its Chinese one, so a link from an English text leads to the top of the page.
const stay = (text) =>
  text.replace(/\]\(\/docs(\/[^)#\s]*)?(#[^)\s]*)?\)/g, (whole, path = '', hash = '') => `](/zh-Hans/docs${path}${inChinese.has(`/docs${path}`) ? '' : hash})`);
for (const [path, { english, chinese }] of written) {
  const [, head, body] = front(chinese ?? stay(english), path);
  write(`zh/${path}`, chinese ? chinese.replace(/\]\(https:\/\/hoterp\.ai\/(zh-Hans\/)?docs\//g, '](/zh-Hans/docs/') : `---\n${head}\n---\n\n${body.trimStart()}`);
}
write('chinese.json', JSON.stringify([...inChinese]));

// ── The roadmap ─────────────────────────────────────────────────────────────
const rows = (heading, columns) => {
  const text = roadmap.split(`\n## ${heading}\n`)[1]?.split('\n## ')[0] ?? fail(`docs/ROADMAP.md has no section "${heading}"`);
  const [header, , ...body] = text.split('\n').filter((line) => line.startsWith('|')).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  if (columns.some((name, i) => header?.[i] !== name)) fail(`docs/ROADMAP.md, "${heading}": expected a table with the columns ${columns.join(', ')}`);
  return new Map(body.map((cells) => [cells[0], cells]));
};
const content = rows('Stages', ['Stage', 'Content']);
const state = rows('Where it stands', ['Stage', 'In short']);
const stages = [...content.values()]
  .filter(([stage]) => !stage.startsWith('0 '))
  .map(([stage, what]) => ({
    name: stage.replace(/^\d+ /, ''),
    what,
    state: state.get(stage)?.[1] ?? fail(`docs/ROADMAP.md says nothing about "${stage}" under "Where it stands"`),
  }));
write('home.json', JSON.stringify({ notice: plain, stages }, null, 2));

console.log(`collect: ${[...chapters.values()].flat().length} pages of the manual, ${inChinese.size} of ${written.size} pages in Chinese, ${stages.length} stages`);
