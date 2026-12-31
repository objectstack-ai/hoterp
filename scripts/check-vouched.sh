#!/usr/bin/env bash
# Closes the pull request $PR of $REPO, with a comment that says why, unless $AUTHOR is on the list or has write access.
# .github/workflows/vouched.yml runs it. When GitHub does not say what access somebody has, it fails and closes nothing.
set -euo pipefail
list=${VOUCHED_FILE:-.github/VOUCHED.td}

# GitHub names are the same in capitals and small letters.
if awk -v author="$AUTHOR" '!/^#/ && NF && tolower($1) == tolower(author) { found = 1 } END { exit !found }' "$list"; then
  echo "$AUTHOR is on the list."
  exit 0
fi

# `maintain` is answered as `write` here, and `triage` as `read`.
access=$(gh api "repos/$REPO/collaborators/$AUTHOR/permission" --jq .permission)
case $access in
  admin | write)
    echo "$AUTHOR has $access access."
    exit 0
    ;;
  read | none) ;;
  *)
    echo "::error::GitHub answered \"$access\" for the access of $AUTHOR. The pull request stays open."
    exit 1
    ;;
esac

guide="https://github.com/$REPO/blob/HEAD/.github/CONTRIBUTING.md"
gh api "repos/$REPO/issues/$PR/comments" --silent -f body="Thank you for your interest in HotERP, @$AUTHOR.

Only people on our [list](https://github.com/$REPO/blob/HEAD/.github/VOUCHED.td) can open pull requests here, and you are not on it yet, so this one is closed automatically. [How to get on the list]($guide). An [issue](https://github.com/$REPO/issues) is always welcome.

只有[名单](https://github.com/$REPO/blob/HEAD/.github/VOUCHED.td)上的人可以在这里提 PR，您还不在名单上，所以这个 PR 被自动关闭了。[怎样进名单]($guide)。欢迎随时提[问题](https://github.com/$REPO/issues)。"
gh api -X PATCH "repos/$REPO/pulls/$PR" --silent -f state=closed
echo "$AUTHOR is not on the list and has no write access: closed."
