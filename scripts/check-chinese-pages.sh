#!/usr/bin/env bash
# Whoever changes a page of the manual or of the website's documentation changes its Chinese page too, and a new page brings its own.
# Usage: scripts/check-chinese-pages.sh <base-commit>
#   A change that the Chinese does not need, such as a typo, is named in a commit message:
#     Chinese-Unchanged: src/docs/erp_stock_low.zh-Hans.md (a typo in the English)
set -euo pipefail
base=$(git merge-base "$1" HEAD)
changed=$(git diff --name-only --no-renames "$base" HEAD)
unchanged=$(git log --format=%B "$base..HEAD" | sed -nE 's/^Chinese-Unchanged: ([^ ]+) \(.+\)$/\1/p')

fail=0
# $1 is what changed, $2 its Chinese page.
needs() {
  if [ ! -f "$2" ]; then
    echo "::error::$1 has no Chinese page. Write $2."
    fail=1
  elif ! grep -qxF -- "$2" <<<"$changed"$'\n'"$unchanged"; then
    echo "::error::$1 changed, and its Chinese page did not. Change $2 too, or say in a commit message why not: Chinese-Unchanged: $2 (<why>)"
    fail=1
  fi
}
while IFS= read -r page; do
  [ ! -f "$page" ] || needs "$page" "${page%.md}.zh-Hans.md"
done < <(grep -E '^(src/docs|apps/site/content)/.+\.md$' <<<"$changed" | grep -v '\.zh-Hans\.md$')

# The release notes on the website: the English is the changelog.
if grep -qxF CHANGELOG.md <<<"$changed"; then needs CHANGELOG.md apps/site/content/release-notes.zh-Hans.md; fi

if [ "$fail" -eq 0 ]; then echo "Chinese pages: ok"; else echo "The Chinese words of HotERP are in src/translations/zh-Hans/words.ts."; fi
exit "$fail"
