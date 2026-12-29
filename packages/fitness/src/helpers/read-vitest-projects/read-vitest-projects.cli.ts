#!/usr/bin/env node
// Asks a project's own Vitest for the projects of each configuration given, or for their tests, and
// writes them as JSON on file descriptor 3, since Vitest and a configuration may print on the others:
// `node read-vitest-projects.cli.ts <root> projects|parsed-tests|loaded-tests <configuration>…`, each
// configuration from the root. It runs no test.
// A process of its own (read-vitest-projects.ts), because Vitest reads VITEST and NODE_ENV, and
// ArchUnitTS, which other functions load, throws when it sees VITEST
import { readFileSync, realpathSync, writeSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'

import { z } from 'zod'

// A suite, or the module at the top, which has no name
type VitestParent = {
  readonly type: string
  readonly name?: string
  readonly parent?: VitestParent
}

type VitestModule = {
  readonly moduleId: string
  readonly errors: () => ReadonlyArray<unknown>
  readonly children: {
    readonly allTests: () => Iterable<{
      readonly name: string
      readonly options: { readonly mode: string }
      readonly parent: VitestParent
    }>
  }
}

// A test file as one Vitest project runs it
type VitestSpecification = { readonly moduleId: string; readonly project: VitestProject }

type VitestProject = {
  readonly config: {
    readonly testTimeout: number
    readonly setupFiles: ReadonlyArray<string>
    globalSetup: ReadonlyArray<string>
  }
  readonly vite: {
    readonly config: { readonly configFile?: string }
    readonly environments: {
      readonly ssr: {
        readonly pluginContainer: {
          readonly resolveId: (
            specifier: string,
            importer: string,
          ) => Promise<{ readonly id: string } | null>
        }
      }
    }
  }
  readonly globTestFiles: () => Promise<{ readonly testFiles: ReadonlyArray<string> }>
  readonly createSpecification: (moduleId: string) => VitestSpecification
}

type Vitest = {
  readonly projects: ReadonlyArray<VitestProject>
  readonly globTestSpecifications: () => Promise<ReadonlyArray<VitestSpecification>>
  readonly parseSpecifications: (
    specifications: ReadonlyArray<VitestSpecification>,
  ) => Promise<ReadonlyArray<VitestModule>>
  readonly collectTests: (
    specifications: ReadonlyArray<VitestSpecification>,
  ) => Promise<{ readonly testModules: ReadonlyArray<VitestModule> }>
  readonly getRootProject: () => VitestProject
  readonly state: { readonly getUnhandledErrors: () => ReadonlyArray<unknown> }
  readonly close: () => Promise<void>
}

// The part of Vitest's Node API this program calls (vitest/node, 5.1.2): fitness installs no Vitest
type VitestApi = {
  readonly createVitest: (
    mode: 'test',
    options: Readonly<Record<string, unknown>>,
  ) => Promise<Vitest>
}

const vitestApiSchema = z.object({
  createVitest: z.custom<VitestApi['createVitest']>((value) => typeof value === 'function'),
})

const [root = '.', kind, ...configurations] = process.argv.slice(2)
const realRoot = realpathSync(root)
const fromRoot = (path: string): string => relative(realRoot, realpathSync(path))

// The Vitest a configuration's folder loads; none when none is installed
const findVitest = (config: string): string | undefined => {
  try {
    return createRequire(config).resolve('vitest/node')
  } catch {
    return undefined
  }
}

// Vitest gives a title as the code it transformed writes it, so a quote, a dollar or a backslash of it
// may come escaped
const readTitle = (written: string): string => written.replaceAll(/\\(["'`\\$])/g, '$1')

// The titles above a test, from the outermost
const listAncestors = (parent: VitestParent | undefined): Array<string> => {
  if (parent?.name === undefined || parent.type !== 'suite') return []

  return [...listAncestors(parent.parent), readTitle(parent.name)]
}

// The tests of a module, each with the test file that runs them: the module itself, or the one that
// calls the scenarios it holds
const listTests = ({ children }: VitestModule, testFile: string) =>
  [...children.allTests()].map(({ name, options, parent }) => ({
    file: fromRoot(testFile),
    title: readTitle(name),
    ancestors: listAncestors(parent),
    runs: options.mode === 'run',
  }))

// An import of a slice's scenarios: the names it binds, and the file it names
const SCENARIOS_IMPORT =
  /import\s*\{([^}]*)\}\s*from\s*['"]([^'"]*\.scenarios(?:\.[cm]?[jt]sx?)?)['"]/g

// The scenarios files a test file calls: the code-architecture note writes a slice's scenarios once, in
// {slice}.scenarios.ts, which each test level calls, so no test file holds their names
const listCalledScenarios = async ({ moduleId, project }: VitestSpecification) => {
  const text = readFileSync(moduleId, 'utf8')
  const called = [...text.matchAll(SCENARIOS_IMPORT)].filter(([, names = '']) =>
    names.split(',').some((name) => {
      const local =
        name
          .trim()
          .split(/\s+as\s+/)
          .at(-1) ?? ''

      return local !== '' && text.includes(`${local}(`)
    }),
  )
  const resolved = await Promise.all(
    called.map(([, , specifier = '']) =>
      project.vite.environments.ssr.pluginContainer.resolveId(specifier, moduleId),
    ),
  )

  return resolved.flatMap((found) =>
    found === null ? [] : [project.createSpecification(found.id)],
  )
}

// The tests of each test file and of the scenarios files it calls, from their text. Each file is parsed
// alone: together, one `.only` would mark the tests of every other file as skipped, which a run does not
const parseTests = async (vitest: Vitest, specifications: ReadonlyArray<VitestSpecification>) => {
  const scenarios = await Promise.all(specifications.map(listCalledScenarios))
  const tests = await Promise.all(
    specifications
      .flatMap((specification, index) =>
        [specification, ...(scenarios[index] ?? [])].map((parsed) => ({
          parsed,
          testFile: specification.moduleId,
        })),
      )
      .map(async ({ parsed, testFile }) => {
        const modules = await vitest.parseSpecifications([parsed])

        return modules.flatMap((module) => listTests(module, testFile))
      }),
  )

  return tests.flat()
}

// What an error says first, whatever Vitest was given to keep
const getFirstLine = (error: unknown): string => {
  const { data } = z.object({ message: z.string() }).safeParse(error)

  return (data?.message ?? String(error)).trim().split('\n').at(0) ?? ''
}

// The tests each test file declares once loaded, which no text shows: a title built from a value, a
// function that declares them. No global setup runs, since it may build the project or start a database
const loadTests = async (vitest: Vitest) => {
  const specifications = await vitest.globTestSpecifications()

  for (const project of [vitest.getRootProject(), ...vitest.projects])
    project.config.globalSetup = []

  const { testModules } = await vitest.collectTests(specifications)
  const [error] = vitest.state.getUnhandledErrors()

  // Vitest itself stopped: it keeps the error, and answers as if there were no test
  if (testModules.length === 0 && error !== undefined)
    return { tests: [], unread: [], error: getFirstLine(error) }

  const loaded = testModules.filter((module) => module.errors().length === 0)
  const read = new Set(loaded.map(({ moduleId }) => moduleId))
  // An end-to-end test refuses to load without its running system: its text may name its tests all
  // the same
  const stopped = await Promise.all(
    specifications
      .filter(({ moduleId }) => !read.has(moduleId))
      .map(async (specification) => ({
        path: fromRoot(specification.moduleId),
        tests: await parseTests(vitest, [specification]),
      })),
  )

  return {
    tests: loaded.flatMap((module) => listTests(module, module.moduleId)),
    unread: stopped.filter(({ tests }) => tests.length === 0).map(({ path }) => path),
  }
}

type TestsRead = {
  readonly tests: ReturnType<typeof listTests>
  readonly unread: Array<string>
  readonly error?: string
}

const readTests = async (vitest: Vitest): Promise<TestsRead> => {
  if (kind === 'parsed-tests')
    return { tests: await parseTests(vitest, await vitest.globTestSpecifications()), unread: [] }

  if (kind === 'loaded-tests') return loadTests(vitest)

  return { tests: [], unread: [] }
}

const readProjects = async (configuration: string) => {
  const config = join(realRoot, configuration)
  const entry = findVitest(config)

  if (entry === undefined) return undefined
  const { createVitest } = vitestApiSchema.parse(await import(pathToFileURL(entry).href))
  // As `vitest` run in its folder: a root given here would replace the one the configuration sets
  process.chdir(dirname(config))
  const vitest = await createVitest('test', { config, run: true, watch: false })
  const projects = await Promise.all(
    vitest.projects.map(async (project) => ({
      // A project written inside a configuration has no file of its own
      configuration: fromRoot(project.vite.config.configFile ?? config),
      testFiles: (await project.globTestFiles()).testFiles.map(fromRoot).toSorted(),
      setupFiles: project.config.setupFiles.map((path) => ({
        path: fromRoot(path),
        text: readFileSync(path, 'utf8'),
      })),
      testTimeout: project.config.testTimeout,
    })),
  )
  const { tests, unread, error } = await readTests(vitest)
  await vitest.close()

  return { projects, tests, unread, ...(error !== undefined && { error }) }
}

// The highest first: a configuration one above it lists is one of its projects, read already
const readEveryProject = async () => {
  type ProjectsRead = NonNullable<Awaited<ReturnType<typeof readProjects>>>
  const projects: Array<ProjectsRead['projects'][number]> = []
  const tests: Array<ProjectsRead['tests'][number]> = []
  const unread = new Set<string>()
  // One Vitest cannot load, such as one that imports a build not made yet, stops no other
  const unloaded: Array<string> = []
  const uninstalled: Array<string> = []
  const stopped: Array<{ configuration: string; error: string }> = []

  for (const configuration of configurations.toSorted(
    (first, second) => first.split('/').length - second.split('/').length,
  ))
    if (!projects.some((project) => project.configuration === configuration))
      try {
        const read = await readProjects(configuration)

        if (read === undefined) uninstalled.push(configuration)
        projects.push(...(read?.projects ?? []))
        tests.push(...(read?.tests ?? []))

        if (read?.error !== undefined) stopped.push({ configuration, error: read.error })

        for (const file of read?.unread ?? []) unread.add(file)
      } catch {
        unloaded.push(configuration)
      }

  // The question's answer alone: a project's setup files' texts are long
  return kind === 'projects'
    ? { projects, unloaded }
    : { tests, unloaded, uninstalled, unread: [...unread], ...(stopped.length > 0 && { stopped }) }
}

writeSync(3, JSON.stringify(await readEveryProject()))
// Vitest sets a failure when it cannot read a test file, which the answer already names
process.exit(0)
