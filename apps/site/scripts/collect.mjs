// Collects what the site shows from the files that own it, so that nothing is written twice:
//
//   node scripts/collect.mjs          the documentation of the released version, as its tag has it, with the corrections of corrections.json
//   node scripts/collect.mjs --next   the documentation as it stands in this working tree
//
// The home page, the state of the stages and the release notes are those of this working tree either way.
//
//   src/docs/*.md     the manual inside the app   → /docs/stock/…, a chapter for each prefix (erp_stock_*, erp_trade_*)
//                     the templates to import     → /templates/*.csv, /docs/templates
//   content/readme/   trying, installing          → /docs/try, /docs/install, /docs/change, /docs/what
//   README.md         that it is in preview       → the home page, /docs, /docs/install, /docs/what
//   CHANGELOG.md      what each version brings    → /docs/release-notes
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
import { documented, sectionOf } from './released.mjs';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(site, '../..');
const out = join(site, '.collected');
const fail = (message) => {
  console.error(`collect: ${message}`);
  process.exit(1);
};
const { version, tag, released, from: shown } = documented(repo, {
  next: process.argv.includes('--next'),
  corrections: JSON.parse(readFileSync(join(site, 'corrections.json'), 'utf8')),
  fail,
});
const github = 'https://github.com/objectstack-ai/hoterp/';
const blob = `${github}blob/${released ? tag : 'main'}/`;

/** A file of the version that the documentation describes. */
const read = (path) => readFileSync(join(shown, path), 'utf8');
/** A file of this working tree. */
const readNow = (path) => readFileSync(join(repo, path), 'utf8');
const texts = join(shown, 'apps/site/content');
const write = (path, text) => {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), text);
};
const front = (text, from) => /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text) ?? fail(`${from} has no front matter`);

// ── Two languages ───────────────────────────────────────────────────────────
// Every page is there in both, so that a reader stays in their language and the switch between them always leads somewhere.
/** The path of a page → its English text, and its Chinese one if there is one. The Chinese tree is written at the end, when all pages are known. */
const written = new Map();
/** Files on GitHub are those of the version described. The changelog has a page of its own here, and the newest roadmap is the one to read. */
const pinned = (text, docs) =>
  text
    ?.replaceAll(`](${github}blob/main/CHANGELOG.md)`, `](${docs}/release-notes)`)
    .replace(/(\]\(\/zh-Hans\/docs\/release-notes\)里?)（英文）/g, '$1')
    .replace(/(https:\/\/github\.com\/objectstack-ai\/hoterp\/(?:blob|tree)\/)main\/(?!docs\/ROADMAP\.md)/g, (whole, start) => (released ? `${start}${tag}/` : whole));
const publish = (path, inEnglish, inChinese) => {
  const english = pinned(inEnglish, '/docs');
  const chinese = pinned(inChinese, '/zh-Hans/docs');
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
    if (!existsSync(join(shown, file))) fail(`${from}: ${href} leads nowhere`);
    if (!file.startsWith('src/docs/')) return `[${label}](${github}blob/main/${file}${hash})`;
    const { chapter, page } = pageOf(file.slice('src/docs/'.length));
    return `[${label}](${docs}/${chapter}/${page}${hash})`;
  });

// The Chinese page stands beside the English one, as erp_basics_lists.zh-Hans.md. The app shows it as well.
const chapters = new Map();
for (const file of readdirSync(join(shown, 'src/docs')).filter((f) => /^[^.]+\.md$/.test(f))) {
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
  publish(`(manual)/${chapter}/${page}.md`, text, existsSync(join(shown, beside)) ? manual(beside, '/zh-Hans/docs').text : undefined);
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

// ── Trying, installing, changing ──────────────────────────────────────────────────
const readme = read('README.md');
const section = (heading) => {
  const { start, end } = sectionOf(readme, heading) ?? fail(`README.md has no section "${heading}"`);
  return relink(readme.slice(start, end), 'README.md');
};
// The README stands beside docs/images, the site serves them from /images. HTML would leave its pictures out here, so it goes, with the line that leads to it.
const pictures = (text) => text.replace(/^[^\n]+:\n\n<p[ >][\s\S]*?<\/p>\n/gm, '').replaceAll('docs/images/', '/images/');
/** A page of content/readme. 0.4.0 has its English text as sections of the README: `old` reads them there. */
const page = (area, name, title, description, noticed, old) => {
  const own = join(texts, `readme/${name}.md`);
  const english = existsSync(own) ? readFileSync(own, 'utf8') : `---\ntitle: ${title}\ndescription: ${description}\n---\n\n${old().trim()}\n`;
  pair(`(${area})/${name}.md`, noticed ? warn(english, notice) : english, `readme/${name}.zh-Hans.md`, noticed);
};

// ── Before the first release ────────────────────────────────────────────────
// The README says at its top that HotERP is a preview version, until its final acceptance. While it does, the site says the same words, and *Preview* stands beside the logo on every page with the logo.
// While no version is released, both the quotation and the roadmap say that too.
const notice = readNow('README.md').split('\n## ')[0].split('\n').filter((line) => line.startsWith('> ')).map((line) => line.slice(2)).join(' ');
const roadmap = readNow('docs/ROADMAP.md');
if (/no version is released yet/i.test(notice) !== roadmap.includes('No version is released yet'))
  fail('README.md (the quotation at its top) and docs/ROADMAP.md ("Where it stands") disagree about whether a version is released');
// The Chinese pages take it from the Chinese home page, which stops the build when the English has changed.
const plain = notice.replaceAll('**', '');
const chineseNotice = readFileSync(join(site, 'lib/home/zh.tsx'), 'utf8').split(`${JSON.stringify(plain)}:`)[1]?.match(/^\s*'([^']+)'/)?.[1];
if (notice && !chineseNotice)
  fail(`apps/site/lib/home/zh.tsx, COLLECTED, has no words for the quotation at the top of README.md. Its key stands in double quotes:\n${plain}`);
const warn = (text, words) => (words ? text.replace(/^---\n[\s\S]*?\n---\n\n/, (head) => `${head}> ${words}\n\n`) : text);
/** Who tries HotERP gets the version that the page describes. The README has the command without a version, for whoever looks at the repository. */
const tagged = (text, path) => {
  if (!released || !/(^|\/)try\./.test(path)) return text;
  const clone = `git clone ${github.slice(0, -1)}.git\n`;
  if (!text.includes(clone)) fail(`${path} no longer has the line "${clone.trim()}"`);
  return text.replace(clone, clone.replace('clone ', `clone --branch ${tag} `));
};
/** The Chinese pages that belong to a page of the site, whether they are there or not. */
const besides = new Set();
/** A page of the site beside its Chinese one, if there is one. */
const pair = (path, english, beside, noticed = false) => {
  besides.add(beside);
  const chinese = existsSync(join(texts, beside)) ? readFileSync(join(texts, beside), 'utf8') : undefined;
  publish(path, tagged(english, path), chinese && tagged(warn(chinese, noticed && chineseNotice), beside));
};

page('start', 'try', 'Try the Demo Company', 'Start HotERP on your own computer, with a furniture maker’s stock in it.', false, () => section('Try it'));
page('run', 'install', 'Install', 'On your own server, with your own PostgreSQL, started together with the server.', true, () => section('Install it for your company'));
page('start', 'what', 'What HotERP Does', 'What it does today, why you can trust its numbers, and what comes next.', true, () =>
  pictures(section('What works today')) + '\n\n## Numbers You Can Trust\n' + section('Numbers you can trust') + '\n\n## What Comes Next\n' + section('What comes next'));
page('make', 'change', 'Change HotERP', 'Where the definitions of HotERP are, and how to check a change.', false, () => section('Change it'));

// ── Pages of the site itself ────────────────────────────────────────────────
pair('(start)/index.md', warn(readFileSync(join(texts, 'index.md'), 'utf8'), notice), 'index.zh-Hans.md', true);
const menu = (folder, names) => {
  for (const file of readdirSync(join(texts, folder)).filter((name) => !name.endsWith('.zh-Hans.md'))) {
    if (!names.includes(file.replace(/\.md$/, ''))) fail(`content/${folder}/${file} is not in the menu`);
    pair(`(${folder})/${folder}/${file}`, readFileSync(join(texts, folder, file), 'utf8'), `${folder}/${file.replace(/\.md$/, '.zh-Hans.md')}`);
  }
  // A page that is new here is not in the released version yet.
  return names.filter((name) => existsSync(join(texts, folder, `${name}.md`))).map((name) => `${folder}/${name}`);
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
  readFileSync(join(texts, file), 'utf8').replace(
    '<!-- templates -->',
    [header, '|---|---|', ...templates.map(({ heading }, i) => `| [${slug(heading)}.csv](https://hoterp.ai/templates/${slug(heading)}.csv) | ${how(heading, chineseTemplates[i].heading)} |`)].join('\n'),
  );
publish(
  '(start)/templates.md',
  downloads('templates.md', '| Download | How to fill it in |', (heading) => `[${heading}](/docs/setup/import#${slug(heading)})`),
  downloads('templates.zh-Hans.md', '| 下载 | 怎样填写 |', (_, heading) => `[${heading}](/zh-Hans/docs/setup/import#${slug(heading)})`),
);
// ── The release notes ───────────────────────────────────────────────────────
// Every version up to the released one. A mistake in them is corrected in this working tree, so they are read from here.
const notes = (file, docs) => {
  const text = readNow(file);
  const versions = [...text.matchAll(/^## (\d\S*)$/gm)];
  const first = versions.find(([, number]) => number === version) ?? fail(`${file} has no section "## ${version}"`);
  // Links start at the root of the repository, in the Chinese as in the English.
  return { numbers: versions.map(([, number]) => number).join(', '), text: relink(text.slice(first.index), 'CHANGELOG.md', docs) };
};
const englishNotes = notes('CHANGELOG.md', '/docs');
besides.add('release-notes.zh-Hans.md');
const chineseNotes = notes('apps/site/content/release-notes.zh-Hans.md', '/zh-Hans/docs');
if (englishNotes.numbers !== chineseNotes.numbers) fail(`CHANGELOG.md has the versions ${englishNotes.numbers}, and apps/site/content/release-notes.zh-Hans.md ${chineseNotes.numbers}`);
publish(
  '(start)/release-notes.md',
  `---\ntitle: Release Notes\ndescription: What each version of HotERP brings, and what it asks of whoever runs the server. Read it before every update.\n---\n\n${englishNotes.text}`,
  `---\ntitle: 版本说明\ndescription: HotERP 每个版本带来什么，需要管理服务器的人做什么。每次更新之前请先阅读。\n---\n\n${chineseNotes.text}`,
);

// The areas of the documentation. Each is a tab, and the menu at the left shows the pages of one area only. The name in brackets is not in the address.
const areas = {
  start: [['Start', 'What it does, and the demo company'], ['入门', '它能做什么，以及演示公司'], ['index', 'what', 'try', 'templates', 'release-notes']],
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
for (const file of readdirSync(join(shown, 'src/docs')).filter((name) => name.endsWith('.zh-Hans.md')))
  if (!existsSync(join(shown, 'src/docs', file.replace('.zh-Hans.md', '.md')))) fail(`src/docs/${file} has no English page beside it`);
for (const file of readdirSync(texts, { recursive: true }).filter((name) => name.endsWith('.zh-Hans.md')))
  if (!besides.has(file) && !existsSync(join(texts, file.replace('.zh-Hans.md', '.md')))) fail(`content/${file} has no English page`);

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
write('version.json', JSON.stringify({ version, released }));
write('home.json', JSON.stringify({ notice: plain, stages }, null, 2));

console.log(`collect: the documentation of ${released ? tag : 'this working tree'}: ${[...chapters.values()].flat().length} pages of the manual, ${inChinese.size} of ${written.size} pages in Chinese, ${stages.length} stages`);
