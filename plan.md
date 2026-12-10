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
(`github.com/theodrosyimer/templates`, commit `e9afda9`, its only commit), copied on 2026-12-10,
less the two settings that do nothing
([docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md), "Settings that do
nothing") and its hooks (AGENTS.md, "No `echo` hook and no `git pull`"). Its history was not carried over: that one commit is the templates repository's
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

1. Step 1: a release only when a consumer gets something new.
2. Step 2: the setup script.
3. Step 3: released.
4. Step 4: every project uses it, `renovate-config` first.

## The steps

| #   | Step                                                                                        | Status        |
| --- | ------------------------------------------------------------------------------------------- | ------------- |
| 1   | **A release only when a consumer gets something new**, `renovate-config`'s release noise    | not started   |
| 2   | **The setup script**, the only entry, with its recorded contract and its contract reference | not started   |
| 3   | **Released**, so a project can install it                                                  | not started   |
| 4   | **Every project uses it**: `renovate-config` first, then each of the owner's projects       | waits on 2, 3 |

## Step 1 in detail

In `renovate-config`, every push to `main` whose checks pass cuts a release (its D-5), a push of
`chore` commits alone included (a Renovate update of its own tools), whose preset is unchanged.
Its projects extend an exact release (its D-9) and take each new one as a pull request (its
D-10), so each such release is one more pull request and CI run in every project. Its D-5 names a
way out: release only when a commit since the last tag touched what consumers read
(`default.json` there). This setup decides how a project says what its consumers read.

## Step 2 in detail

The settings the script writes come from
[docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md):

- **Every project** gets the settings that page lists as shared by every live project.
- **The release targets are the command line's features**, beside the GitHub release every
  project makes (AGENTS.md): the npm public registry, the VS Code Marketplace, and the owner's
  Verdaccio registry ([docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md),
  "Where a release can go"). The script reads the target from the project's `package.json` and
  asks only for what it cannot read: `engines.vscode` is the Marketplace, `"private": true` is no
  target, `publishConfig.registry` naming the owner's registry is Verdaccio, anything else the
  npm public registry. A flag overrides what it read.
- **A project with no tag** gets tags without `v`, release-it's default `${version}`, since the
  configuration sets no `git.tagName` (AGENTS.md).
- **release-it 21**, the latest stable version the owner's install gate accepts, as the owner's
  stack takes the latest stable version of each package (the gate refused 21.2.0 on 2026-12-10,
  published three days before; 21.1.3 is the one before it), and
  `@release-it/conventional-changelog` 12.0.2; every live project runs Node 26, inside their
  engines. It is the convergence `renovate-config`'s D-3 waits
  for.
- **The release workflow the script writes** is `templates/npm-registry/pnpm11+/release.yml`, or
  its `pnpm11+-oxc/` sibling (which re-runs oxfmt and oxlint first) for a project that uses Oxc
  (AGENTS.md: never one written anew). The script changes only the CI workflow it runs after and
  the action digests the project already pins. `renovate-config` took the template on 2026-12-10
  (its D-12) and takes this repository's once the script exists.
- **Each target grants only the permissions it uses**: `contents: write` for every project (the
  GitHub release), `id-token: write` for the npm registry alone, whose trusted publishing and
  provenance need it; the VS Code Marketplace and Verdaccio publish with a token
  ([docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md), "Where a release
  can go"). The template grants both, so the script drops `id-token: write`, and every npm step
  (`registry-url`, the npm CLI upgrade and check, `pnpm publish`, the provenance echo), for a
  project that does not publish to npm.
- **`CHANGELOG.md` is left out of the project's formatter**: the conventional-changelog plugin
  writes it in a form oxfmt's check refuses, so the first push after a release failed CI and
  skipped the next release (`renovate-config`, 2026-12-10: `validate` failed on `e3eded4`, after
  `v1.0.0`; fixed in its `.oxfmtrc.json`'s `ignorePatterns`, `d45653d`).
- **A pre-commit hook runs the checks the CI workflow runs** before the release chains after it,
  so a commit CI would refuse never reaches `main` and skips a release (`renovate-config`'s
  `.githooks/pre-commit`, enabled by `package.json`'s `prepare`, `git config core.hooksPath
  .githooks`; a fresh install runs `prepare`, an install with nothing to do skips it).
- **An npm package's version is `package.json`'s**: `npm.publish: false` keeps the npm plugin,
  which bumps it, and `package.json` holds the latest tag's version when a project moves to the
  setup, or release-it computes the next version from what `package.json` says
  (`renovate-config`'s D-11: `pnpm release:dry` printed "currently at 1.0.1" once the plugin was
  on; measured again on 2026-12-10: `package.json` `0.0.0` under the tag `1.1.0` releases
  `0.0.1`). The script refuses a project whose `package.json` version is not its latest tag's,
  naming both.
- **Verdaccio releases need a runner on the local network**: GitHub's runners cannot reach the
  Mac's registry, and the owner's homelab runners do not exist yet (`verdaccio-setup`'s step 2);
  npm's trusted publishing does not take self-hosted runners, so this target publishes with a
  publisher's token.

## The owner's rulings

- This repository is the one-time setup that configures release-it in every project, extracted
  from the templates repository; it is private (2026-12-10).
- Its contract is recorded and documented with `@thyi/contract`, as `renovate-config`'s is: what
  it exposes is how to use its script to install the setup in any project (2026-12-10).
- `renovate-config` uses this setup for its release matters (2026-12-10).
