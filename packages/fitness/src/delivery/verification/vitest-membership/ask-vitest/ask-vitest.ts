/** Which Vitest projects run a project's tests, as its own Vitest resolves them. */
import {
  NAMED_CONFIGURATION,
  readVitestProjects,
} from '#/helpers/read-vitest-projects/read-vitest-projects'
import type {
  VitestAnswer,
  VitestProject,
} from '#/helpers/read-vitest-projects/read-vitest-projects'

export interface MembershipAnswer extends VitestAnswer {
  /** The projects of the configurations a script names, asked for the tests no other project runs. */
  readonly aside: ReadonlyArray<VitestProject>
}

/**
 * Asks Vitest which projects run the tests given.
 *
 * @param root - The project's root.
 * @param tests - The test files, each from the root.
 */
export const askVitest = (root: string, tests: ReadonlyArray<string>): MembershipAnswer => {
  const answer = readVitestProjects(root, tests)
  const run = new Set(answer.projects.flatMap(({ testFiles }) => testFiles))
  const lost = tests.filter((test) => !run.has(test))

  return { ...answer, aside: readVitestProjects(root, lost, NAMED_CONFIGURATION).projects }
}
