# release-it-config

The [release-it](https://github.com/release-it/release-it) configuration every project of mine extends,
`.release-it.json`, with the VS Code Marketplace's layer over it in `targets/`; and the two commands a
project then runs by itself, `release-it-config`.

`@thyi/release-it-config-setup` sets a project up with it, once,
from the project's root:

```sh
pnpm dlx @thyi/release-it-config-setup project setup
```

The project's own `.release-it.json` then extends the installed package:

```json
{ "extends": "./node_modules/@thyi/release-it-config" }
```

| Command                               | Who runs it                                                                               |
| ------------------------------------- | ----------------------------------------------------------------------------------------- |
| `release-it-config skill stamp`       | the configuration, at each release: the skills a package ships take the release's version |
| `release-it-config vulnerability fix` | the workflow `vulnerability-fix.yml`, each day: it overrides what Renovate cannot fix     |

[Everything the commands do](docs/contract-reference.md): options, answers, faults, files.

[Why each setting is as it is](docs/settings-by-kind-of-project.md).
