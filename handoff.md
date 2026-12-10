# release-it-config — handoff

This file MUST contain only the facts the next session needs — what is uncommitted or running,
where things are, what waits on the owner, what is not proven, what the environment needs — and
it MUST NOT contain history, the goal, the steps, their order or design, or the owner's rulings,
which are `plan.md`'s and `AGENTS.md`'s.

## State

- Every commit of this repository is pushed; nothing runs.
- `@thyi/release-it-config` on npm: `0.2.0` (by hand), `0.3.0` to `1.0.4` (by CI through the
  trusted publisher, with SLSA provenance), `1.0.5` (the hook leaving out a step spelled
  `--write` or `--fix`, which no project ran), and `1.0.6` once CI releases `23f9db0` (the hook
  keeping every CI check and refusing a commit one rewrote, naming it). `1.0.0` crashes in every project
  (no `packageManager` in its packed package.json). Check with
  `npx --yes npm@latest view @thyi/release-it-config versions dist-tags --json --prefer-online`.
- Set up, each released by its new workflow once on a `build` commit that cut nothing (`Publish`
  skipped): `renovate-config` (`~/dev/projects/personal/renovate-setup`, on `1.0.1`),
  `oxc-config` (`ac10bf0`, `1.0.4`), `eslint-config` (`9d16bc8`, `1.0.4`, its CI and hook on a new
  `format:check`). Renovate will propose the newer versions.
- Left unstaged, the owner's: `renovate-config`'s `AGENTS.md`, `README.md` and
  `docs/consumer-setup.md`; `oxc-config`'s and `eslint-config`'s `.nvmrc` (to 26.15.0, which the
  fnm shims need: a clone at their committed 24.21.0 or 26.13.1 runs no `pnpm` at all).
- The templates repository's `619a175` (the move of its release files here) is not pushed; beside
  it that repository holds uncommitted changes of its own (prettier, typescript-config).
- The Mac's LAN address stays in this public repository's history (before `d4b9d0e`).

## Waits on the owner

- For `contract-references.yml`: the GitHub App (`plan.md`, step 6), its `APP_CLIENT_ID` variable
  and `APP_PRIVATE_KEY` secret, and its commit email in the Renovate preset's `gitIgnoredAuthors`.

## Not proven

- A publish through the release workflow the setup writes, in another project: in
  `renovate-config`, `oxc-config` and `eslint-config` it has run only on `build` commits.
- Running the setup again in `eslint-config`: it would write the workflows in the template's
  double quotes, which its Prettier check refuses until they are formatted again.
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
