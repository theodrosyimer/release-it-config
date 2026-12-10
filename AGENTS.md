# AGENTS.md

This repository is the one-time setup that configures release-it in every one of the owner's
projects: a shared `.release-it.json`, and one script, the only entry a project uses.

| What                                                       | Where                                                                                 |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| The work not done yet, and its order                       | [plan.md](plan.md)                                                                    |
| The shared configuration                                   | [.release-it.json](.release-it.json)                                                  |
| Which settings are shared, which differ by kind of project | [docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md)            |
| How the contract is recorded and shown                     | claude-code's `rules/package-contract-and-its-reference.md`, through `@thyi/contract` |

## Always true

- **This repository is the source of truth of every project's release setup** (owner,
  2026-12-10): its setup script writes the release configuration and the release workflow into
  each project, and the templates repository holds none of them once they moved here.
- **The release workflow is never written anew**: it starts as the owner's npm-registry release
  workflows from the templates repository (owner, 2026-12-10: "dont invent the release workflow
  you have my config to take from"), and an npm package's publishes to the npm registry by
  default ("it does the publishing by default to npm registry"), with every practice the template
  holds ("npm publishing using all the best practices from the template").
- **Every type of release is set up from here, each one a feature of the setup script's command
  line, recorded in its contract** (owner, 2026-12-10: "there are multiple type of release and i
  want to set them up all from here so in the cli the contract can add these new feature").
- **Every project's configuration makes at least a GitHub release** (owner, 2026-12-10: "all
  config have at least the github release").
