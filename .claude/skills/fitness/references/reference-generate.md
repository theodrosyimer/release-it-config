# reference generate

`node <fitness>/src/runner/command-line/command-line.cli.ts reference generate [--root <folder>] [--staged] [--text]`,
in a set-up project `pnpm fitness reference generate`

Writes the contract reference of every package that records its contract
(`src/architecture/public-contract.schema.json`): the page its record generates, at
`docs/contract-reference.md` in the package (`rules/package-contract-and-its-reference.md`). The
page is never edited by hand: change the contract, record it, then run this.

| Option            | Gives                                                                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `--root <folder>` | The project's root; the folder the call starts in when it is not given                                                                   |
| `--staged`        | The pre-commit hook's form: it writes only when the staged change touches a record, a page or `packages/fitness`, then stages every page |

It prints the pages it changed, exit status 0:

```json
{ "written": ["infra/orchestrator/docs/contract-reference.md"] }
```

`fitness project check` fails on a page that is not what its record generates
(`requirements/traceability/contract-reference/page-not-generated`), and on a project whose packages record no
contract (`requirements/traceability/contract-reference/no-record-read`).
