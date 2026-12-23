# config schema

`node <fitness>/src/runner/command-line/command-line.cli.ts config schema [--text]`

Prints `{ "configuration", "runResult" }`, two JSON Schemas, exit status 0:

- **`configuration`**: the fields of `fitness.config.json`, each with its description. A field with a
  default may be left out; `frontend` alone is required.
- **`runResult`**: what `project check` prints when it passes ([project-check.md](project-check.md)),
  and the shape of each failure and notice, the same in the error `fitness-broken`.
  - `failures`, `notices` and `passed` are required.
  - Each failure's `characteristic` is one of the fixed set: the characteristics and
    subcharacteristics of ISO/IEC 25010:2023, written `<characteristic>.<subcharacteristic>`, and
    `requirements.traceability`, the five `delivery` values, `compliance.licence` and
    `agent.discoverability` (`CHARACTERISTICS`, `src/runner/check/check.ts`); its `alsoAtRisk`, a
    list of the same values, and its `fix` may be absent.

Each field carries its description, the same text the code's schema holds
(`src/runner/fitness-config/fitness-config.ts`, `src/runner/check/check.ts`,
`src/runner/run-checks/run-checks.ts`). `--text` prints the same, indented.
