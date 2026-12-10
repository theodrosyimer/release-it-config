# release-it-config — handoff

This file MUST contain only the facts the next session needs — what is uncommitted or running,
where things are, what waits on the owner, what is not proven, what the environment needs — and
it MUST NOT contain history, the goal, the steps, their order or design, or the owner's rulings,
which are `plan.md`'s and `AGENTS.md`'s.

## State

- An agent's `git push` asks the owner in the permission prompt (claude-code `4b155750`); a force,
  delete, mirror or prune push is still refused.
- The owner pushed this repository up to `73ea562`, and webcapt, oxc-config, eslint-config,
  claude-code-schemas and claude-code whole (checked with `git fetch`, 2026-12-10). The templates
  repository's `619a175` (the move) is not pushed; beside it that repository holds uncommitted
  changes of its own (prettier, typescript-config).

## Waits on the owner

- `plan.md`, "Open": how this package is released.
- For `contract-references.yml`: the GitHub App, its `APP_CLIENT_ID` variable and
  `APP_PRIVATE_KEY` secret, and its commit email in the Renovate preset's `gitIgnoredAuthors`.

## Not proven

- A real first publish and `npm trust`: never run (each changes the owner's npm packages). What is
  measured: `pnpm whoami` answered `thyi`; npm 12 answered 401 with its own configuration and the
  account with `--userconfig ~/Library/Preferences/pnpm/auth.ini`; a dry run of
  `npm trust github` for `@thyi/renovate-config` and its `release.yml`, with that flag and
  `--allow-publish --dry-run`, was accepted, saying two-factor authentication is required; the
  adapter's `isPublished` answered true for `@thyi/renovate-config` and false for
  `@thyi/release-it-config`.
- What `npm trust github` answers when the trusted publisher already exists: the setup avoids a
  second run, but none was seen.
- The release workflow the setup writes has not run on GitHub.

## Where the probes are

`/private/tmp/claude-501/s/060508087329/scratchpad/probe/`: `run.sh` (version source and tag
form), `bump.sh` (which commits cut a release), `cut.sh` (the publish gate, run for real),
`extends.sh` and `c12-load.mjs` (c12's `extends`), `end-to-end.sh` (the packed tarball and the
built command in scratch projects, then release-it; its package.json files predate the pnpm 11
requirement, so they need a `packageManager` to run again). The scratchpad may be cleared.
