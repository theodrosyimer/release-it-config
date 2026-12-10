# release-it-config — plan

This file MUST contain the work not done yet — the goal, the steps still open with their status,
the order of work and which item is next, their design, the owner's rulings — and it MUST NOT
contain a step that is done, its design, or what one run or session leaves for the next, which is
`handoff.md`'s.

## The goal

The one-time setup that configures release-it in every one of the owner's projects, the same for
every project (owner, 2026-12-10): a shared release-it configuration, and one script that sets a
project up with it. It is the setup every project uses for its release matters, `renovate-config`
first (owner, 2026-12-10).

`.release-it.json` here is the templates repository's `dev-config/release-it/.release-it.json`
(`github.com/theodrosyimer/templates`, commit `e9afda9`, its only commit), copied unchanged on
2026-12-10. Its history was not carried over: that one commit is the templates repository's
initialization.

## Its contract

What a project can do with this repository is its contract, never how it works inside (owner,
2026-12-10), as for `renovate-config`: recorded and documented as the owner's convention for a
package's contract says (claude-code's `rules/package-contract-and-its-reference.md`), through
the owner's tool `@thyi/contract` (`contract generate`, `contract check`;
`~/dev/projects/oss/contract`), which the owner publishes when it is done. The record holds how a
project uses the script, never its internals, and `docs/contract-reference.md` is generated from
the record alone.

The script is the only entry a project uses. What a project can do:

- **Set itself up, once**, by running the script in the project: its command line, its options,
  the files it writes (the project's `.release-it.json` and whatever else the setup needs), the
  packages it installs as development dependencies, its exit codes.
- **Then release as the setup promises**: when a release is cut, how its version is computed,
  what its changelog holds, where it is published.

## Next

1. Step 1: the copies, assessed.
2. Step 2: a release only when a consumer gets something new.
3. Step 3: the setup script.
4. Step 4: released.
5. Step 5: every project uses it, `renovate-config` first.

## The steps

| #   | Step                                                                                        | Status        |
| --- | ------------------------------------------------------------------------------------------- | ------------- |
| 1   | **The copies, assessed**: which settings are shared, which differ by kind of project        | not started   |
| 2   | **A release only when a consumer gets something new**, `renovate-config`'s release noise    | not started   |
| 3   | **The setup script**, the only entry, with its recorded contract and its contract reference | not started   |
| 4   | **Released**, so a project can install it                                                   | not started   |
| 5   | **Every project uses it**: `renovate-config` first, then each of the owner's projects       | waits on 3, 4 |

## Step 1 in detail

The release-it configurations that exist, found with
`fd -H -t f -g '.release-it.json*' -E node_modules ~/dev/projects ~/dev/templates` (2026-12-10):

- **This one**: release-it 19's schema; `npm.publish: false` with `skipChecks`; hooks that only
  print, and `git pull` before the release; a GitHub release named `v${version}`;
  `@release-it/conventional-changelog` with the `conventionalcommits` preset, `chore` and `test`
  hidden.
- **The templates repository's project templates**, `dev/ts/browser-package/`, `dev/ts/node/app/`
  and `dev/ts/node/package/`: no schema, `npm.publish: true`, `npx auto-changelog -p` after the
  bump, the changelog grouped by scope.
- **`renovate-config`'s own** (`~/dev/projects/personal/renovate-setup/.release-it.json`):
  release-it 21 (its decision log, D-3), the validator as `before:init`, run only in CI by
  `release.yml`, chained after `validate` (D-5).
- **`~/dev/projects/oss/`**: `oxc-config` (release-it 21's schema), `eslint-config` and `webcapt`
  (19's), each with this one's four hooks; `one-dark-pro-custom` and `claude-code-schemas`, with
  no schema and other hooks (`before:bump`, `after:git:release`).

## Step 2 in detail

In `renovate-config`, every push to `main` whose checks pass cuts a release (its D-5), a push of
`chore` commits alone included (a Renovate update of its own tools), whose preset is unchanged.
Its projects extend an exact release (its D-9) and take each new one as a pull request (its
D-10), so each such release is one more pull request and CI run in every project. Its D-5 names a
way out: release only when a commit since the last tag touched what consumers read
(`default.json` there). This setup decides how a project says what its consumers read.

## Open before it is written

1. **Which release-it version**: this configuration's schema is release-it 19's;
   `renovate-config` and `oxc-config` run 21.

## The owner's rulings

- This repository is the one-time setup that configures release-it in every project, extracted
  from the templates repository; it is private (2026-12-10).
- Its contract is recorded and documented with `@thyi/contract`, as `renovate-config`'s is: what
  it exposes is how to use its script to install the setup in any project (2026-12-10).
- `renovate-config` uses this setup for its release matters (2026-12-10).
