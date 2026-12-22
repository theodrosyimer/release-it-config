# mutation run

`pnpm exec test-config mutation run`, at the root of a package that mutates. The setup writes it as
`test:mutation`, with fast-check's seed pinned: `PBT_SEED=1 test-config mutation run`.

Runs the package's full mutation test in two passes, Stryker's output on standard error:

1. every mutant of `stryker.config.mjs`'s `mutate` list, with no type check;
2. the mutants the first pass left alive, each type-checked: one that does not compile is no
   survivor, since no test can kill it. With none alive, there is no second pass.

It leaves one report, `reports/mutation/mutation.json`, each mutant with its last verdict, and prints
on standard output, exit code 0:

```json
{ "mutants": 856, "typeChecked": 13, "report": "reports/mutation/mutation.json" }
```

- `mutants`: every mutant of the report, the static ones it ignores included.
- `typeChecked`: how many the second pass type-checked.

A failure prints `{ "error": { ... } }` on standard output and exits 1:

| `code`                | When                                                                                                            | What to do                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `mutants-alive`       | mutants that compile are alive; `failures` names each: its `path` (`src/parse.ts:2:3`), its change in `problem` | find the scenario no test holds, or remove the code nothing needs; never write a test for the mutant alone |
| `mutants-not-checked` | the second pass's report misses mutants the first left alive; `failures` names each                             | read what Stryker printed, then run it again                                                               |
| `mutation-run-failed` | Stryker stopped before it tested the mutants, as when a unit test already fails                                 | `pnpm test:unit`, then what Stryker printed                                                                |

It takes no word and no option: one is the `usage` fault, exit code 2.
`test:mutation:incremental` runs Stryker itself, in one pass, each mutant type-checked.
