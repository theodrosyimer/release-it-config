# release-it-config

My shared release-it configuration, and the one-time setup that makes a project release with
it:

```sh
pnpm dlx @thyi/release-it-config setup                 # the GitHub release alone, or the VS Code Marketplace
pnpm dlx @thyi/release-it-config setup --target npm    # opts the project in to publishing to npm
pnpm dlx @thyi/release-it-config setup --target github-packages  # publishes a private tool to GitHub Packages
```

A project that publishes to npm publishes its first release by hand, from a terminal at the
release's tag, with `pnpm release:first-publish`, which the setup adds: it publishes the release
npm does not hold yet and adds the release workflow as the package's trusted publisher, each step
waiting for your two-factor approval. Every later release, the release workflow publishes. When
to run it, step by step:
[docs/npm-first-publish-and-trusted-publisher.md](docs/npm-first-publish-and-trusted-publisher.md),
"When to run it, step by step".

Run at a project's root, the setup writes `.release-it.json` extending the shared configuration, the
release workflow from my template, and release-it's scripts and development
dependencies. A release is cut only when a commit gives a consumer something new (`feat`, `fix`,
`perf`, `revert`, or a breaking change). Publishing happens only for a project that opts in, named with `--target` on every run: a run
with none refuses a project that publishes.
In a monorepo (`pnpm-workspace.yaml`) opted in to npm, every workspace package that is not private
publishes, at one version, the root's; a monorepo whose packages are all private makes one GitHub
release. The release runs only after the project's CI workflow passes on `main`: a single
package with none gets mine, `.github/workflows/main.yml`, whose steps run the scripts its own
`@thyi/test-config` and `@thyi/oxc-config` wrote (run `pnpm dlx @thyi/test-config project setup`
first); a monorepo needs its own.

- What a project can do with it: [docs/contract-reference.md](docs/contract-reference.md)
- Why each setting is as it is: [docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md)
- A new npm package's first publish: [docs/npm-first-publish-and-trusted-publisher.md](docs/npm-first-publish-and-trusted-publisher.md)
- The work still open: [plan.md](plan.md)
