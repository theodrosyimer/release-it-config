---
name: test-config
description: >-
  Configure and check a project's test setup with the `test-config` command line: print the
  configuration's JSON Schema, check the settings in force, write the configuration file, time
  verify:edit or verify:pre-commit against its timing budget, run a package's full mutation test, or
  fix and lint the files the work tree changed. Every answer is JSON; every fault names its fix. Trigger when a project's
  test-config configuration is written, changed or doubted (which browsers its React DOM component
  tests run in, its timing budgets), when verify:edit or verify:pre-commit fails with over-budget,
  when test:mutation fails or names a mutant alive,
  when verify:edit's fixes or its lint of the changed files need running or explaining, or when a
  test-config command answers a fault.
metadata:
  version: '1.1.0'
---

# test-config

The owner's test setup, from its command line, run at a project's root:
`pnpm exec test-config <noun> <verb>`. Every value comes from the project's configuration or a
flag; it never prompts.

### Set a project's tests up

| Action                                                                     | Reference                                       |
| -------------------------------------------------------------------------- | ----------------------------------------------- |
| Write every config, script and gate the project's tests need, then install | [project-setup.md](references/project-setup.md) |

### Read and check the configuration

| Action                                                                   | Reference                                       |
| ------------------------------------------------------------------------ | ----------------------------------------------- |
| Print the JSON Schema of the configuration, each setting described       | [config-schema.md](references/config-schema.md) |
| Print the settings in force, or the fault that refuses the configuration | [config-check.md](references/config-check.md)   |

### Write the configuration

| Action                                                                | Reference                                   |
| --------------------------------------------------------------------- | ------------------------------------------- |
| Write `test-config.config.json` at the preset's values, or replace it | [config-init.md](references/config-init.md) |

### Time the local gates

| Action                                                                     | Reference                               |
| -------------------------------------------------------------------------- | --------------------------------------- |
| Run `verify:edit` or `verify:pre-commit`'s steps, timed against its budget | [gate-time.md](references/gate-time.md) |

### Run the full mutation test

| Action                                                                             | Reference                                     |
| ---------------------------------------------------------------------------------- | --------------------------------------------- |
| Run a package's full mutation test in two passes, and read which mutants are alive | [mutation-run.md](references/mutation-run.md) |

### Fix and check what the edit changed

| Action                                                                   | Reference                                     |
| ------------------------------------------------------------------------ | --------------------------------------------- |
| Run `lint`, then `format`, over the files git says the work tree changed | [changes-fix.md](references/changes-fix.md)   |
| Run `lint:check` over the changed files and the files importing them     | [changes-lint.md](references/changes-lint.md) |
