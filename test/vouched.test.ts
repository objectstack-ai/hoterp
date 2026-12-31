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
  writeFileSync(join(dir, 'list'), '# Outsider is only named in this comment\n#Commented\n\nada\nGrace vouched for by Ada, not by Linus\n@Edsger\nBarbara\r\n');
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

type Pull = { number: number; author: string; from: string | null };
function look(pulls: Pull[] | 'fails', access: string, closing = 'works') {
  const calls = join(dir, 'calls');
  const answer =
    pulls === 'fails'
      ? pulls
      : JSON.stringify(
          pulls.map(({ number, author, from }) => ({
            number,
            user: { login: author },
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
const fork = (author: string, number = 7): Pull => ({ number, author, from: `${author}/r` });
const staysOpen = { status: 0, closed: [], told: [] };
const isClosed = { status: 0, closed: [7], told: [7] };

describe('whose pull request stays open', () => {
  it.each(['ada', 'ADA', 'grace', 'edsger', 'barbara'])('that of %s, who is on the list', (author) => {
    expect(look([fork(author)], 'read')).toEqual(staysOpen);
  });
  it.each(['admin', 'write'])('that of somebody with %s access', (access) => {
    expect(look([fork('outsider')], access)).toEqual(staysOpen);
  });
  it('that from a branch of this repository, whoever opened it', () => {
    expect(look([{ number: 7, author: 'objectstack-fleet[bot]', from: 'o/r' }], 'none')).toEqual(staysOpen);
  });
  it.each(['read', 'none'])('not that of somebody with %s access who is not on the list', (access) => {
    expect(look([fork('outsider')], access)).toEqual(isClosed);
  });
  it('not that from a fork that was deleted', () => {
    expect(look([{ number: 7, author: 'outsider', from: null }], 'read')).toEqual(isClosed);
  });
  it.each(['Commented', '#Commented', 'Linus', 'vouched', 'ad', 'ada.*', '.*'])('not that of %s, which only looks like a name on the list', (author) => {
    expect(look([fork(author)], 'read')).toEqual(isClosed);
  });
  it('each one is looked at by itself', () => {
    const pulls = [fork('outsider', 1), fork('ada', 2), { number: 3, author: 'fleet', from: 'o/r' }, fork('stranger', 4)];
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
