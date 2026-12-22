# gate time

`pnpm exec test-config gate time <edit|pre-commit>`, at the project's root. The setup writes it as
each gate's script ([project-setup.md](project-setup.md)): `pnpm verify:edit` runs
`test-config gate time edit` and `pnpm verify:pre-commit`, the pre-commit hook's line,
`test-config gate time pre-commit`.

Holds `verify:edit` to the verify:edit timing budget, or `verify:pre-commit` to the pre-commit timing
budget. Runs its steps, `pnpm run verify:<edit|pre-commit>:run`, their output on standard error, and times the
run. It records the run's seconds in `~/.atelier/<project>/gate-times.json`, outside the repository
(`<project>`: the root `package.json`'s name without its scope), keeping each gate's last 5 runs,
then prints on standard output:

```json
{ "gate": "edit", "seconds": 1, "budgetSeconds": 2, "notices": [] }
```

- `budgetSeconds`: the configuration's `budgets.edit` or `budgets.preCommit`
  ([config-schema.md](config-schema.md)), or else the contract's `BUDGETS`: 2 for `edit`, 120 for
  `pre-commit`.
- `notices`: `{ "rule": "gate/over-budget", "path": ".", "message": "verify:edit took 3 s, over the verify:edit timing budget of 2 s" }`
  when this one run is over the timing budget. One slow run never fails it.
- `notices` also holds `gate/times-restarted` when `gate-times.json` was not readable (a write cut
  short): its runs are gone and this run starts a new history. Nothing to do.
- `seconds` and the record keep the seconds in full (`3.3202443749999997`); a notice's `message` and
  the `over-budget` problem show them with at most two decimals, a whole number with none (`verify:edit took 3.32 s, …`).
- The exit code is the steps' own: 0 when they passed, 1 when they failed, the run recorded either
  way. Steps that failed over the timing budget print this answer, its overrun a notice, and exits 1.

A refusal prints `{ "error": { ... } }` on standard error and exits 1:

| `code`                  | When                                                                                      | What to do                                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `over-budget`           | the steps passed, 5 runs are recorded and their median is over the timing budget          | make the slowest step faster, or ask the owner to raise the timing budget it names; never `--no-verify` |
| `script-missing`        | `package.json` has no `verify:<gate>:run`: it runs nothing and records nothing            | its `fix`: `test-config project setup`                                                                  |
| `configuration-invalid` | the configuration is refused, as `config check` says ([config-check.md](config-check.md)) | as `config check` says                                                                                  |
| `package-json-missing`  | the folder holds no `package.json`                                                        | run it at the project's root                                                                            |

No timing budget, an unknown one, an unknown option or a word after it is the `usage` fault, exit
code 2, its `fix` naming `test-config gate time edit` and `test-config gate time pre-commit`, or the
command's form.
