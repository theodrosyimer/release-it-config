/**
 * What every setup of a project refuses, a release's and a CI's alone: each writes nothing, and is a
 * fault the command line answers, its code, its problem and its fix.
 */

export class NoPackageJsonError {
  readonly _tag = 'NoPackageJsonError'
  readonly code = 'no-package-json'
  readonly problem = 'the folder has no package.json, which release-it releases from'
  readonly fix = 'run the setup at the root of a Node project'
}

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

export type ProjectSetupError =
  | NoPackageJsonError
  | MainWorkflowTakenError
  | MissingTestScriptsError
  | OutputOutsideDistError
  | TestConfigMissingError
