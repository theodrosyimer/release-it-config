# release-it-config — handoff

This file MUST contain only the facts the next session needs — what is uncommitted or running,
where things are, what waits on the owner, what is not proven, what the environment needs — and
it MUST NOT contain history, the goal, the steps, their order or design, or the owner's rulings,
which are `plan.md`'s and `AGENTS.md`'s.

## State

- Everything is committed; nothing is pushed past `c79f87d` (`origin/main`). A push runs
  `validate.yml`; there is no release workflow here yet, so it cuts no release.
- Four other repositories hold commits of 2026-12-10 not pushed: webcapt (`4e96ce0`,
  `81399cd`), oxc-config (`8d0fe09`), eslint-config (`7c99c59`), claude-code-schemas (`76e765c`).
  In oxc-config, eslint-config and webcapt a push to `main` cuts a release; each also holds an
  uncommitted `.nvmrc` change that is not this work's.
- The templates repository holds `619a175` (the move), not pushed, beside uncommitted changes of
  its own (prettier, typescript-config).

## Waits on the owner

- `plan.md`, "Open": how this package is released.
- For `contract-references.yml`: the GitHub App, its `APP_CLIENT_ID` variable and
  `APP_PRIVATE_KEY` secret, and its commit email in the Renovate preset's `gitIgnoredAuthors`.

## Not proven

- The npm steps against the real registry: `PnpmNpmRegistry` (`pnpm view`, `pnpm publish`,
  `npx npm@latest trust github`) runs only from a terminal and was never run; the scenarios fake
  it. `pnpm view` of a package npm does not hold answered `ERR_PNPM_FETCH_404 … Not Found - 404`
  on standard error, exit 1 (pnpm 12.11.2), which the adapter reads as "not held".
- What `npm trust github` answers when the trusted publisher already exists: the setup avoids
  running it twice (a later run does nothing on npm), but a manual second run was never seen.
- The release workflow the setup writes has not run on GitHub; its YAML is the template's
  (byte-identical for the npm target but the CI workflow's name, a scenario holds it).

## Where the probes are

`/private/tmp/claude-501/s/060508087329/scratchpad/probe/`: `run.sh` (version source and tag
form), `bump.sh` (which commits cut a release), `cut.sh` (the publish gate, run for real),
`extends.sh` and `c12-load.mjs` (c12's `extends`), `end-to-end.sh` (the packed tarball and the
built command in scratch projects, then release-it). The scratchpad may be cleared.
