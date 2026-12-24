// Collects what the site shows from the files that own it, so that nothing is written twice:
//
//   src/docs/*.md     the manual inside the app   → /docs/stock/…, a chapter for each prefix (erp_stock_*, erp_trade_*)
//   README.md         trying, installing, agents  → /docs/try, /docs/install, /docs/agents, /docs/change
//   docs/ROADMAP.md   the stages and their state  → the home page
//   docs/images/      the screenshots             → /images
//   content/          the pages only the site has
//
// It stops with a message when a file no longer has the shape it reads. A page that is quietly missing would be worse.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
  text.replace(/(?<!!)\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label, href) => {
    if (/^(https?:|mailto:|#)/.test(href)) return whole;
    // A screen of the running app. The site cannot open it.
    if (href.startsWith('/_console/')) return label;
    const [path, anchor] = href.split('#');
    const hash = anchor ? `#${anchor}` : '';
    const file = new URL(path, `file:///${from}`).pathname.slice(1);
    if (!file.startsWith('src/docs/')) return `[${label}](${github}${file}${hash})`;
    const { chapter, page } = pageOf(file.slice('src/docs/'.length));
    return `[${label}](/docs/${chapter}/${page}${hash})`;
  });

const chapters = new Map();
for (const file of readdirSync(join(repo, 'src/docs')).filter((f) => /^[^.]+\.md$/.test(f))) {
  const { chapter, page } = pageOf(file);
  const text = read(`src/docs/${file}`);
  const [, head, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text) ?? fail(`src/docs/${file} has no front matter`);
  const order = Number(/^order: (\d+)$/m.exec(head)?.[1] ?? fail(`src/docs/${file} has no order`));
  chapters.set(chapter, [...(chapters.get(chapter) ?? []), { page, order }]);
  // The site prints the title from the front matter.
  write(`docs/${chapter}/${page}.md`, `---\n${head}\n---\n${relink(body, `src/docs/${file}`).replace(/^\s*# .+\n/, '')}`);
}
for (const [chapter, pages] of chapters) {
  pages.sort((a, b) => a.order - b.order || a.page.localeCompare(b.page));
  const title = chapter[0].toUpperCase() + chapter.slice(1);
  write(`docs/${chapter}/meta.json`, JSON.stringify({ title, defaultOpen: true, pages: pages.map((p) => p.page) }));
}

// ── Sections of the README ──────────────────────────────────────────────────
const readme = read('README.md');
const section = (heading) => {
  const start = readme.indexOf(`\n## ${heading}\n`);
  if (start < 0) fail(`README.md has no section "${heading}"`);
  const from = start + heading.length + 5;
  const end = readme.indexOf('\n## ', from);
  return relink(readme.slice(from, end < 0 ? undefined : end), 'README.md');
};
const page = (name, title, description, body) =>
  write(`docs/${name}.md`, `---\ntitle: ${title}\ndescription: ${description}\n---\n\n${body.trim()}\n`);

page('try', 'Try the Demo Company', 'Start HotERP on your own computer, with a furniture maker’s stock in it.', section('Try it'));
page('install', 'Install, Update and Back Up', 'Run HotERP for your company with Docker and PostgreSQL.', section('Install it for your company'));
page('agents', 'Connect Your AI Agent', 'Let your own agent look things up and prepare drafts, under your permissions.', section('Work with your AI agent'));
page('change', 'Change HotERP', 'Where the definitions of HotERP are, and how to check a change.', section('Change it'));

// ── Pages of the site itself ────────────────────────────────────────────────
cpSync(join(site, 'content'), join(out, 'docs'), { recursive: true });
write(
  'docs/meta.json',
  JSON.stringify({
    pages: ['index', '---Start---', 'try', 'install', '---User Manual---', ...chapters.keys(), '---Make It Yours---', 'agents', 'change'],
  }),
);

// ── The roadmap ─────────────────────────────────────────────────────────────
const roadmap = read('docs/ROADMAP.md');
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
write('roadmap.json', JSON.stringify(stages, null, 2));

console.log(`collect: ${[...chapters.values()].flat().length} pages of the manual, ${stages.length} stages`);
