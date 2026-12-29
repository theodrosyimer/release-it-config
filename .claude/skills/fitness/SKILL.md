---
name: fitness
description: >-
  Run a project's fitness functions and read their failures: `fitness project check` gives one JSON
  verdict of every function fitness ships, each run wherever it applies, each failure a record with
  the characteristic at risk, the rule, the path, the problem, the fix and where to look.
  Trigger when a gate fails on fitness, when asked whether a project keeps its architecture,
  naming, security or observability rules, or before committing a change those rules cover.
metadata:
  version: '1.1.0'
---

# fitness

The fitness functions a project shares, run as one check. Every value comes from the project's
`fitness.config.json` or a flag; it never prompts.

### Run the project's checks

| Action                                                                                  | Reference                                       |
| --------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Run every function on the project and read the verdict, as JSON or as text              | [project-check.md](references/project-check.md) |
| Run one package, one context or one function while working, never taken for the verdict | [project-check.md](references/project-check.md) |

### Fix the listed failures

| Action                                                                                               | Reference                                     |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Read every failure the pending lists name, or those of a function, a folder or the files you changed | [pending-list.md](references/pending-list.md) |

### Read the schemas

| Action                                                              | Reference                                       |
| ------------------------------------------------------------------- | ----------------------------------------------- |
| Print the JSON Schema of the configuration and of a run that passes | [config-schema.md](references/config-schema.md) |

### Set a project up

| Action                                                                                           | Reference                                       |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Write or refresh a project's copy of the functions, its pending lists, this skill and its hook   | [project-setup.md](references/project-setup.md) |
| Set a project up from start to finish: what moves into fitness, what leaves, its gate, its tools | [project-setup.md](references/project-setup.md) |

### Keep the contract references generated

| Action                                                             | Reference                                                 |
| ------------------------------------------------------------------ | --------------------------------------------------------- |
| Write each package's contract reference from its recorded contract | [reference-generate.md](references/reference-generate.md) |
