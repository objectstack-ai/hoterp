#!/usr/bin/env bash
# Closes every open pull request of $REPO that comes from a fork, with a comment that says why, unless its author is on the list or has write
# access. .github/workflows/vouched.yml runs it. When GitHub does not say what access somebody has, their pull request stays open and the run fails.
# Only who has write access can push a branch here, so a pull request from one, such as the fleet's and the seats', is left alone.
set -euo pipefail
list=${VOUCHED_FILE:-.github/VOUCHED.td}
# Without the list everybody on it would be turned away.
[ -r "$list" ] || { echo "::error::$list cannot be read. Nothing is closed."; exit 1; }

# By the number of the account, $1, compared as text, because a name can be given up and taken by somebody else. A line counts only with `inside`
# or with a signature, its date and its link, and none does once a line of the account says `removed`. The line ends of Windows do no harm.
listed() {
  awk -v id="$1" '
    { sub(/\r$/, "") }
    $1 ~ /^#/ || $2 "" != id "" { next }
    $3 == "removed" { removed = 1 }
    $3 == "inside" || $3 ~ /^CLA-[0-9.]+$/ && $4 ~ /^20[0-9-]+$/ && $5 ~ /^https:/ { found = 1 }
    END { exit !(found && !removed) }' "$list"
}

# $1 is the number of the pull request, $2 its author. Closed before the comment: if closing fails, the next run does not tell them again.
turn_away() {
  local guide="https://github.com/$REPO/blob/HEAD/.github/CONTRIBUTING.md" names="https://github.com/$REPO/blob/HEAD/.github/VOUCHED.td"
  gh api -X PATCH "repos/$REPO/pulls/$1" --silent -f state=closed &&
    gh api "repos/$REPO/issues/$1/comments" --silent -f body="Thank you for your interest in HotERP, @$2.

Only people on our [list]($names) can open pull requests here, and you are not on it yet, so this one is closed automatically. [How to get on the list]($guide). An [issue](https://github.com/$REPO/issues) is always welcome.

只有[名单]($names)上的人可以在这里提 PR，你还不在名单上，所以这个 PR 被自动关闭了。[怎样进名单]($guide)。欢迎随时提 [issue](https://github.com/$REPO/issues)。"
}

# The repository of a fork that was deleted is null, which is not this one either.
pulls=$(gh api --paginate "repos/$REPO/pulls?state=open&per_page=100" \
  --jq '.[] | select(.head.repo.full_name != .base.repo.full_name) | "\(.number) \(.user.login // "ghost") \(.user.id // 0)"')

fail=0
while read -r number author id; do
  [ -n "$number" ] || continue
  if listed "$id"; then
    echo "#$number: $author is on the list."
    continue
  fi
  # `maintain` is answered as `write` here, and `triage` as `read`.
  access=$(gh api "repos/$REPO/collaborators/$author/permission" --jq .permission </dev/null) || access=
  case $access in
    admin | write) echo "#$number: $author has $access access." ;;
    read | none)
      if turn_away "$number" "$author" </dev/null; then
        echo "#$number: $author is not on the list and has no write access. Closed."
      else
        echo "::error::#$number of $author could not be closed or answered."
        fail=1
      fi
      ;;
    *)
      echo "::error::GitHub does not say what access $author has (\"$access\"). #$number stays open."
      fail=1
      ;;
  esac
done <<<"$pulls"
exit "$fail"
