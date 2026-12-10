/** What `release-it-config setup` refuses: each refusal writes nothing. */
import { OWNER_REGISTRY_URL } from "#/release/contracts/release-targets";

export class NoPackageJsonError {
  readonly _tag = "NoPackageJsonError";
  readonly message =
    "no package.json: run the setup at the root of a Node project, which release-it releases from its package.json";
}

export class OtherReleaseConfigurationError {
  readonly _tag = "OtherReleaseConfigurationError";
  readonly message: string;

  constructor(place: string) {
    this.message = `${place} holds a release-it configuration, which release-it would merge with the .release-it.json the setup writes: move what it holds that the project needs into .release-it.json, remove it, then run the setup again`;
  }
}

export class OtherRegistryError {
  readonly _tag = "OtherRegistryError";
  readonly message: string;

  constructor(registry: string) {
    this.message = `the npm target publishes to npm's public registry, but package.json's publishConfig.registry names ${registry}: remove it, or choose another target`;
  }
}

export class NoPackageNameError {
  readonly _tag = "NoPackageNameError";
  readonly message =
    "the npm target publishes the package by its package.json name, and package.json has none: add one, then run the setup again";
}

export class PackageManagerError {
  readonly _tag = "PackageManagerError";
  readonly message: string;

  constructor(packageManager: string | undefined) {
    const found =
      packageManager === undefined ? "names no package manager" : `is ${packageManager}`;
    this.message = `package.json's packageManager ${found}: the release workflow installs with \`pnpm ci\`, which pnpm 11 brings (pnpm 10 answers ERR_PNPM_CI_NOT_IMPLEMENTED), and reads pnpm's version from packageManager; set it to pnpm 11 or later (\`corepack use pnpm@latest\`), then run the setup again`;
  }
}

export class VerdaccioTargetError {
  readonly _tag = "VerdaccioTargetError";
  readonly message = `the release target is the owner's registry (${OWNER_REGISTRY_URL}), which no runner reaches yet: GitHub's runners cannot reach the Mac, and the homelab runners do not exist; set this target up once they do`;
}

export class MissingPackageScriptError {
  readonly _tag = "MissingPackageScriptError";
  readonly message =
    "the VS Code extension has no `package` script: release-it runs it after the bump to build the .vsix it attaches and publishes; add one (`vsce package`), then run the setup again";
}

export class VersionBehindTagError {
  readonly _tag = "VersionBehindTagError";
  readonly message: string;

  constructor(version: string, tag: string) {
    this.message = `package.json says ${version} but the latest tag is ${tag}: release-it starts from package.json's version, so it would release a version below one already released; set package.json's version to the tag's, then run the setup again`;
  }
}

export class SeveralCiWorkflowsError {
  readonly _tag = "SeveralCiWorkflowsError";
  readonly message: string;

  constructor(names: string[]) {
    this.message = `several workflows run on push and on pull requests (${names.join(", ")}): name the one the release runs after with --after <workflow>`;
  }
}

export class UnknownCiWorkflowError {
  readonly _tag = "UnknownCiWorkflowError";
  readonly message: string;

  constructor(name: string, names: string[]) {
    const known = names.length > 0 ? names.join(", ") : "none";
    this.message = `--after names ${name}, which is no workflow of the project (its workflows: ${known})`;
  }
}

export type SetUpProjectError =
  | NoPackageJsonError
  | OtherReleaseConfigurationError
  | OtherRegistryError
  | NoPackageNameError
  | PackageManagerError
  | VerdaccioTargetError
  | MissingPackageScriptError
  | VersionBehindTagError
  | SeveralCiWorkflowsError
  | UnknownCiWorkflowError;
