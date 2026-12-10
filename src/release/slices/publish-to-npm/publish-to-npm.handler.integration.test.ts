/**
 * `release-it-config publish`'s scenarios (src/release/prd.json), each in a scratch project on the
 * real disk and with real git, npm faked: its Given written as files, its When run through the
 * handler.
 */
import { afterEach, describe, expect, it } from "vitest";

import { GitCliRepository } from "#/release/infrastructure/git/git-cli-repository";
import { NpmRegistryFake } from "#/release/infrastructure/npm/npm-registry.fake";
import {
  createPackageJsonFixture,
  createScratchProjectFixture,
  type ScratchProject,
} from "#/release/infrastructure/project/scratch-project.fixture";
import { PublishToNpmHandler } from "#/release/slices/publish-to-npm/publish-to-npm.handler";

const SLICE = "release-it-config/release/publish-to-npm";

const scratches: ScratchProject[] = [];

afterEach(() => {
  for (const scratch of scratches.splice(0)) scratch.remove();
});

/** A package at its release, tagged v1.2.0, its origin acme/tool on GitHub. */
const createReleasedPackage = (fields: Record<string, unknown> = {}): ScratchProject => {
  const scratch = createScratchProjectFixture({ "package.json": createPackageJsonFixture(fields) });
  scratches.push(scratch);
  scratch.tag("v1.2.0");
  scratch.setOrigin("git@github.com:acme/tool.git");
  return scratch;
};

const publish = (scratch: ScratchProject, npmRegistry: NpmRegistryFake, interactive = true) =>
  new PublishToNpmHandler(scratch.project, new GitCliRepository(scratch.root), npmRegistry).execute(
    { interactive },
  );

describe(SLICE, () => {
  describe("Scenario: The owner publishes a new package's release", () => {
    it("signs in, builds and publishes the release, then adds the trusted publisher, writing no file", () => {
      const scratch = createReleasedPackage({ scripts: { build: "tsc" } });
      const packageJson = scratch.project.readText("package.json");
      const npmRegistry = new NpmRegistryFake();

      const answer = publish(scratch, npmRegistry);

      expect(answer).toEqual({
        _tag: "Done",
        npm: {
          _tag: "Trusted",
          name: "@acme/tool",
          repository: "acme/tool",
          published: "1.2.0",
          removedPlaceholder: false,
        },
      });
      expect(npmRegistry.calls).toEqual([
        "isPublished @acme/tool",
        "signIn",
        "build",
        "publish",
        "trust @acme/tool acme/tool release.yml",
        "listVersions @acme/tool",
      ]);
      expect(scratch.project.readText("package.json")).toBe(packageJson);
    });
  });

  describe("Scenario: The owner publishes a package npm already holds", () => {
    it("adds the trusted publisher alone", () => {
      const scratch = createReleasedPackage();
      const npmRegistry = new NpmRegistryFake();
      npmRegistry.isPublishedToReturn = true;

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: "Trusted", published: undefined },
      });
      expect(npmRegistry.calls).toEqual([
        "isPublished @acme/tool",
        "signIn",
        "trust @acme/tool acme/tool release.yml",
        "listVersions @acme/tool",
      ]);
    });
  });

  describe("Scenario: The owner publishes a package with npm's stage placeholder", () => {
    it("unpublishes 0.0.0-stage after adding the trusted publisher", () => {
      const scratch = createReleasedPackage();
      const npmRegistry = new NpmRegistryFake();
      npmRegistry.isPublishedToReturn = true;
      npmRegistry.versionsToReturn = ["0.0.0-stage", "1.2.0"];

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: "Trusted", removedPlaceholder: true },
      });
      expect(npmRegistry.calls).toEqual([
        "isPublished @acme/tool",
        "signIn",
        "trust @acme/tool acme/tool release.yml",
        "listVersions @acme/tool",
        "unpublish @acme/tool@0.0.0-stage",
      ]);
    });
  });

  describe("Scenario: The placeholder's removal fails", () => {
    it("names the step that failed, the trusted publisher already added", () => {
      const scratch = createReleasedPackage();
      const npmRegistry = new NpmRegistryFake();
      npmRegistry.isPublishedToReturn = true;
      npmRegistry.versionsToReturn = ["0.0.0-stage", "1.2.0"];
      npmRegistry.unpublishToReturn = false;

      expect(publish(scratch, npmRegistry)).toEqual({
        _tag: "Done",
        npm: { _tag: "Failed", step: "remove-placeholder" },
      });
    });
  });

  describe("Scenario: The owner publishes away from the release", () => {
    it("publishes nothing from a tree that changed since the tag", () => {
      const scratch = createReleasedPackage();
      scratch.project.writeText("README.md", "changed\n");
      const npmRegistry = new NpmRegistryFake();

      expect(publish(scratch, npmRegistry)).toMatchObject({
        npm: { _tag: "NotAtRelease", tag: "v1.2.0" },
      });
      expect(npmRegistry.calls).toEqual(["isPublished @acme/tool"]);
    });
  });

  describe("Scenario: The owner publishes outside a terminal", () => {
    it("asks nothing of npm", () => {
      const scratch = createReleasedPackage();
      const npmRegistry = new NpmRegistryFake();

      expect(publish(scratch, npmRegistry, false)).toEqual({
        _tag: "Done",
        npm: { _tag: "NotInTerminal" },
      });
      expect(npmRegistry.calls).toEqual([]);
    });
  });

  describe("Scenario: The owner publishes where there is no package.json", () => {
    it("refuses", () => {
      const scratch = createScratchProjectFixture({});
      scratches.push(scratch);

      expect(publish(scratch, new NpmRegistryFake())).toMatchObject({
        _tag: "Refused",
        error: { _tag: "NoPackageJsonError" },
      });
    });
  });

  describe("Scenario: The owner publishes a package with no name", () => {
    it("refuses", () => {
      const scratch = createScratchProjectFixture({
        "package.json": `${JSON.stringify({ version: "1.2.0" })}\n`,
      });
      scratches.push(scratch);

      expect(publish(scratch, new NpmRegistryFake())).toMatchObject({
        _tag: "Refused",
        error: { _tag: "NoPackageNameError" },
      });
    });
  });
});
