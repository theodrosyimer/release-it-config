/** What `release-it-config publish` refuses: each refusal asks nothing of npm. */
export class NoPackageJsonError {
  readonly _tag = "NoPackageJsonError";
  readonly message =
    "no package.json: run `release-it-config publish` at the root of the package to publish";
}

export class NoPackageNameError {
  readonly _tag = "NoPackageNameError";
  readonly message =
    "package.json has no name: npm publishes a package by its name; add one, then run it again";
}

export type PublishToNpmError = NoPackageJsonError | NoPackageNameError;
