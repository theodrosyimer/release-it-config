# AGENTS.md

This repository is the one-time setup that configures release-it in every one of the owner's
projects: a shared `.release-it.json`, and one script, the only entry a project uses.

| What                                                                     | Where                                                                                                |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| The work not done yet, and its order                                     | [plan.md](plan.md)                                                                                   |
| The shared configuration                                                 | [.release-it.json](.release-it.json)                                                                 |
| The owner's release workflows, moved from templates                      | [templates/npm-registry/](templates/npm-registry/): `pnpm11+/release.yml`, `pnpm11+-oxc/release.yml` |
| The older project templates' release setup (release-it 15, an npm token) | [templates/npm-token-release-it-15/](templates/npm-token-release-it-15/)                             |
| Which settings are shared, which differ by kind of project               | [docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md)                           |
| A new npm package's first publish and its trusted publisher              | [docs/npm-first-publish-and-trusted-publisher.md](docs/npm-first-publish-and-trusted-publisher.md)   |
| How the contract is recorded and shown                                   | claude-code's `rules/package-contract-and-its-reference.md`, through `@thyi/contract`                |

## Always true

- **This repository is the source of truth of every project's release setup** (owner,
  2026-12-10): its setup script writes the release configuration and the release workflow into
  each project, and the templates repository holds none of them (moved here in templates'
  `619a175`, 2026-12-10).
- **The release workflow is never written anew**: it starts as the owner's npm-registry release
  workflows in `templates/npm-registry/` (owner, 2026-12-10: "dont invent the release workflow
  you have my config to take from"), and an npm package's publishes to the npm registry by
  default ("it does the publishing by default to npm registry"), with every practice the template
  holds ("npm publishing using all the best practices from the template").
- **Every project gets its release workflow from the setup**: releases run only in CI, and npm's
  trusted publishing accepts a publish only from the workflow file named on npmjs.com (owner,
  2026-12-10, on `docs/settings-by-kind-of-project.md`, "Where a release can go").
- **Every type of release is set up from here, each one a feature of the setup script's command
  line, recorded in its contract** (owner, 2026-12-10: "there are multiple type of release and i
  want to set them up all from here so in the cli the contract can add these new feature").
- **Every project's configuration makes at least a GitHub release** (owner, 2026-12-10: "all
  config have at least the github release").
- **No `git.tagName`** (owner, 2026-12-10): each project keeps the form its tags have; a form
  its tags lack makes the changelog repeat every past release (measured: `docs/settings-by-kind-of-project.md`, "Which
  version a release starts from").
- **A release only when a consumer gets something new**: a `feat`, `fix`, `perf`, `revert` or a
  breaking change cuts one; the commit types carry their `effect`, and the release workflow
  publishes only when release-it cut a release (`docs/settings-by-kind-of-project.md`, "When a
  release is cut").
- **No `echo` hook and no `git pull`** (owner, 2026-12-10): release-it prints each step itself,
  and `git pull` in CI merges commits the triggering CI run never checked. A hook stays only when
  it does work for its target (`pnpm package`, `vsce publish`) or is the project's own check.
