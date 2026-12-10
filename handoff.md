# release-it-config — handoff

This file MUST contain only the facts the next session needs — what is uncommitted or running,
where things are, what waits on the owner, what is not proven, what the environment needs — and
it MUST NOT contain history, the goal, the steps, their order or design, or the owner's rulings,
which are `plan.md`'s and `AGENTS.md`'s.

## State

- An agent's `git push` asks the owner in the permission prompt (claude-code `4b155750`); a force,
  delete, mirror or prune push is still refused.
- `@thyi/release-it-config` is on npm: `0.2.0` published by hand, `0.3.0` by CI through the trusted
  publisher, with SLSA provenance (run `48487802608`, 2026-12-10). `0.1.0` and `0.1.1` were never
  published; `0.0.0-stage` was unpublished. Every commit is pushed.
- The templates repository's `619a175` (the move) is not pushed; beside it that repository holds
  uncommitted changes of its own (prettier, typescript-config).
- The Mac's LAN address stays in this public repository's history (before `d4b9d0e`).

## Waits on the owner

- For `contract-references.yml`: the GitHub App (`plan.md`, step 6), its `APP_CLIENT_ID` variable
  and `APP_PRIVATE_KEY` secret, and its commit email in the Renovate preset's `gitIgnoredAuthors`.

## Not proven

- What `npm trust github` answers when a trusted publisher already exists: the setup and
  `publish` run it again on a package npm holds; it was seen only creating one (2026-12-10).
- The release workflow the setup writes has run only here, not yet in another project.

## Where the probes are

`/private/tmp/claude-501/s/060508087329/scratchpad/probe/`: `run.sh` (version source and tag
form), `bump.sh` (which commits cut a release), `cut.sh` (the publish gate, run for real),
`extends.sh` and `c12-load.mjs` (c12's `extends`), `end-to-end.sh` (the packed tarball and the
built command in scratch projects, then release-it; its package.json files predate the pnpm 11
requirement, so they need a `packageManager` to run again). The scratchpad may be cleared.
