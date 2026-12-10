# release-it-config — handoff

This file MUST contain only the facts the next session needs — what is uncommitted or running,
where things are, what waits on the owner, what is not proven, what the environment needs — and
it MUST NOT contain history, the goal, the steps, their order or design, or the owner's rulings,
which are `plan.md`'s and `AGENTS.md`'s.

## State

- Everything is committed here. An agent's `git push` now asks the owner in the permission prompt
  (claude-code `4b155750`); a force, delete, mirror or prune push is still refused.
- Not pushed, here: every commit after `c79f87d` (`origin/main`). A push runs `validate.yml`;
  there is no release workflow here yet, so it cuts no release.
- Not pushed, elsewhere: webcapt (`4e96ce0`, `81399cd`), oxc-config (`8d0fe09`), eslint-config
  (`7c99c59`), claude-code-schemas (`76e765c`), templates (`619a175`), claude-code (`4b155750`).
  A push to `main` cuts a release in oxc-config, eslint-config and webcapt (their copies still
  bump on every commit type) and in claude-code-schemas (its release runs on every push). Each of
  the four also holds an uncommitted `.nvmrc` change that is not this work's.

## Waits on the owner

- `plan.md`, "Open": how this package is released.
- For `contract-references.yml`: the GitHub App, its `APP_CLIENT_ID` variable and
  `APP_PRIVATE_KEY` secret, and its commit email in the Renovate preset's `gitIgnoredAuthors`.

## Not proven

- A real first publish and `npm trust`: never run (each changes the owner's npm packages). What is
  measured: `pnpm whoami` answered `thyi`; npm 12 answered 401 with its own configuration and the
  account with `--userconfig ~/Library/Preferences/pnpm/auth.ini`; `npm trust github
@thyi/renovate-config --file release.yml --repository theodrosyimer/renovate-config
--allow-publish --dry-run` with that flag was accepted, saying two-factor authentication is
  required; the adapter's `isPublished` answered true for `@thyi/renovate-config` and false for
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
