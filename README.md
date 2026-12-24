# release-it-config

I release all my libraries and command line tools the same way, with
[release-it](https://github.com/release-it/release-it). This package holds the configuration they
share, and the command that sets a project up with it, once.

## Set a project up

At the project's root:

```sh
pnpm dlx @thyi/release-it-config project setup
```

By default, a release is a GitHub release and nothing else. I name where the package is published,
on every run, so nothing gets published by surprise:

| Command                                  | What a release does                                           |
| ---------------------------------------- | ------------------------------------------------------------- |
| `project setup`                          | GitHub release; also the VS Code Marketplace for an extension |
| `project setup --target npm`             | GitHub release, and npm                                       |
| `project setup --target github-packages` | GitHub release, and GitHub Packages, for my private tools     |
| `project setup --target github-release`  | GitHub release alone, to stop publishing                      |
| `project setup --ci-only`                | No release: the project gets its CI alone                     |

The setup keeps `private` in `package.json` in line with that, for a single package:

- `--target npm` and `--target github-packages` remove it, since a registry takes no private package.
- `--target github-release` leaves it as it is, so a public package stays public. When it was published
  before, the setup says it can still be published by hand.
- `--target github-release --private` sets it to `true`.

In a monorepo, each package's `private` says whether it is published, so the setup never changes it.
The visibility of the GitHub repository is another matter: the setup never changes it either.

The setup writes:

- `.release-it.json`, which extends the configuration of this package;
- `.github/workflows/release.yml`, my release workflow;
- `.github/workflows/main.yml`, my CI workflow, when the project has none;
- `.github/workflows/vulnerability-fix.yml`, beside my CI workflow, which fixes vulnerable
  dependencies each day;
- the release scripts and release-it's development dependencies in `package.json`.

I can run it again at any time: it only writes what changed.

### A project I do not release, or no longer

`project setup --ci-only` gives it its CI and nothing of a release: `main.yml`,
`vulnerability-fix.yml`, and this package in `devDependencies`, which the daily fix runs. I run
`pnpm install` after it, since the CI installs from the lock file. As in a project I release, it moves an
older pnpm to its own, writes a missing `.nvmrc`, and makes the project's other workflows install with
`pnpm ci`.

When the project has a CI workflow of its own, or a `vulnerability-fix.yml` the setup did not write, the
setup writes nothing and names each one. On my yes, it replaces them, `--allow-destructive` given once
for each:

```sh
release-it-config project setup --ci-only --allow-destructive .github/workflows/check.yml
```

What that workflow checked and mine does not goes in the project's `check:own` script. A later run
needs `--ci-only` again, or `--target` to start releasing the project. `--allow-destructive` is refused
without `--ci-only`.

`--ci-only` also stops the releases of a project that had some. The setup first names `release.yml`,
every other workflow that runs a command that makes a release (`pnpm release`, `pnpm publish`,
`gh release create`…), and every part of the release the project added: a check or a setting in
`.release-it.json`, another release-it configuration, a release script it changed. On my yes to each, it
removes them with what it wrote itself: `.release-it.json`, the release scripts, release-it and its
changelog plugin. The changelog, the tags and what `package.json` says of the package stay. npm keeps
what was published.

## Before the setup

Releases run only after CI passes on `main`, so a project needs a CI workflow. When it has none, a
single package or a monorepo, I write mine. It runs the scripts these two setups add, so I run them
first:

```sh
pnpm dlx @thyi/oxc-config project setup
pnpm dlx @thyi/test-config project setup
```

In a monorepo, the same jobs run over every package. The packages are built once, tested on that
build, and each package with mutation tests gets a job of its own. When I add such a package, I run the
setup again.

A check only this project has goes in a script named `check:own`: my CI workflow runs it with the
others.

The build must write to `dist`, the one folder my CI workflow tests and the release publishes. The setup
refuses a package that builds anywhere else. It also refuses to overwrite a `main.yml` of the project's
own that is no CI workflow, or a `vulnerability-fix.yml` of its own.

## What happens on a push

1. CI checks, tests and builds the commit. A push of documents alone (`docs/`, `plan.md`,
   `handoff.md`, `AGENTS.md`) skips it, except for the documents a check reads or `files` publishes.
   When a check of the project's own reads another one, I name it in its `package.json`, as the plain
   path of a file or a folder, never a pattern:
   `"release-it-config": { "checkedDocuments": ["docs/guide.md", "docs/guides"] }`.
   A name there holds letters, digits, `.`, `_`, `@` and `-` alone: for a file whose name has a space
   or an accent, I name its folder. A `docs/` that holds a package is code, and always runs it; any
   other code I keep under `docs/`, I name there too. A package I publish with no `files` field
   publishes its documents, so they all run it. So does every push in a project that
   keeps a CI workflow of its own.
2. When it passes on `main`, the release workflow looks at the commits since the last release. A
   `feat`, `fix`, `perf`, `revert` or breaking change makes a new release; anything else makes none.
3. The new version gets its changelog, its tag and its GitHub release, then it is published. When the
   package ships skills (`skills/<name>/SKILL.md`), each one takes the new version too, in the same
   commit.

In a monorepo, every public package is published at the same version, the root's.

## Vulnerable dependencies

Renovate updates the dependencies my `package.json` names, and refreshes the lock file each night. It
does nothing for a vulnerable package deeper down, when no version my dependencies ask for is fixed.
Only a pnpm override reaches that one.

So each day, `vulnerability-fix.yml` runs `release-it-config vulnerability fix`:

1. It writes the overrides that fix what has a fix, and removes the ones it wrote that nothing needs
   any more. It never touches an override I wrote.
2. It runs CI on them, on a branch. When CI fails, it tries each package again, one by one.
3. It moves `main` to the ones that passed. When none does, `main` stays as it is and the run fails.

It leaves alone what my package brings to its users: an override stays in my repository, so they
would keep the vulnerable version. GitHub's alert stays open until the dependency itself is updated.

## The first publish to npm

npm lets a workflow publish only a package that already exists. So I publish the first release by
hand, from a terminal, at the release's tag:

```sh
pnpm release:first-publish
```

It publishes the release, then allows the release workflow to publish the next ones. When npm
refuses a later release to the workflow, the same command publishes it. npm asks for a two-factor
approval at each step. The whole process, step by step:
[A new npm package's first publish](docs/npm-first-publish-and-trusted-publisher.md).

## More

- [Everything the commands do](docs/contract-reference.md): options, answers, faults, files
- [Why each setting is as it is](docs/settings-by-kind-of-project.md)
