#!/usr/bin/env bash
# Whoever changes a page of the manual or of the website's documentation changes its Chinese page too, and a new page brings its own.
# Usage: scripts/check-chinese-pages.sh <base-commit>
#   A change that the Chinese does not need, such as a typo, is named in a commit message:
#     Chinese-Unchanged: src/docs/erp_stock_low.zh-Hans.md (a typo in the English)
set -euo pipefail
base=$(git merge-base "$1" HEAD)
changed=$(git diff --name-only --no-renames "$base" HEAD)
unchanged=$(git log --format=%B "$base..HEAD" | sed -nE 's/^Chinese-Unchanged: ([^ ]+) \(.+\)$/\1/p')

# The text of the section "## $2" of README.md at the commit $1. A ## inside a code block is a comment of the shell.
section() {
  git show "$1:README.md" | awk -v heading="## $2" '/^```/ { code = !code } !code && /^## / { inside = $0 == heading } inside'
}
# What the website shows of the README: the Chinese page in apps/site/content/readme, and a section it stands for (apps/site/scripts/collect.mjs).
readme='what What works today
what Numbers you can trust
what What comes next
try Try it
install Install it for your company
change Change it'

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
while read -r page heading; do
  now=$(section HEAD "$heading")
  if [ -z "$now" ]; then
    echo "::error::README.md has no section \"$heading\". Correct the list in scripts/check-chinese-pages.sh."
    fail=1
  elif [ "$(section "$base" "$heading")" != "$now" ]; then
    needs "README.md, \"$heading\"," "apps/site/content/readme/$page.zh-Hans.md"
  fi
done <<<"$readme"

# The release notes on the website: the English is the changelog.
if grep -qxF CHANGELOG.md <<<"$changed"; then needs CHANGELOG.md apps/site/content/release-notes.zh-Hans.md; fi

if [ "$fail" -eq 0 ]; then echo "Chinese pages: ok"; else echo "The Chinese words of HotERP are in src/translations/zh-Hans/words.ts."; fi
exit "$fail"
