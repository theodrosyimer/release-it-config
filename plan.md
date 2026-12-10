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

1. Step 4: every project uses it, `renovate-config` first.

Steps 5 and 6 block nothing: each waits on something that does not exist yet.

## The steps

| #   | Step                                                                                  | Status                                  |
| --- | ------------------------------------------------------------------------------------- | --------------------------------------- |
| 4   | **Every project uses it**: `renovate-config` first, then each of the owner's projects | next                                    |
| 5   | **The Verdaccio target**, refused today (`VerdaccioTargetError`)                      | waits on the owner's homelab runners    |
| 6   | **`@thyi/contract` in this repository's own checks**                                  | waits on `@thyi/contract`'s publication |

## Step 4 in detail

Each project runs the setup from a terminal at its root, its target named when it publishes to
npm. What each holds today ([docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md)):

| Project                                      | Run with       | What changes for it                                                                                                                                                                            |
| -------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renovate-config`                            | `--target npm` | keeps its validator check; its `release.yml` and the shared commit types end its chore-only releases                                                                                           |
| `oxc-config`, `eslint-config`                | `--target npm` | the shared configuration replaces their copies; tags stay without `v`; their CI installs with `pnpm ci`                                                                                        |
| `webcapt`                                    | `--target npm` | the same, once its `packageManager` is pnpm 11 or later (pnpm 10.33.2 today)                                                                                                                   |
| `claude-code-schemas`, `one-dark-pro-custom` | (none)         | a CI workflow first, which they have none of (the setup refuses them until then); then the VS Code layer, their release name becomes `v${version}`, and their pnpm 10 moves to the setup's own |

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

The GitHub App it pushes as, made once by the owner (`contract setup`'s by-hand steps):

1. On github.com/settings/apps/new: a name, the repository's URL as its homepage, Webhook
   "Active" unticked, Repository permissions → Contents "Read and write", "Only on this
   account"; create it.
2. On the App's page: copy its Client ID, then "Generate a private key" (a `.pem` downloads; keep
   it in 1Password).
3. "Install App" → the owner's account → "Only select repositories" → this repository (others
   join later).
4. Give the repository the App's keys (an agent can run these once given the Client ID):
   `gh variable set APP_CLIENT_ID --repo theodrosyimer/release-it-config --body <client id>`,
   then `gh secret set APP_PRIVATE_KEY --repo theodrosyimer/release-it-config < <key>.pem`.
5. Add the App's commit email to the Renovate preset's `gitIgnoredAuthors`: its id is
   `gh api "/users/<app-slug>[bot]" --jq .id`, its email
   `<id>+<app-slug>[bot]@users.noreply.github.com`.

## The owner's rulings

- This repository is the one-time setup that configures release-it in every project, extracted
  from the templates repository (2026-12-10). It is public, and publishes to npm (2026-12-10,
  "yes", superseding "it is private" of the same day).
- `renovate-config` uses this setup for its release matters (2026-12-10).
