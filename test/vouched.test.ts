import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Who may open a pull request: scripts/check-vouched.sh, with a `gh` in front of the real one that answers what the test says and
// writes down what it was asked.
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vouched-'));
  writeFileSync(join(dir, 'list'), '# Outsider is only named in this comment\n#Commented\n\nada\nGrace vouched for by Ada, not by Linus\n');
  writeFileSync(
    join(dir, 'gh'),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$CALLS"
case "$*" in *"/permission"*) [ "$ACCESS" != fails ] || exit 1; echo "$ACCESS" ;; esac
`,
  );
  chmodSync(join(dir, 'gh'), 0o755);
});
afterEach(() => rmSync(dir, { recursive: true }));

function open(author: string, access: string) {
  const calls = join(dir, 'calls');
  const run = spawnSync('scripts/check-vouched.sh', {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      CALLS: calls,
      ACCESS: access,
      VOUCHED_FILE: join(dir, 'list'),
      REPO: 'o/r',
      PR: '7',
      AUTHOR: author,
    },
  });
  const asked = existsSync(calls) ? readFileSync(calls, 'utf8') : '';
  return {
    status: run.status,
    commented: asked.includes('repos/o/r/issues/7/comments'),
    closed: asked.includes('-X PATCH repos/o/r/pulls/7 --silent -f state=closed'),
  };
}
const staysOpen = { status: 0, commented: false, closed: false };
const isClosed = { status: 0, commented: true, closed: true };

describe('who may open a pull request', () => {
  it.each(['ada', 'ADA', 'grace'])('%s, who is on the list, may', (author) => {
    expect(open(author, 'read')).toEqual(staysOpen);
  });
  it.each(['admin', 'write'])('somebody with %s access may', (access) => {
    expect(open('outsider', access)).toEqual(staysOpen);
  });
  it.each(['read', 'none'])('somebody with %s access who is not on the list is told why, and it is closed', (access) => {
    expect(open('outsider', access)).toEqual(isClosed);
  });
  it.each(['Commented', '#Commented', 'Linus', 'vouched', 'ad', 'ada.*', '.*'])('%s only looks like a name on the list', (author) => {
    expect(open(author, 'read')).toEqual(isClosed);
  });
  it.each(['fails', '', 'something new'])('nothing is closed when GitHub does not say who somebody is (%s)', (access) => {
    expect(open('outsider', access)).toEqual({ status: 1, commented: false, closed: false });
  });
});
