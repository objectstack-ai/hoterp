#!/usr/bin/env bash
# Guards the worked examples (docs/stages/<nn>/examples.md), the answers that
# tests are held to. Usage: scripts/check-examples.sh <base-commit>
#   1. A change to an example never travels with a change to the app.
#   2. An example, once written, is never removed or renumbered.
#   3. No number stands twice, and no document keeps the markers of a merge.
set -euo pipefail
base=$(git merge-base "$1" HEAD)
ids() { grep -hoE '^#+ EX-[0-9]+-[0-9]+' | grep -oE 'EX-[0-9]+-[0-9]+' | sort -u || true; }
examples_at() {
  git ls-tree -r --name-only "$1" -- docs/stages | { grep '/examples\.md$' || true; } |
    while IFS= read -r file; do git show "$1:$file"; echo; done
}
fail=0

changed=$(git diff --name-only --no-renames "$base" HEAD)
if grep -qE '^docs/stages/[^/]+/examples\.md$' <<<"$changed" && grep -qE '^(src|test)/' <<<"$changed"; then
  echo "::error::Worked examples and the app change in one PR. Put the examples in a PR of their own, with the reason."
  fail=1
fi

gone=$(comm -23 <(examples_at "$base" | ids) <(examples_at HEAD | ids))
if [ -n "$gone" ]; then
  echo "::error::Worked examples were removed: $(tr '\n' ' ' <<<"$gone"). Keep the number and mark the example withdrawn, with the reason."
  fail=1
fi

twice=$(examples_at HEAD | { grep -oE '^### EX-[0-9]+-[0-9]+' || true; } | sort | uniq -d)
if [ -n "$twice" ]; then
  echo "::error::Two worked examples have one number: $(tr -d '#' <<<"$twice" | tr '\n' ' '). Give the newer one the next free number."
  fail=1
fi

markers=$(git grep -nE '^(<{7}|>{7})( |$)' HEAD -- '*.md' || true)
if [ -n "$markers" ]; then
  echo "::error::Markers of a merge conflict were left behind: $(tr '\n' ' ' <<<"$markers")"
  fail=1
fi

[ "$fail" -eq 0 ] && echo "Worked examples: ok"
exit "$fail"
