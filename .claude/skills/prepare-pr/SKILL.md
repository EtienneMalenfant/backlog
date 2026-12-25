---
name: prepare-pr
description: Use when the user is ready to open a pull request on this repository, or says "prepare the PR", "get the PR ready", or asks for a PR title and description.
---

# Prepare PR

Add the changelog entry, set the version, push the branch, then give the user a title and description to paste. The user opens the PR.

## 1. Read the branch

Use the base branch the user named. Otherwise, on `develop` the base is `origin/master`; on any other branch it is whichever of `origin/develop` and `origin/master` has the fewest commits missing from it (`develop` on a tie). Shell variables don't carry over between calls, so run the `$BASE` commands together:

```bash
git fetch origin
git status --short
git rev-list --count origin/develop..HEAD
git rev-list --count origin/master..HEAD

BASE=$(git merge-base HEAD origin/develop)   # or origin/master
git log --reverse --format='%h %s%n%b' $BASE..HEAD
git diff --stat $BASE..HEAD
git diff $BASE..HEAD -- CHANGELOG.md
```

Read the diff of any file whose change the commit messages don't explain. Describe the end result, not the steps: something added and then removed on the branch is not a change.

If there are uncommitted changes, tell the user they are not part of the PR.

## 2. Update CHANGELOG.md

Decide how many entries the branch needs:

| The branch | Entries |
|---|---|
| Makes one change users notice, with any smaller behaviour that comes with it | One line |
| Makes several unrelated changes users notice | One line each |
| Only touches docs, tests or tooling | None |
| Already has its entry in the changelog diff | None, unless it is out of date |
| Anything else, or you hesitate on the count, wording or category | Ask before editing, showing the lines you propose |

The first `##` section must be `## Next release`. If it is not, insert it directly under `# Changelog`, above the latest version. Never put a version number there or add to a released section.

Put each entry under one of the existing categories, creating its heading if missing, in this order: `### New Features`, `### Improvements`, `### Fixes`, `### Technical`.

```markdown
# Changelog

## Next release

### Fixes
- Moving an item to the top or bottom made it disappear

## 2.0.1
```

Write for someone who uses the app: one short line, no file names, no final period. `Technical` is for changes worth noting that users don't see, such as an Electron upgrade.

Commit `CHANGELOG.md` alone, with the message `Update changelog`.

## 3. Set the version

The version is `<next>-<n>`. `next` is the last tag with its patch number raised by 1, because `2.0.1-4` would sort before `2.0.1`. `n` is the number of commits on `master` since that tag, plus 1 for this branch, which is squash merged into a single commit. With `2.0.1` as the last tag and 3 commits on `master` since, it is `2.0.2-4`.

Every PR gets it, even one without a changelog entry. Always count on `origin/master`, never the commits of the branch:

```bash
git fetch origin --tags
TAG=$(git describe --tags --abbrev=0 origin/master)
N=$(( $(git rev-list --count --first-parent $TAG..origin/master) + 1 ))
NEXT="${TAG%.*}.$(( ${TAG##*.} + 1 ))"
npm version "$NEXT-$N" --no-git-tag-version --allow-same-version
```

This updates `package.json` and `package-lock.json`. If they changed, commit these two files alone, with the message `Set version to <version>`. Never create a tag: only releases have one.

If another PR is merged first, the number is out of date: run this step again.

## 4. Push

Once the last commit is made, push the branch. Using this skill is the user's agreement to that push, so don't ask again:

```bash
git push -u origin HEAD
```

Push even when the changelog needed no commit. Never push `master`, and never force: if the push is refused, stop and show the user why.

## 5. Give the title and description

Reply with these parts, in this order:

1. One line: the base branch used, the version set, and the changelog lines added (or why there are none).
2. The title in its own code block: imperative, under 70 characters, no final period.
3. The description in a `markdown` code block (use a four-backtick fence if it contains code): one or two sentences on what changes and why, then a short bullet list of the notable changes, then how it was tested, only if you know it was. End it with the attribution line for pull requests if the session gives one.
4. Anything the user must do or know first, such as a refused push or uncommitted changes.
