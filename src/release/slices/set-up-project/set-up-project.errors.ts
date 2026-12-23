/**
 * What `release-it-config project setup` refuses: each refusal writes nothing, and is a fault the command
 * line answers, its code, its problem and its fix.
 */

export class NoPackageJsonError {
  readonly _tag = 'NoPackageJsonError'
  readonly code = 'no-package-json'
  readonly problem = 'the folder has no package.json, which release-it releases from'
  readonly fix = 'run the setup at the root of a Node project'
}

export class OtherReleaseConfigurationError {
  readonly _tag = 'OtherReleaseConfigurationError'
  readonly code = 'other-release-configuration'
  readonly problem: string
  readonly fix =
    'move what the project needs of it into .release-it.json, remove it, then run the setup again'

  constructor(place: string) {
    this.problem = `${place} holds a release-it configuration, which release-it would merge with the .release-it.json the setup writes`
  }
}

export class OtherRegistryError {
  readonly _tag = 'OtherRegistryError'
  readonly code = 'other-registry'
  readonly problem: string
  readonly fix = 'remove publishConfig.registry, or choose another target'

  constructor(registry: string) {
    this.problem = `the npm target publishes to npm's public registry, but package.json's publishConfig.registry names ${registry}`
  }
}

export class TargetMissingError {
  readonly _tag = 'TargetMissingError'
  readonly code = 'target-missing'
  readonly problem: string
  readonly fix: string

  constructor(publishing: string) {
    this.problem = `the project publishes to ${publishing} today, and a run with no --target makes the GitHub release alone, which would stop it`
    this.fix = `run the setup again with --target ${publishing} to keep publishing, or --target github-release to stop`
  }
}

export class PackageScopeError {
  readonly _tag = 'PackageScopeError'
  readonly code = 'package-scope'
  readonly problem: string
  readonly fix: string

  constructor(name: string, scopedName: string) {
    this.problem = `GitHub Packages names a package after the account that owns its repository, and ${name} is not scoped to it`
    this.fix = `rename it ${scopedName}, then run the setup again`
  }
}

export class NoGithubRepositoryError {
  readonly _tag = 'NoGithubRepositoryError'
  readonly code = 'no-github-repository'
  readonly problem =
    "GitHub Packages publishes from a GitHub repository, and the project's origin is none"
  readonly fix = 'set origin to its repository on github.com, then run the setup again'
}

export class NoPackageNameError {
  readonly _tag = 'NoPackageNameError'
  readonly code = 'no-package-name'
  readonly problem =
    'the npm target publishes the package by its package.json name, and package.json has none'
  readonly fix = 'add a name to package.json, then run the setup again'
}

export class OtherPackageManagerError {
  readonly _tag = 'OtherPackageManagerError'
  readonly code = 'other-package-manager'
  readonly problem: string
  readonly fix = 'move the project to pnpm, then run the setup again'

  constructor(packageManager: string) {
    this.problem = `package.json's packageManager is ${packageManager}, and the release workflow installs with pnpm`
  }
}

export class VerdaccioTargetError {
  readonly _tag = 'VerdaccioTargetError'
  readonly code = 'verdaccio-unreachable'
  readonly problem =
    "no runner reaches the registry on my Mac yet, Verdaccio: GitHub's cannot, and my homelab has none"
  readonly fix = 'choose another target until a runner reaches it'
}

export class MissingPackageScriptError {
  readonly _tag = 'MissingPackageScriptError'
  readonly code = 'package-script-missing'
  readonly problem =
    'the VS Code extension has no `package` script, which release-it runs after the bump to build the .vsix it attaches and publishes'
  readonly fix = 'add a `package` script (`vsce package`), then run the setup again'
}

export class VersionBehindTagError {
  readonly _tag = 'VersionBehindTagError'
  readonly code = 'version-behind-tag'
  readonly problem: string
  readonly fix = "set package.json's version to the tag's, then run the setup again"

  constructor(version: string, tag: string) {
    this.problem = `package.json says ${version} but the latest tag is ${tag}: release-it starts from package.json's version, so it would release a version below one already released`
  }
}

export class NothingToPublishError {
  readonly _tag = 'NothingToPublishError'
  readonly code = 'nothing-to-publish'
  readonly problem: string
  readonly fix = 'make one workspace package public, or choose another target'

  constructor(target: string) {
    this.problem = `the ${target} target publishes nothing here: package.json is private, and no workspace package is public`
  }
}

export class PrivateRefusedError {
  readonly _tag = 'PrivateRefusedError'
  readonly code = 'private-refused'
  readonly problem: string
  readonly fix: string

  constructor({ problem, fix }: { problem: string; fix: string }) {
    this.problem = problem
    this.fix = fix
  }
}

export class SeveralCiWorkflowsError {
  readonly _tag = 'SeveralCiWorkflowsError'
  readonly code = 'several-ci-workflows'
  readonly problem: string
  readonly fix = 'name the one the release runs after with --after <workflow>'

  constructor(names: Array<string>) {
    this.problem = `several workflows run on push and on pull requests (${names.join(', ')})`
  }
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

export class UnknownCiWorkflowError {
  readonly _tag = 'UnknownCiWorkflowError'
  readonly code = 'ci-workflow-unknown'
  readonly problem: string
  readonly fix = 'name one of its workflows with --after <workflow>'

  constructor(name: string, names: Array<string>) {
    this.problem = `--after names ${name}, which is no workflow of the project (its workflows: ${names.length > 0 ? names.join(', ') : 'none'})`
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

export type SetUpProjectError =
  | NoPackageJsonError
  | OtherReleaseConfigurationError
  | OtherRegistryError
  | TargetMissingError
  | PackageScopeError
  | NoGithubRepositoryError
  | NoPackageNameError
  | OtherPackageManagerError
  | VerdaccioTargetError
  | MissingPackageScriptError
  | VersionBehindTagError
  | NothingToPublishError
  | PrivateRefusedError
  | SeveralCiWorkflowsError
  | CheckedDocumentInvalidError
  | MainWorkflowTakenError
  | UnknownCiWorkflowError
  | MissingTestScriptsError
  | TestConfigMissingError
  | OutputOutsideDistError
