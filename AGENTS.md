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

- **The setup writes the release workflow, and takes it from the owner's templates**, never one
  written anew (owner, 2026-12-10: "dont invent the release workflow you have my config to take
  from"; "it does the publishing by default to npm registry"): templates
  `dev-config/github/.github/workflows/npm-registry/`.
