# An npm package's first publish and its trusted publisher

This page holds the one-time steps a new npm package needs before its release workflow can
publish it, as measured on `@thyi/renovate-config` on 2026-12-10, and it holds nothing else: what
the workflow does on every release is
[settings-by-kind-of-project.md](settings-by-kind-of-project.md), "Where a release can go".

## Why there is a first time

The release workflow publishes through OIDC trusted publishing, and npm sets a trusted publisher
only for a package it already holds (npm/cli#8544, quoted in oxc-config's release workflow). The
first release of a new package therefore fails at the workflow's publish step: on
`renovate-config`'s `v1.2.0` run, pnpm's token exchange answered 404 ("Skipped OIDC:
ERR_PNPM_AUTH_TOKEN_EXCHANGE … status code 404"), then the registry `404 Not Found`. The release
itself, the tag and the GitHub release, is cut before that step.

## When to run it, step by step

`pnpm release:first-publish` runs the three steps below in order, from a terminal at the
project's root; the setup writes the script into every project it sets up for npm, as
`release-it-config publish` (this repository: `pnpm build && node dist/cli.js publish`). What it
answers is the contract reference's `npmOutcomes` ([contract-reference.md](contract-reference.md)).

**A package npm does not hold yet:**

1. `pnpm dlx @thyi/release-it-config setup --target npm` at the project's root. From a terminal
   it can already publish, when the project has a release and its tree is clean at that release's
   tag; else it says so (`NoReleaseYet`, `NotAtRelease`), and the next steps do it.
2. `pnpm install`, then commit what the setup wrote, and push.
3. CI runs, then the release workflow: on the next `feat`, `fix`, `perf`, `revert` or breaking
   change, it cuts the release (the tag, the release commit, the GitHub release), and its
   `Publish` step fails, as npm holds no such package yet. That failure is expected, once.
4. `git pull`: the release commit arrives, HEAD is at the release's tag, the tree is clean.
5. `pnpm release:first-publish`, from a terminal: it signs you in when you are not, builds and
   publishes that release, then adds `release.yml` as the trusted publisher, then unpublishes the
   placeholder `0.0.0-stage` when npm lists it (below, "What to expect"); approve npm's two-factor
   prompt at each step.
6. From the next release on, the release workflow publishes by itself.

**A package npm already holds** (one that published another way before): run
`pnpm release:first-publish` once, from a terminal, anywhere on `main`; it adds the trusted
publisher alone. The setup does the same on the run that opts the project in to npm.

**A monorepo** (a `pnpm-workspace.yaml`): every workspace package that is not private publishes,
at one version, the root's; the root's `package.json` is private, and the setup refuses
`--target npm` when no workspace package is public.

1. `pnpm dlx @thyi/release-it-config setup --target npm` at the monorepo's root. Its answer names
   the packages it publishes. `.release-it.json` gives each package the root's version after the
   bump; the release workflow publishes them with `pnpm -r publish --access public`.
2. `pnpm install`, commit what the setup wrote, and push.
3. CI runs, then the release workflow cuts the release: one tag, one changelog, every
   `package.json` at the new version in the release commit. Its `Publish` step fails, as npm holds
   none of the packages yet; once.
4. `git pull`: HEAD at the release's tag, the tree clean.
5. `pnpm release:first-publish`, from a terminal at the root: one `pnpm -r publish` publishes
   every package npm does not hold, then each package gets `release.yml` as its trusted publisher
   and loses its `0.0.0-stage`; approve npm's two-factor prompt at each step, once per package
   for the trusted publisher.
6. From the next release on, the release workflow publishes every package by itself.

A package that becomes public later needs its own trusted publisher: run
`pnpm release:first-publish` again; it publishes what npm does not hold, and adds the trusted
publishers again.

**When it says "Nothing failed: npm takes some minutes to list a first publish"** (exit code 0):
the release is published and trusted. Run it again once `pnpm view <package> versions` lists the
release, to remove `0.0.0-stage`; it never removes that placeholder while it is the only version
npm lists.

**When npm prints `E409`, "a trusted publisher configuration … already exists"**: an earlier run
added it; the command goes on to the placeholder.

**When it stops on a step** (exit code 3, the step named): fix what its output says, then run it
again. A package npm already shows is not published twice; npm can take minutes to show a first
publish (below, "What to expect"), so wait for `pnpm view <package> versions` to list it before
running it again.

## The steps, in order

Each needs the owner's npm account and its two-factor authentication, which an agent cannot
answer: a non-interactive publish stops with `ERR_PNPM_OTP_NON_INTERACTIVE`, and `npm trust`
with `EOTP` and a browser link.

1. **Sign in to npm.** `pnpm login` keeps the token in pnpm's own file,
   `~/Library/Preferences/pnpm/auth.ini`, never `~/.npmrc`: after it `pnpm whoami` answered the
   account and `npm whoami` 401. npm reads the same sign-in with
   `npm_config_userconfig=$HOME/Library/Preferences/pnpm/auth.ini`.
2. **Publish the latest release by hand**, from the project at its release commit, the tree
   clean: `pnpm build`, then `pnpm publish --access public`, with the two-factor code. The
   version is `package.json`'s, which release-it's npm plugin bumped with the tag.
3. **Add the release workflow as the package's trusted publisher**, either way:
   - on npmjs.com, the package's Settings, Trusted Publisher, GitHub Actions: organization or
     user `theodrosyimer`, the repository's name, the workflow file name alone
     (`release.yml`, its extension included, the file in `.github/workflows/`), no environment
     name unless the workflow uses one, and `npm publish` allowed, since the workflow runs
     `pnpm publish` (docs.npmjs.com/trusted-publishers, "For GitHub Actions": every field is
     case-sensitive, and a mismatch is the first cause of `ENEEDAUTH` it names);
   - or from the command line, npm 12's `npm trust` ("the command-line equivalent of managing
     trusted publisher configurations on the npm website"):
     `npx --yes npm@latest trust github <package> --file release.yml --repository <owner>/<repository> --allow-publish --userconfig=$HOME/Library/Preferences/pnpm/auth.ini`
     (flags from npm 12.2.3's `npm trust github --help`; the Mac's npm 10.9.0 has no `trust`).
     `--userconfig` gives it pnpm's sign-in, and only in its one-word form: with
     `--userconfig <file>`, `npm trust` answers "Unknown positional argument" (`EUSAGE`), measured on
     2026-12-10 with `--dry-run`, after it failed the first publish of this package.

From then on the release workflow publishes each release, needing nobody.

## What to expect after the first publish

- **npm takes a while to show it**: right after the publish, npm listed the package's only
  version as `0.0.0-stage`; minutes later `1.3.0` was `latest`
  (`pnpm view <package> versions dist-tags`), while its tarball still answered 404 to `pnpm dlx`
  for some minutes more.
- **`0.0.0-stage` stays until it is removed**: "Temporary package placeholder for staged
  publishing", `"stub": true`, a version npm made when the package came to exist (it appeared again
  with `@thyi/release-it-config`'s first publish, 0.2.0, on 2026-12-10). `pnpm release:first-publish`
  removes it as its last step, `npm unpublish <package>@0.0.0-stage` with the two-factor code; a
  dry run of that call was accepted (`- @thyi/release-it-config@0.0.0-stage`, npm 12.2.3). When npm
  lists it only later (npm takes a while to show a first publish), run the command again.
- **Reading the trusted publisher back needs the two-factor code too** (`npm trust list`,
  `EOTP`): the first release whose publish step succeeds is the proof.
- **GitHub-hosted runners only**: npm's trusted publishing does not take self-hosted runners.
