/** npm for the scenarios: what it answers is set by the test, what the setup asked of it is kept. */
import type { NpmRegistryPort } from '#/release/domain/npm-registry.port'

export class NpmRegistryFake implements NpmRegistryPort {
  isPublishedToReturn = false
  holdsVersionToReturn = true
  signInToReturn = true
  buildToReturn = true
  publishToReturn = true
  trustToReturn = true
  versionsToReturn: Array<string> = ['1.2.0']
  unpublishToReturn = true
  calls: Array<string> = []

  isPublished(name: string): boolean {
    this.calls.push(`isPublished ${name}`)

    return this.isPublishedToReturn
  }

  holdsVersion(name: string, version: string): boolean {
    this.calls.push(`holdsVersion ${name}@${version}`)

    return this.holdsVersionToReturn
  }

  signIn(): boolean {
    this.calls.push('signIn')

    return this.signInToReturn
  }

  build(): boolean {
    this.calls.push('build')

    return this.buildToReturn
  }

  publishWorkspace(): boolean {
    this.calls.push('publishWorkspace')

    return this.publishToReturn
  }

  publish(): boolean {
    this.calls.push('publish')

    return this.publishToReturn
  }

  trust(name: string, repository: string, workflowFile: string): boolean {
    this.calls.push(`trust ${name} ${repository} ${workflowFile}`)

    return this.trustToReturn
  }

  listVersions(name: string): Array<string> {
    this.calls.push(`listVersions ${name}`)

    return this.versionsToReturn
  }

  unpublish(name: string, version: string): boolean {
    this.calls.push(`unpublish ${name}@${version}`)

    return this.unpublishToReturn
  }
}
