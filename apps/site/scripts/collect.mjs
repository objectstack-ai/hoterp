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

rmSync(out, { recursive: true, force: true });
rmSync(join(site, 'public/images'), { recursive: true, force: true });
cpSync(join(repo, 'docs/images'), join(site, 'public/images'), { recursive: true });

// ── The manual ──────────────────────────────────────────────────────────────
// erp_stock_master_data.md → chapter "stock", page "master-data"
const pageOf = (file) => {
  const [, chapter, page] = /^erp_([a-z0-9]+)_([a-z0-9_]+)\.md$/.exec(file) ?? fail(`src/docs/${file}: expected a name like erp_stock_counting.md`);
  return { chapter, page: page.replaceAll('_', '-') };
};

/** Links as they work in the repository or in the app → links as they work on the site. */
const relink = (text, from) =>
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
    return `[${label}](/docs/${chapter}/${page}${hash})`;
  });

// A page in another language stands beside the English one, as erp_basics_lists.zh-Hans.md. Only the app shows it so far.
const chapters = new Map();
for (const file of readdirSync(join(repo, 'src/docs')).filter((f) => /^[^.]+\.md$/.test(f))) {
  const { chapter, page } = pageOf(file);
  const text = read(`src/docs/${file}`);
  const [, head, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text) ?? fail(`src/docs/${file} has no front matter`);
  const order = Number(/^order: (\d+)$/m.exec(head)?.[1] ?? fail(`src/docs/${file} has no order`));
  chapters.set(chapter, [...(chapters.get(chapter) ?? []), { page, order }]);
  // The site prints the title from the front matter.
  write(`docs/(manual)/${chapter}/${page}.md`, `---\n${head}\n---\n${relink(body, `src/docs/${file}`).replace(/^\s*# .+\n/, '')}`);
}
// The chapters have the names and the order they have in the app.
const book = read('src/books/user-manual.book.ts');
const groups = [...book.matchAll(/\{ key: '\w+', label: '([^']+)', order: (\d+), include: 'erp_(\w+)_\*' \}/g)]
  .map(([, title, order, chapter]) => ({ title, order: Number(order), chapter }))
  .sort((a, b) => a.order - b.order);
for (const { chapter } of groups) if (!chapters.has(chapter)) fail(`src/books/user-manual.book.ts: no page is named erp_${chapter}_*`);
for (const [chapter, pages] of chapters) {
  const { title } = groups.find((group) => group.chapter === chapter) ?? fail(`src/books/user-manual.book.ts has no group for erp_${chapter}_*`);
  pages.sort((a, b) => a.order - b.order || a.page.localeCompare(b.page));
  write(`docs/(manual)/${chapter}/meta.json`, JSON.stringify({ title, pages: pages.map((p) => p.page) }));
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
  write(`docs/(${area})/${name}.md`, `---\ntitle: ${title}\ndescription: ${description}\n---\n\n${body.trim()}\n`);

// ── Before the first release ────────────────────────────────────────────────
// The README says at its top that there is no release yet. While it does, the site says the same words.
const notice = readme.split('\n## ')[0].split('\n').filter((line) => line.startsWith('> ')).map((line) => line.slice(2)).join(' ');
const roadmap = read('docs/ROADMAP.md');
if (Boolean(notice) !== roadmap.includes('No version is released yet'))
  fail('README.md (the quotation at its top) and docs/ROADMAP.md ("Where it stands") disagree about whether a version is released');
const quoted = notice && `> ${notice}\n\n`;

page('start', 'try', 'Try the Demo Company', 'Start HotERP on your own computer, with a furniture maker’s stock in it.', section('Try it'));
page('run', 'install', 'Install', 'Run HotERP for your company with Docker and PostgreSQL.', quoted + section('Install it for your company'));
if (/<(p|img)[ >]/.test(pictures(section('What works today')))) fail('README.md, "What works today": HTML that the site would leave out');
page('start', 'what', 'What HotERP Does', 'What it does today, why you can trust its numbers, and what comes next.',
  quoted + pictures(section('What works today')) + '\n\n## Numbers You Can Trust\n' + section('Numbers you can trust') + '\n\n## What Comes Next\n' + section('What comes next'));
page('make', 'change', 'Change HotERP', 'Where the definitions of HotERP are, and how to check a change.', section('Change it'));

// ── Pages of the site itself ────────────────────────────────────────────────
write('docs/(start)/index.md', readFileSync(join(site, 'content/index.md'), 'utf8').replace(/^(---\n[\s\S]*?\n---\n\n)/, (head) => head + quoted));
const menu = (folder, names) => {
  cpSync(join(site, 'content', folder), join(out, `docs/(${folder})`, folder), { recursive: true });
  for (const file of readdirSync(join(site, 'content', folder))) {
    if (!names.includes(file.replace(/\.md$/, ''))) fail(`content/${folder}/${file} is not in the menu`);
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
const templates = [...read('src/docs/erp_stock_import.md').matchAll(/^## (.+)$|^```csv\n([\s\S]*?)^```$/gm)].reduce(
  (all, [, heading, csv]) => (heading ? { ...all, heading } : { ...all, files: [...all.files, { heading: all.heading, csv }] }),
  { files: [] },
).files;
if (templates.length < 7) fail(`src/docs/erp_stock_import.md: ${templates.length} templates found, at least 7 expected`);
for (const { heading, csv } of templates) writeFileSync(join(site, `public/templates/${slug(heading)}.csv`), `\ufeff${csv.replaceAll('\n', '\r\n')}`);
write(
  'docs/(start)/templates.md',
  readFileSync(join(site, 'content/templates.md'), 'utf8').replace(
    '<!-- templates -->',
    ['| Download | How to fill it in |', '|---|---|', ...templates.map(({ heading }) => `| [${slug(heading)}.csv](https://hoterp.ai/templates/${slug(heading)}.csv) | [${heading}](/docs/stock/import#${slug(heading)}) |`)].join('\n'),
  ),
);
// The areas of the documentation. Each is a tab, and the menu at the left shows the pages of one area only. The name in brackets is not in the address.
const areas = {
  start: ['Start', 'What it does, and the demo company', ['index', 'what', 'try', 'templates']],
  manual: ['User Manual', 'For everyone who works in HotERP', groups.map((group) => group.chapter)],
  run: ['Install and Run', 'For the administrator of the server', ['install', ...run]],
  make: ['Make It Yours', 'Fields of your own, the API, the source', [...make, 'change']],
};
for (const [area, [title, description, pages]] of Object.entries(areas)) {
  const lost = readdirSync(join(out, `docs/(${area})`)).filter((name) => !pages.some((path) => path.split('/')[0] === name.replace(/\.md$/, '')));
  if (lost.length > 0) fail(`docs/(${area}): ${lost.join(', ')} is not in the menu`);
  write(`docs/(${area})/meta.json`, JSON.stringify({ title, description, root: true, pages }));
}
write('docs/meta.json', JSON.stringify({ pages: Object.keys(areas).map((area) => `(${area})`) }));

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
write('home.json', JSON.stringify({ notice: notice.replaceAll('**', ''), stages }, null, 2));

console.log(`collect: ${[...chapters.values()].flat().length} pages of the manual, ${stages.length} stages`);
