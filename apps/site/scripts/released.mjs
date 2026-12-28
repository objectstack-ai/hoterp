// The files whose text the documentation shows: those of the released version, or those of this working tree.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** The text of the section "## heading" of a README: where it starts and ends, or undefined. */
export const sectionOf = (text, heading) => {
  const title = `\n## ${heading}\n`;
  const start = text.indexOf(title);
  if (start < 0) return undefined;
  // A line that starts with ## inside a code block is a comment of the shell, not the next section.
  let code = false;
  let end = start + title.length;
  for (const line of text.slice(end).split('\n')) {
    if (line.startsWith('```')) code = !code;
    if (!code && line.startsWith('## ')) break;
    end += line.length + 1;
  }
  return { start: start + title.length, end: Math.min(end, text.length) };
};

/**
 * The version in package.json is the newest released one: only the pull request of a release changes it, and the merge makes its tag.
 * While that pull request is open, the tag is not there yet, and the working tree is what will be released.
 */
export function documented(repo, { next, corrections, fail }) {
  const { version } = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
  const tag = `v${version}`;
  const working = { version, tag, released: false, from: repo };
  if (next) return working;

  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28 });
  const has = (commit) => spawnSync('git', ['cat-file', '-e', `${commit}^{commit}`], { cwd: repo }).status === 0;
  // CI checks out one commit alone. A complete clone must not become a shallow one.
  const depth = git('rev-parse', '--is-shallow-repository').trim() === 'true' ? ['--depth', '1'] : [];
  if (!has(`refs/tags/${tag}`)) {
    const { status } = spawnSync('git', ['ls-remote', '--exit-code', 'origin', `refs/tags/${tag}`], { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'] });
    // 2: the repository answered, and has no such tag. Anything else is a failure and says nothing about the tag.
    if (status === 2) return working;
    if (status !== 0) fail(`cannot ask the repository whether ${tag} exists`);
    git('fetch', ...depth, 'origin', `refs/tags/${tag}:refs/tags/${tag}`);
  }

  const from = mkdtempSync(join(tmpdir(), 'hoterp-released-'));
  process.on('exit', () => rmSync(from, { recursive: true, force: true }));
  const unpack = (commit, ...paths) => execFileSync('tar', ['-x', '-C', from], { input: execFileSync('git', ['archive', commit, '--', ...paths], { cwd: repo, maxBuffer: 1 << 28 }) });
  unpack(tag);
  for (const [commit, paths] of Object.entries(corrections[version] ?? {})) {
    if (!has(commit)) git('fetch', ...depth, 'origin', commit);
    for (const path of paths) {
      const [file, heading] = path.split('#');
      if (!heading) {
        unpack(commit, file);
        continue;
      }
      const text = readFileSync(join(from, file), 'utf8');
      const corrected = git('show', `${commit}:${file}`);
      const old = sectionOf(text, heading) ?? fail(`corrections.json: ${file} of ${tag} has no section "${heading}"`);
      const now = sectionOf(corrected, heading) ?? fail(`corrections.json: ${file} of ${commit} has no section "${heading}"`);
      writeFileSync(join(from, file), text.slice(0, old.start) + corrected.slice(now.start, now.end) + text.slice(old.end));
    }
  }
  return { version, tag, released: true, from };
}
