# release-it-config

The owner's shared release-it configuration, and the one-time setup that makes a project release
with it:

```sh
pnpm dlx @thyi/release-it-config setup                 # the GitHub release alone, or the VS Code Marketplace
pnpm dlx @thyi/release-it-config setup --target npm    # opts the project in to publishing to npm
```

Run at a project's root, it writes `.release-it.json` extending the shared configuration, the
release workflow from the owner's template, and release-it's scripts and development
dependencies. A release is cut only when a commit gives a consumer something new (`feat`, `fix`,
`perf`, `revert`, or a breaking change). Publishing to npm happens only for a project that opts in.

- What a project can do with it: [docs/contract-reference.md](docs/contract-reference.md)
- Why each setting is as it is: [docs/settings-by-kind-of-project.md](docs/settings-by-kind-of-project.md)
- A new npm package's first publish: [docs/npm-first-publish-and-trusted-publisher.md](docs/npm-first-publish-and-trusted-publisher.md)
- The work still open: [plan.md](plan.md)
