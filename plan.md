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

## Its contract

What a project can do with this repository is its contract, never how it works inside (owner,
2026-12-10), recorded with `@thyi/contract` and shown in
[docs/contract-reference.md](docs/contract-reference.md), generated from the record alone.

## Next

1. Step 3: released, once the owner rules how (below, "Open").
2. Step 4: every project uses it, `renovate-config` first.

Steps 5 and 6 block nothing: each waits on something that does not exist yet.

## The steps

| #   | Step                                                                                  | Status                                      |
| --- | ------------------------------------------------------------------------------------- | ------------------------------------------- |
| 3   | **Released**, so a project can install it                                             | waits on the owner's ruling (below, "Open") |
| 4   | **Every project uses it**: `renovate-config` first, then each of the owner's projects | waits on 3                                  |
| 5   | **The Verdaccio target**, refused today (`VerdaccioTargetError`)                      | waits on the owner's homelab runners        |
| 6   | **`@thyi/contract` in this repository's own checks**                                  | waits on `@thyi/contract`'s publication     |

## Step 3 in detail

A project installs `@thyi/release-it-config` as a development dependency, and its release
workflow runs `pnpm ci` on GitHub's runners, which reach npm's public registry and not the Mac's
Verdaccio. So the package is published to npm: this repository opts in as any project does, its
own release workflow being `templates/npm-registry/pnpm11+/release.yml` run after `validate`, and
its first publish and trusted publisher as
[docs/npm-first-publish-and-trusted-publisher.md](docs/npm-first-publish-and-trusted-publisher.md)
says. The setup command cannot set this repository up itself: its `.release-it.json` is the
shared configuration, which the setup would replace with one that extends it.

`@thyi/contract` waits on this step to be released with the setup (its plan's step 2).

## Step 4 in detail

Each project runs the setup from a terminal at its root, its target named when it publishes to
npm. What each holds today ([docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md)):

| Project                                      | Run with       | What changes for it                                                                                                                                                                           |
| -------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renovate-config`                            | `--target npm` | keeps its validator check; its `release.yml` and the shared commit types end its chore-only releases                                                                                          |
| `oxc-config`, `eslint-config`                | `--target npm` | the shared configuration replaces their copies; tags stay without `v`; their CI installs with `pnpm ci`                                                                                       |
| `webcapt`                                    | `--target npm` | the same, once its `packageManager` is pnpm 11 or later (pnpm 10.33.2 today)                                                                                                                  |
| `claude-code-schemas`, `one-dark-pro-custom` | (none)         | the VS Code layer; their release name becomes `v${version}`; their `release.yml` runs on every push to main, once their `packageManager` is pnpm 11 or later (pnpm 10.33.0 and 10.30.3 today) |

The setup refuses a project until it can release with it, naming what to change: a
`package.json` version behind its latest tag, or a `packageManager` below pnpm 11, whose `pnpm ci`
does not run.

## Step 5 in detail

The Verdaccio target needs a runner on the local network, which the owner's homelab runners will
be (`verdaccio-setup`'s step 2); npm's trusted publishing does not take self-hosted runners, so it
publishes with a publisher's token.

## Step 6 in detail

Once `@thyi/contract` is published: a development dependency, `contract generate --staged` and
`contract check` in `.githooks/pre-commit`, `contract check` in `validate.yml`. Until then the
page is generated from the tool's source (AGENTS.md). The workflow `contract setup` wrote,
`contract-references.yml`, runs `pnpm exec contract generate` on a Renovate branch: until the
tool is a dependency and the owner's GitHub App exists, it fails on every Renovate pull request.

## Open

1. **How `@thyi/release-it-config` is released**: this repository is private (the owner's ruling
   below), and every project's CI must install the package from a registry GitHub's runners
   reach. Publishing it to npm makes its built code public; `renovate-config` was made public for
   the same reason. Make this repository public and opt it in to npm, as step 3 says?

## The owner's rulings

- This repository is the one-time setup that configures release-it in every project, extracted
  from the templates repository; it is private (2026-12-10).
- `renovate-config` uses this setup for its release matters (2026-12-10).
