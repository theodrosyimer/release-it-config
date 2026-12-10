# release-it-config — handoff

This file MUST contain only the facts the next session needs — what is uncommitted or running,
where things are, what waits on the owner, what is not proven, what the environment needs — and
it MUST NOT contain history, the goal, the steps, their order or design, or the owner's rulings,
which are `plan.md`'s and `AGENTS.md`'s.

## State

- Every commit of this repository is pushed; nothing runs.
- `@thyi/release-it-config` on npm: `0.2.0` (by hand), `0.3.0` to `1.0.2` (by CI through the
  trusted publisher, with SLSA provenance). `1.0.0` crashes in every project (no `packageManager`
  in its packed package.json); `1.0.1` is the first that runs. `1.0.2` was published at the end
  of this session and was not yet listed (npm's delay, `AGENTS.md`). Check with
  `npx --yes npm@latest view @thyi/release-it-config versions dist-tags --json --prefer-online`.
- `renovate-config` (`~/dev/projects/personal/renovate-setup`) runs on `1.0.1` (its `c7eb356`);
  Renovate will propose `1.0.2`. Its `AGENTS.md`, `README.md` and `docs/consumer-setup.md` hold
  the owner's uncommitted changes, left unstaged.
- The templates repository's `619a175` (the move of its release files here) is not pushed; beside
  it that repository holds uncommitted changes of its own (prettier, typescript-config).
- The Mac's LAN address stays in this public repository's history (before `d4b9d0e`).

## Waits on the owner

- For `contract-references.yml`: the GitHub App (`plan.md`, step 6), its `APP_CLIENT_ID` variable
  and `APP_PRIVATE_KEY` secret, and its commit email in the Renovate preset's `gitIgnoredAuthors`.

## Not proven

- A publish through the release workflow the setup writes, in another project: in
  `renovate-config` it ran once on a `build` commit and cut nothing (run 48503028848, `Publish`
  skipped).
- `pnpm install` in a project on pnpm 12 adds `'@thyi/release-it-config@<version>'` to
  `minimumReleaseAgeExclude` while that version is under a day old; `renovate-config` got
  `"@thyi/*"` instead (its D-15). Whether the setup should write that scope itself is not ruled.
- A real monorepo release (only a scratch probe: one version, one tag, `-r publish` skipping
  private packages).
- The VS Code layer (`targets/vscode-marketplace/`): no `vsce publish` has run through it.
- What `npm trust github` answers when a trusted publisher already exists. A project already
  opted in takes the `AlreadyOptedIn` path and runs no npm step; `pnpm release:first-publish`
  runs trust again.

## What the environment needs

- `pnpm` is aliased to npq-hero, an interactive install gate that cannot read the alias: add a
  dependency with `NPQ_PKG_MGR=pnpm npq-hero add -D <package> < /dev/null`. `command pnpm` only for
  read-only calls.
- An agent's `git push` asks the owner in the permission prompt; a force, delete, mirror or prune
  push is refused. `git pull` rebases (`pull.rebase=true`) and each rebased commit is signed again.
- Locally, Corepack's strict check makes release-it's `npm version` fail in a project with a
  `packageManager`: run it with `COREPACK_ENABLE_STRICT=0`.
- `@thyi/contract` runs from its source (`AGENTS.md`, "How the command line is built").
- The npm steps of `setup --target npm` and `publish` run only from a terminal (stdin and stdout
  both a TTY): the owner runs them, not an agent.

## Where the probes are

`/private/tmp/claude-501/s/060508087329/scratchpad/probe/`: `run.sh` (version source and tag
form), `bump.sh` (which commits cut a release), `cut.sh` (the publish gate), `extends.sh` and
`c12-load.mjs` (c12's `extends`), `end-to-end.sh` (the packed tarball and the built command in
scratch projects, then release-it; its package.json files need a `packageManager` to run again),
`monorepo.sh` (one version across a workspace). The scratchpad may be cleared.
