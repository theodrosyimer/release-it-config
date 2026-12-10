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

## One command runs them

`pnpm release:first-publish`, from a terminal at the project's root, runs the three steps below
in order; the setup writes the script into every project it sets up for npm, as
`release-it-config publish` (this repository: `pnpm build && node dist/cli.js publish`). For a
package npm does not hold, run it once `git pull` has brought the release commit: HEAD at the
release's tag, the tree clean. For a package npm holds, it adds the trusted publisher alone. What
it answers is the contract reference's `npmOutcomes` ([contract-reference.md](contract-reference.md)).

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
- **`0.0.0-stage` stays**: "Temporary package placeholder for staged publishing", `"stub": true`,
  a version npm made when the package came to exist. Removing it is
  `npm unpublish <package>@0.0.0-stage`, with the two-factor code.
- **Reading the trusted publisher back needs the two-factor code too** (`npm trust list`,
  `EOTP`): the first release whose publish step succeeds is the proof.
- **GitHub-hosted runners only**: npm's trusted publishing does not take self-hosted runners.
