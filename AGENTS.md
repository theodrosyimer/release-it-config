# AGENTS.md

This file MUST contain what is always true in this package — every ruling the code and the
work follow, and how to do what every session does — and it MUST NOT contain the work not done
yet, what a session leaves for the next, or history: the repository's `PLAN.md` and `HANDOFF.md`.

`@thyi/release-it-config`: the release-it configuration every project of the owner's extends, and the
commands a set-up project runs by itself, `release-it-config skill stamp` and `release-it-config
vulnerability fix`. The setup that writes it into a project, its rulings and its tests are
`@thyi/release-it-config-setup`'s.

## Always true

- **What a project runs by itself is here, what I run once is the setup's** (2026-12-29): a project
  installs this package, never the setup.
- **Its commands' blueprint is `src/release/prd.json`**, their words `src/release/contracts/command-line.ts`.
- **It holds its own copy of the few general files its commands use** (the project's files, the pnpm
  workspace, the formatter, git's environment): it imports nothing of the setup, and its contract shows no
  adapter.
- **A change to `.release-it.json` is tested by the setup's package**: run `pnpm test:integration` there. Its
  scenarios release real scratch projects with it, and compare its commit types with oxc-config's
  commitlint preset.
- **Its `after:bump` hook runs `release-it-config skill stamp`**, its own command. Keep the bare name there:
  `pnpm release` puts `node_modules/.bin` on the path.
- **pnpm alone writes a release's version** (`before:bump`), with no npm and no code of mine: a project
  that names pnpm, as `pnpm init` does, refuses npm.
- **Never run the setup in this package's folder.** It would replace the shared `.release-it.json` with
  one extending it.
- **Why each setting is as it is**: read [docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md)
  before changing one.
