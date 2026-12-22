/** What `release-it-config package publish` refuses, as a fault it answers: each asks nothing of npm. */
export class NoPackageJsonError {
  readonly _tag = 'NoPackageJsonError'
  readonly code = 'no-package-json'
  readonly problem = 'the folder has no package.json'
  readonly fix = 'run the command at the root of the package to publish'
}

export class NoPackageNameError {
  readonly _tag = 'NoPackageNameError'
  readonly code = 'no-package-name'
  readonly problem = 'package.json has no name, and npm publishes a package by its name'
  readonly fix = 'add a name to package.json, then run the command again'
}

export type PublishToNpmError = NoPackageJsonError | NoPackageNameError
