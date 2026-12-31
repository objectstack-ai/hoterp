import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Whose pull requests stay open: scripts/check-vouched.sh, with a `gh` in front of the real one that answers what the test says and
// writes down what it was asked. It takes the script's own `--jq` to the pull requests with jq.
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vouched-'));
  writeFileSync(
    join(dir, 'list'),
    [
      '# 70 outsider CLA-1.0 is only named in this comment',
      '#commented 71 CLA-1.0',
      '',
      'ada 1 inside',
      'grace 2 CLA-1.0 2027-01-05 https://github.com/o/r/issues/72#issuecomment-73',
      'barbara 3 CLA-1.0 2027-01-05 https://github.com/o/r/issues/8#issuecomment-9\r',
      'linus 74 removed 2027-02-01 CLA-1.0 2027-01-05',
      'ken 75 CLA-1.0 2027-01-05 https://github.com/o/r/issues/8#issuecomment-10',
      'ken 75 removed',
      'dennis 76',
      'brian 77 vouched',
      'niklaus 78 CLA-1.0 2027-01-05',
      'alan 79 CLA-1.0 https://github.com/o/r/issues/8#issuecomment-11',
    ].join('\n'),
  );
  writeFileSync(
    join(dir, 'gh'),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$CALLS"
case "$*" in
  *"/pulls?state=open"*) [ "$PULLS" != fails ] || exit 1; jq -r "\${@: -1}" <<<"$PULLS" ;;
  *"/permission"*) [ "$ACCESS" != fails ] || exit 1; echo "$ACCESS" ;;
  *"-X PATCH"*) [ "$CLOSING" != fails ] || exit 1 ;;
esac
`,
  );
  chmodSync(join(dir, 'gh'), 0o755);
});
afterEach(() => rmSync(dir, { recursive: true }));

type Pull = { number: number; author: string; id: number; from: string | null };
function look(pulls: Pull[] | 'fails', access: string, closing = 'works') {
  const calls = join(dir, 'calls');
  const answer =
    pulls === 'fails'
      ? pulls
      : JSON.stringify(
          pulls.map(({ number, author, id, from }) => ({
            number,
            user: { login: author, id },
            head: { repo: from === null ? null : { full_name: from } },
            base: { repo: { full_name: 'o/r' } },
          })),
        );
  const run = spawnSync('scripts/check-vouched.sh', {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      CALLS: calls,
      PULLS: answer,
      ACCESS: access,
      CLOSING: closing,
      VOUCHED_FILE: join(dir, 'list'),
      REPO: 'o/r',
    },
  });
  const asked = existsSync(calls) ? readFileSync(calls, 'utf8') : '';
  const numbers = (what: RegExp) => [...asked.matchAll(what)].map((found) => Number(found[1]));
  return {
    status: run.status,
    closed: numbers(/^api -X PATCH repos\/o\/r\/pulls\/(\d+) --silent -f state=closed$/gm),
    told: numbers(/^api repos\/o\/r\/issues\/(\d+)\/comments --silent -f body=/gm),
  };
}
const fork = (author: string, number = 7, id = 99): Pull => ({ number, author, id, from: `${author}/r` });
const staysOpen = { status: 0, closed: [], told: [] };
const isClosed = { status: 0, closed: [7], told: [7] };

describe('whose pull request stays open', () => {
  it.each([
    ['is inside', 1],
    ['has signed', 2],
    ['has signed, on a line that ends as on Windows', 3],
  ])('that of somebody on the list who %s, whatever their name is by now', (_, id) => {
    expect(look([fork('renamed', 7, id)], 'read')).toEqual(staysOpen);
  });
  it.each(['admin', 'write'])('that of somebody with %s access', (access) => {
    expect(look([fork('outsider')], access)).toEqual(staysOpen);
  });
  it('that from a branch of this repository, whoever opened it', () => {
    expect(look([{ number: 7, author: 'objectstack-fleet[bot]', id: 98, from: 'o/r' }], 'none')).toEqual(staysOpen);
  });
  it.each(['read', 'none'])('not that of somebody with %s access who is not on the list', (access) => {
    expect(look([fork('outsider')], access)).toEqual(isClosed);
  });
  it('not that from a fork that was deleted', () => {
    expect(look([{ number: 7, author: 'outsider', id: 99, from: null }], 'read')).toEqual(isClosed);
  });
  it('not that of somebody who took a name that is on the list', () => {
    expect(look([fork('ada')], 'read')).toEqual(isClosed);
  });
  it.each([
    ['is in a comment', 70],
    ['is on a line that is a comment', 71],
    ['stands in the address of a signature', 72],
    ['was removed', 74],
    ['was removed on a line of its own', 75],
    ['has nothing beside it', 76],
    ['has no signature', 77],
    ['has a signature without a link', 78],
    ['has a signature without a date', 79],
  ])('not that of an account whose number %s', (_, id) => {
    expect(look([fork('outsider', 7, id)], 'read')).toEqual(isClosed);
  });
  it('each one is looked at by itself', () => {
    const pulls = [fork('outsider', 1), fork('ada', 2, 1), { number: 3, author: 'fleet', id: 98, from: 'o/r' }, fork('stranger', 4)];
    expect(look(pulls, 'read')).toEqual({ status: 0, closed: [1, 4], told: [1, 4] });
  });
  it('nothing happens when none is open', () => {
    expect(look([], 'read')).toEqual(staysOpen);
  });
});

describe('when GitHub does not answer', () => {
  it.each(['fails', '', 'something new'])('nothing is closed and the run fails, when it does not say who somebody is (%s)', (access) => {
    expect(look([fork('outsider')], access)).toEqual({ status: 1, closed: [], told: [] });
  });
  it('the run fails when the pull requests cannot be read', () => {
    expect(look('fails', 'read')).toEqual({ status: 1, closed: [], told: [] });
  });
  it('nobody is told that theirs is closed when it could not be, and the others are still looked at', () => {
    expect(look([fork('outsider', 1), fork('stranger', 2)], 'read', 'fails')).toEqual({ status: 1, closed: [1, 2], told: [] });
  });
});
