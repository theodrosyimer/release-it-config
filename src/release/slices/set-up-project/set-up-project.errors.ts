/** What `release-it-config setup` refuses: each refusal writes nothing. */

export class NoPackageJsonError {
  readonly _tag = 'NoPackageJsonError'
  readonly message =
    'no package.json: run the setup at the root of a Node project, which release-it releases from its package.json'
}

export class OtherReleaseConfigurationError {
  readonly _tag = 'OtherReleaseConfigurationError'
  readonly message: string

  constructor(place: string) {
    this.message = `${place} holds a release-it configuration, which release-it would merge with the .release-it.json the setup writes: move what it holds that the project needs into .release-it.json, remove it, then run the setup again`
  }
}

export class OtherRegistryError {
  readonly _tag = 'OtherRegistryError'
  readonly message: string

  constructor(registry: string) {
    this.message = `the npm target publishes to npm's public registry, but package.json's publishConfig.registry names ${registry}: remove it, or choose another target`
  }
}

export class TargetMissingError {
  readonly _tag = 'TargetMissingError'
  readonly message: string

  constructor(publishing: string) {
    this.message = `the project publishes to ${publishing} today, and a run with no --target makes the GitHub release alone, which would stop it: run the setup again with --target ${publishing} to keep publishing, or --target github-release to stop`
  }
}

export class PackageScopeError {
  readonly _tag = 'PackageScopeError'
  readonly message: string

  constructor(name: string, scopedName: string) {
    this.message = `GitHub Packages names a package after the account that owns its repository, and ${name} is not scoped to it: rename it ${scopedName}, then run the setup again`
  }
}

export class NoGithubRepositoryError {
  readonly _tag = 'NoGithubRepositoryError'
  readonly message =
    "GitHub Packages publishes from a GitHub repository, and the project's origin is none: set origin to its repository on github.com, then run the setup again"
}

export class NoPackageNameError {
  readonly _tag = 'NoPackageNameError'
  readonly message =
    'the npm target publishes the package by its package.json name, and package.json has none: add one, then run the setup again'
}

export class OtherPackageManagerError {
  readonly _tag = 'OtherPackageManagerError'
  readonly message: string

  constructor(packageManager: string) {
    this.message = `package.json's packageManager is ${packageManager}: the release workflow installs with pnpm, so move the project to pnpm, then run the setup again`
  }
}

export class VerdaccioTargetError {
  readonly _tag = 'VerdaccioTargetError'
  readonly message =
    "the release target is the owner's registry, Verdaccio on the Mac, which no runner reaches yet: GitHub's runners cannot reach the Mac, and the homelab runners do not exist; set this target up once they do"
}

export class MissingPackageScriptError {
  readonly _tag = 'MissingPackageScriptError'
  readonly message =
    'the VS Code extension has no `package` script: release-it runs it after the bump to build the .vsix it attaches and publishes; add one (`vsce package`), then run the setup again'
}

export class VersionBehindTagError {
  readonly _tag = 'VersionBehindTagError'
  readonly message: string

  constructor(version: string, tag: string) {
    this.message = `package.json says ${version} but the latest tag is ${tag}: release-it starts from package.json's version, so it would release a version below one already released; set package.json's version to the tag's, then run the setup again`
  }
}

export class NoCiWorkflowError {
  readonly _tag = 'NoCiWorkflowError'
  readonly message =
    "a CI workflow is required to add release-it to a project: the release runs only after the project's CI workflow passes on main, and no workflow in .github/workflows runs on push and on pull requests; add one, then run the setup again"
}

export class NothingToPublishError {
  readonly _tag = 'NothingToPublishError'
  readonly message =
    'the npm target publishes nothing here: package.json is private, and no workspace package is public; make the package, or one workspace package, public, or choose another target'
}

export class SeveralCiWorkflowsError {
  readonly _tag = 'SeveralCiWorkflowsError'
  readonly message: string

  constructor(names: Array<string>) {
    this.message = `several workflows run on push and on pull requests (${names.join(', ')}): name the one the release runs after with --after <workflow>`
  }
}

export class UnknownCiWorkflowError {
  readonly _tag = 'UnknownCiWorkflowError'
  readonly message: string

  constructor(name: string, names: Array<string>) {
    const known = names.length > 0 ? names.join(', ') : 'none'
    this.message = `--after names ${name}, which is no workflow of the project (its workflows: ${known})`
  }
}

/** A script the CI workflow runs that the project lacks, and the command that writes it. */
export type MissingScript = { name: string; setUpBy: string }

export class MissingTestScriptsError {
  readonly _tag = 'MissingTestScriptsError'
  readonly message: string

  constructor(missing: Array<MissingScript>) {
    const scripts = missing.map(({ name, setUpBy }) => `${name} (\`${setUpBy}\` writes it)`)
    this.message = `the CI workflow the setup writes runs scripts package.json does not have: ${scripts.join(', ')}; run each command, then run the setup again`
  }
}

export class TestConfigMissingError {
  readonly _tag = 'TestConfigMissingError'
  readonly message =
    "the CI workflow the setup writes runs @thyi/test-config's scripts, and the project does not install @thyi/test-config: run `pnpm dlx @thyi/test-config project setup`, then run the setup again"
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
  | NoCiWorkflowError
  | NothingToPublishError
  | SeveralCiWorkflowsError
  | UnknownCiWorkflowError
  | MissingTestScriptsError
  | TestConfigMissingError
