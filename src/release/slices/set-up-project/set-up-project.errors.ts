/**
 * What `release-it-config project setup` refuses: each refusal writes nothing, and is a fault the command
 * line answers, its code, its problem and its fix. What every setup refuses is in
 * `src/release/shared/project-setup.errors.ts`.
 */
import { VULNERABILITY_FIX_WORKFLOW_PATH } from '#/release/contracts/project-layout'
import type { ProjectSetupError } from '#/release/shared/project-setup.errors'

export class NoPackageJsonError {
  readonly _tag = 'NoPackageJsonError'
  readonly code = 'no-package-json'
  readonly problem = 'the folder has no package.json, which release-it releases from'
  readonly fix = 'run the setup at the root of a Node project'
}

/** A call no run can do: `usage`, as for any other call the command line cannot read. */
export class CiOnlyOptionError {
  readonly _tag = 'CiOnlyOptionError'
  readonly code = 'usage'
  readonly problem =
    '--allow-destructive goes with --ci-only: a run that releases the project replaces no file of its own'
  readonly fix =
    'run the setup again with --ci-only, or leave --allow-destructive out to release the project'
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

export class CiAloneError {
  readonly _tag = 'CiAloneError'
  readonly code = 'ci-alone'
  readonly problem =
    'the project has its CI alone today, and a run with neither --ci-only nor --target would start to release it'
  readonly fix =
    'run the setup again with --ci-only to keep its CI alone, or with --target <target> to release it'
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

export class UnknownCiWorkflowError {
  readonly _tag = 'UnknownCiWorkflowError'
  readonly code = 'ci-workflow-unknown'
  readonly problem: string
  readonly fix = 'name one of its workflows with --after <workflow>'

  constructor(name: string, names: Array<string>) {
    this.problem = `--after names ${name}, which is no workflow of the project (its workflows: ${names.length > 0 ? names.join(', ') : 'none'})`
  }
}

export class VulnerabilityFixTakenError {
  readonly _tag = 'VulnerabilityFixTakenError'
  readonly code = 'vulnerability-fix-taken'
  readonly problem = `the setup writes the daily vulnerability fix to ${VULNERABILITY_FIX_WORKFLOW_PATH}, where the project has a workflow of its own`
  readonly fix = 'rename the file, then run the setup again'
}

export type SetUpProjectError =
  | ProjectSetupError
  | VulnerabilityFixTakenError
  | NoPackageJsonError
  | CiOnlyOptionError
  | OtherReleaseConfigurationError
  | OtherRegistryError
  | TargetMissingError
  | CiAloneError
  | PackageScopeError
  | NoGithubRepositoryError
  | NoPackageNameError
  | VerdaccioTargetError
  | MissingPackageScriptError
  | VersionBehindTagError
  | NothingToPublishError
  | PrivateRefusedError
  | SeveralCiWorkflowsError
  | UnknownCiWorkflowError
