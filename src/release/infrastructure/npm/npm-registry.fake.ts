/** npm for the scenarios: what it answers is set by the test, what the setup asked of it is kept. */
import type { NpmRegistryPort } from "#/release/slices/set-up-project/npm-registry.port";

export class NpmRegistryFake implements NpmRegistryPort {
  isPublishedToReturn = false;
  buildToReturn = true;
  publishToReturn = true;
  trustToReturn = true;
  calls: string[] = [];

  isPublished(name: string): boolean {
    this.calls.push(`isPublished ${name}`);
    return this.isPublishedToReturn;
  }

  build(): boolean {
    this.calls.push("build");
    return this.buildToReturn;
  }

  publish(): boolean {
    this.calls.push("publish");
    return this.publishToReturn;
  }

  trust(name: string, repository: string, workflowFile: string): boolean {
    this.calls.push(`trust ${name} ${repository} ${workflowFile}`);
    return this.trustToReturn;
  }
}
