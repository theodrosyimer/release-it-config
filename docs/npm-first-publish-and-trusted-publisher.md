# A new npm package's first publish

My release workflow publishes every release to npm by itself, except the first one. I publish that
one by hand, once per package. This page is how. What the workflow does on every release is in [Why
each release setting is as it is](settings-by-kind-of-project.md), "Where a release can go".

## Why the first one is by hand

The workflow publishes without a token: npm trusts it because it is registered as the package's
"trusted publisher". npm only accepts that registration for a package it already holds
(npm/cli#8544). A new package is not there yet, so the workflow's publish step fails with a 404.

Only that step fails. The tag and the GitHub release are made before it.

## When to run it, step by step

`pnpm release:first-publish` does everything below in one command. The setup adds it to every
project that publishes to npm, as `release-it-config package publish --text`. In this repository it is `pnpm build
&& node dist/cli.js package publish --text`.

### A new package

1. At the project's root, set it up for npm:

   ```sh
   pnpm dlx @thyi/release-it-config project setup --target npm
   ```

2. Run `pnpm install`, commit what the setup wrote, and push.
3. Wait for the first release: the next `feat`, `fix`, `perf`, `revert` or breaking change on
   `main` makes one. Its `Publish` step fails. This is expected, and happens once.
4. Run `git pull`, to be on the release's commit, with nothing uncommitted.
5. From a terminal, publish that release:

   ```sh
   pnpm release:first-publish
   ```

   It signs me in if needed, builds, publishes, and registers `release.yml` as the trusted
   publisher. Then it removes `0.0.0-stage`, a placeholder npm makes. npm asks for a two-factor
   approval at each step.

From the next release on, the workflow publishes by itself.

When the project already has a release, and I run the setup from a terminal on that release's
commit, the setup does step 5 itself. Otherwise it says why it did not: `NotInTerminal`,
`NoGitHubRepository`, `NoReleaseYet` or `NotAtRelease`.

### A package npm already holds

When npm holds its latest release, I run `pnpm release:first-publish` once, from a terminal, anywhere
on `main`. It only registers the trusted publisher. The setup does the same on the run that opts the project in to npm.

### A release the workflow could not publish

When the workflow's `Publish` step fails, the release has its tag and its GitHub release, and npm
does not hold it. On that release's commit, with nothing uncommitted, I run `pnpm
release:first-publish` again: it publishes the release, then registers the trusted publisher. The
setup does the same with `--target npm`. Away from that commit, it publishes nothing and names the
tag to go to.

When `main` has moved past the release, I check its tag out, install, publish, and come back:

```sh
git switch --detach <tag>
pnpm install
pnpm release:first-publish
git switch main
```

### A monorepo

A monorepo is a project whose `pnpm-workspace.yaml` names at least one package, the copy of the fitness
functions left out. The steps are the same, at the root. What
changes:

- Every workspace package that is not private is published, at the root's version. The setup names
  them, and refuses `--target npm` when there is none. `.release-it.json` gives each one the root's
  version, and the workflow publishes them with `pnpm -r publish --access public`.
- The root's own `package.json` is private.
- A release is one tag and one changelog, with every `package.json` at the new version.
- `pnpm release:first-publish` publishes all the packages whose release npm does not hold in one go (`pnpm -r
  publish`), then registers the trusted publisher of each one and removes its `0.0.0-stage`. That is
  one approval per package.

When a package becomes public later, I run `pnpm release:first-publish` again.

## When something goes wrong

What the command can answer is listed in the
[contract reference](contract-reference.md), under `npmOutcomes`.

| What I see                                                                | What it means                                                      | What I do                                                                                   |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| "Nothing failed: npm takes some minutes to list a first publish" (exit 0) | The release is published and trusted, but npm does not list it yet | Run it again once `pnpm view <package> versions` lists the release, to remove `0.0.0-stage` |
| `E409`, "a trusted publisher configuration … already exists"              | An earlier run registered it                                       | Nothing: the command goes on                                                                |
| It stops and names a step (exit 1)                                        | That step failed                                                   | Fix what it says, wait until npm lists what was published, and run it again                 |

Running it again is safe once npm lists the release: a version npm shows is never published twice.
The placeholder is never removed while it is the only version npm lists.

## The same thing by hand

An agent cannot do these steps, because npm asks for my two-factor approval. Without a terminal,
publishing stops with `ERR_PNPM_OTP_NON_INTERACTIVE`, and `npm trust` with `EOTP` and a browser
link.

1. **Sign in**, with `pnpm login`. pnpm keeps the token in its own file,
   `~/Library/Preferences/pnpm/auth.ini`, not in `~/.npmrc`. So `pnpm whoami` works and `npm whoami`
   answers 401, unless npm is told where to look:
   `npm_config_userconfig=$HOME/Library/Preferences/pnpm/auth.ini`.
2. **Publish the release**, on its commit, with nothing uncommitted: `pnpm build`, then `pnpm
   publish --access public`. From the release's tag, on no branch, add `--no-git-checks`: pnpm refuses
   to publish from there otherwise. release-it already set the version in `package.json`.
3. **Register the trusted publisher**, one of two ways:
   - On npmjs.com: the package's Settings, Trusted Publisher, GitHub Actions. I fill in the user
     (`theodrosyimer`), the repository, and the workflow's file name alone: `release.yml`, with its
     extension; the file is in `.github/workflows/`. I allow `npm publish`, because the workflow
     runs `pnpm publish`, and leave the environment empty unless the workflow uses one. Every field
     is case-sensitive: a typo is the first cause of `ENEEDAUTH` ([npm's
     documentation](https://docs.npmjs.com/trusted-publishers), "For GitHub Actions").
   - From a terminal, with npm 12:

     ```sh
     npx --yes npm@latest trust github <package> --file release.yml --repository <owner>/<repository> --allow-publish --userconfig=$HOME/Library/Preferences/pnpm/auth.ini
     ```

     `--userconfig=<file>` gives npm pnpm's sign-in, and must be one word. With a space
     (`--userconfig <file>`), npm answers "Unknown positional argument" (`EUSAGE`). Older versions,
     such as npm 10.9.0, have no `trust` command.

## Good to know

- **npm is slow to show a first publish.** For some minutes it only lists `0.0.0-stage`. Then it
  lists the release, and `pnpm dlx` can still answer 404 for a few minutes more.
- **`0.0.0-stage` stays until it is removed.** npm makes it with the package, as a "Temporary
  package placeholder for staged publishing". By hand: `npm unpublish <package>@0.0.0-stage`, with
  the two-factor code.
- **The proof that it works is the next release.** Reading the registration back (`npm trust list`)
  asks for the two-factor code too.
- **A 404 from the workflow's `Publish` step is a refused sign-in, not a missing package.** The step
  runs with `--loglevel=debug`, and the line before the 404 gives npm's reason: `Skipped OIDC:
  ERR_PNPM_AUTH_TOKEN_EXCHANGE: …`. pnpm 12.27 and later print it at that level only. I checked with
  pnpm 12.11.2, 12.28.0 and 12.30.1 against a registry on my machine (2026-12-22): the reason is
  there when the sign-in is refused, and no token is in the log when it works.
- **It only works on GitHub's own runners.** npm does not trust self-hosted ones.

## How I measured this

On 2026-12-10, on the first publishes of `@thyi/renovate-config` and of this package:

- **The first publish fails in the workflow.** On `renovate-config`'s `v1.2.0` run, pnpm could not
  get a token ("Skipped OIDC: ERR_PNPM_AUTH_TOKEN_EXCHANGE … status code 404"), then the registry
  answered `404 Not Found`. The npm issue is quoted in oxc-config's release workflow.
- **npm is slow to show it.** Right after the publish, `pnpm view <package> versions dist-tags`
  listed only `0.0.0-stage`. Minutes later `1.3.0` was `latest`, and its tarball still answered 404
  to `pnpm dlx` for some minutes more.
- **npm makes the placeholder itself**, marked `"stub": true`. It appeared again with this package's
  first publish, 0.2.0. A dry run of its removal was accepted
  (`- @thyi/release-it-config@0.0.0-stage`, npm 12.2.3).
- **The `npm trust` flags** come from `npm trust github --help`, npm 12.2.3. The one-word
  `--userconfig` was found with `--dry-run`, after the other form failed this package's first
  publish. My Mac's npm was 10.9.0, which has no `trust`.
