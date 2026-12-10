# release-it-config — handoff

This file MUST contain only the facts the next session needs — what is uncommitted or running,
where things are, what waits on the owner, what is not proven, what the environment needs — and
it MUST NOT contain history, the goal, the steps, their order or design, or the owner's rulings,
which are `plan.md`'s and `AGENTS.md`'s.

## State

- An agent's `git push` asks the owner in the permission prompt (claude-code `4b155750`); a force,
  delete, mirror or prune push is still refused.
- The repository is public. Its first release ran on 2026-12-10: tag `0.1.0`, release commit
  `05f7a8d`, GitHub release; its `Publish` step failed, as npm holds no `@thyi/release-it-config`
  yet (run `48484664630`).
- `0.1.1` was cut the same way (release commit `6f6ae10`, `Publish` failed, run `48485327214`).
  `3804e96` (`release-it-config publish`) cuts the next release once pushed; that release is the
  first the owner publishes.
- The templates repository's `619a175` (the move) is not pushed; beside it that repository holds
  uncommitted changes of its own (prettier, typescript-config).
- The Mac's LAN address stays in this public repository's history (`release-targets.ts` and
  `docs/settings-by-kind-of-project.md` before `d4b9d0e`).

## Waits on the owner

- The first publish and its trusted publisher: `pnpm release:first-publish` from a terminal in
  this repository at the release's tag (`plan.md`, step 3, item 3).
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
