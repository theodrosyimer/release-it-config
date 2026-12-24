/**
 * What every setup of a project refuses, a release's and a CI's alone: each writes nothing, and is a
 * fault the command line answers, its code, its problem and its fix.
 */

export class MainWorkflowTakenError {
  readonly _tag = 'MainWorkflowTakenError'
  readonly code = 'main-workflow-taken'
  readonly problem: string
  readonly fix =
    'rename the file, or make it run on push and on pull requests, then run the setup again'

  constructor(name: string) {
    this.problem = `the setup writes the CI workflow to .github/workflows/main.yml, where the project has a workflow of its own that is no CI: ${name}`
  }
}

/** A script the CI workflow runs that the project lacks, and the command that writes it. */
export type MissingScript = { name: string; setUpBy: string }

export class MissingTestScriptsError {
  readonly _tag = 'MissingTestScriptsError'
  readonly code = 'script-missing'
  readonly problem: string
  readonly fix: string

  constructor(missing: Array<MissingScript>) {
    const commands = [...new Set(missing.map(({ setUpBy }) => `\`${setUpBy}\``))]
    this.problem = `the CI workflow the setup writes runs scripts package.json does not have: ${missing.map(({ name }) => name).join(', ')}`
    this.fix = `run ${commands.join(', then ')}, which write them, then run the setup again`
  }
}

export class OutputOutsideDistError {
  readonly _tag = 'OutputOutsideDistError'
  readonly code = 'output-outside-dist'
  readonly problem: string
  readonly fix =
    'make the build write to dist, and name its files there in package.json, then run the setup again'

  constructor(entryPoint: string) {
    this.problem = `package.json names ${entryPoint}, which the build writes outside dist: dist is the one folder the CI workflow the setup writes tests, and the release publishes`
  }
}

export class TestConfigMissingError {
  readonly _tag = 'TestConfigMissingError'
  readonly code = 'test-config-missing'
  readonly problem =
    "the CI workflow the setup writes runs @thyi/test-config's scripts, and the project does not install @thyi/test-config"
  readonly fix = 'run `pnpm dlx @thyi/test-config project setup`, then run the setup again'
}

export class CheckedDocumentInvalidError {
  readonly _tag = 'CheckedDocumentInvalidError'
  readonly code = 'checked-document-invalid'
  readonly problem: string
  readonly fix =
    "name the file or the folder itself, from the project's root, with letters, digits, `.`, `_`, `@` and `-` alone: a folder covers all it holds, and names a file whose own name has a space or an accent; then run the setup again"

  constructor(entry: string) {
    this.problem = `package.json's release-it-config.checkedDocuments names ${JSON.stringify(entry)}, which is no plain path: GitHub and git read a pattern differently, so the CI and the release would disagree on it`
  }
}

export class OtherPackageManagerError {
  readonly _tag = 'OtherPackageManagerError'
  readonly code = 'other-package-manager'
  readonly problem: string
  readonly fix = 'move the project to pnpm, then run the setup again'

  constructor(packageManager: string) {
    this.problem = `package.json's packageManager is ${packageManager}, and the workflows the setup writes install with pnpm`
  }
}

export type ProjectSetupError =
  | MainWorkflowTakenError
  | MissingTestScriptsError
  | OutputOutsideDistError
  | TestConfigMissingError
  | CheckedDocumentInvalidError
  | OtherPackageManagerError
