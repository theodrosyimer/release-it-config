/**
 * Layer conventions (prd.json fitness/maintainability/modularity/layer-conventions): A context depends on no framework and no telemetry of its app: its domain/ knows no observability, its slices no SDK, its code no NestJS, its decide no effect; an app reaches it through its contracts and its slices, and a log message is a constant.
 */
import * as ts from 'typescript'

import { collectNodes } from '#/helpers/collect-nodes/collect-nodes'
import { getSlice } from '#/helpers/get-slice/get-slice'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import { isTestCode } from '#/helpers/is-test-code/is-test-code'
import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import { listImports } from '#/helpers/list-imports/list-imports'
import { listLoadedModules } from '#/helpers/list-loaded-modules/list-loaded-modules'
import { getLine, parseSource } from '#/helpers/parse-source/parse-source'
import type { ParsedSource } from '#/helpers/parse-source/parse-source'
import type { AtRisk, CheckResult, PackageManifest } from '#/runner/check/check'
import { findContext, getContextHomes } from '#/runner/project-contexts/project-contexts'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const LAYER_CONVENTIONS_RULES = [
  'maintainability/modularity/layer-conventions/observability-in-domain',
  'maintainability/modularity/layer-conventions/sdk-in-slice',
  'maintainability/modularity/layer-conventions/framework-in-context',
  'maintainability/modularity/layer-conventions/domain-reached-by-an-app',
  'maintainability/modularity/layer-conventions/message-built',
  'maintainability/modularity/layer-conventions/decide-with-effect',
  'maintainability/modularity/layer-conventions/pending-entry-fixed',
  'maintainability/modularity/layer-conventions/no-source-read',
] as const

type LayerConventionsRule = (typeof LAYER_CONVENTIONS_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (layer-conventions.decisions.json, checklist-characteristic).
 */
export const LAYER_CONVENTIONS_CHARACTERISTICS_BY_RULE = {
  'maintainability/modularity/layer-conventions/observability-in-domain': [
    'maintainability.modularity',
    'maintainability.testability',
  ],
  'maintainability/modularity/layer-conventions/sdk-in-slice': [
    'maintainability.modularity',
    'maintainability.testability',
  ],
  'maintainability/modularity/layer-conventions/framework-in-context': [
    'maintainability.modularity',
    'maintainability.testability',
  ],
  'maintainability/modularity/layer-conventions/domain-reached-by-an-app': [
    'maintainability.modularity',
    'maintainability.testability',
  ],
  'maintainability/modularity/layer-conventions/message-built': [
    'maintainability.modularity',
    'maintainability.testability',
  ],
  'maintainability/modularity/layer-conventions/decide-with-effect': [
    'maintainability.modularity',
    'maintainability.testability',
  ],
  'maintainability/modularity/layer-conventions/pending-entry-fixed': [
    'maintainability.modularity',
  ],
  'maintainability/modularity/layer-conventions/no-source-read': ['maintainability.modularity'],
} as const satisfies Record<LayerConventionsRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const LAYER_CONVENTIONS_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no source'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export interface LayerConventionsInput extends JudgedInput<LayerConventionsRule> {
  /** The project's contexts, each a folder from its root. */
  readonly contexts: ReadonlyArray<string>
  /** The project's packages, each its folder and its package.json. */
  readonly packages: ReadonlyArray<PackageManifest>
}

// Where each failure sends its reader: the note's section that states the rule
const SEE_RULE =
  'code-architecture, Slice Rules and Backend app; the global CLAUDE.md, Architecture ("Framework-agnostic domain layer")'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'observability-in-domain': 'no context holds a domain/',
  'sdk-in-slice': 'no context holds a slice',
  'framework-in-context': 'the context homes hold no source but test code',
  'domain-reached-by-an-app': 'no source outside the context homes imports a context',
  'message-built': 'no source calls a logger',
  'decide-with-effect': 'no source is a *.decide.ts',
} as const

type ContentRule = keyof typeof NOTHING_READ

// What observes an app: OpenTelemetry, pino, Sentry, or the project's own observability folder
const OBSERVABILITY =
  /^(?:@opentelemetry\/|@sentry\/|nestjs-pino$|pino(?:-|$))|(?:^|\/)observability(?:\/|$)/

// What exports, where a port or an API would do
const EXPORTING = /^(?:@opentelemetry\/sdk-|nestjs-pino$|pino(?:-|$))/

const FRAMEWORK = '@nestjs/'

const LOG_LEVELS = ['trace', 'debug', 'verbose', 'info', 'log', 'warn', 'error', 'fatal']

// A call that gives another value each time, or reaches outside
const EFFECT =
  /^(?:Math\.random|(?:crypto\.)?random(?:UUID|Bytes|Int)|fetch|console\.\w+|process\.\w+)$/

// The modules a source imports, whatever form the import takes, as it writes them
const getModules = ({ path, file }: ParsedSource) =>
  listLoadedModules(path, file.text).map(({ specifier, line }) => ({
    path,
    module: specifier,
    line,
  }))

// The calls of a logger in a source, each with its arguments: logger.info(…), this.logger.info(…)
const getLogCalls = ({ path, file }: ParsedSource) =>
  collectNodes(file)
    .filter(ts.isCallExpression)
    .filter(
      ({ expression }) =>
        ts.isPropertyAccessExpression(expression) &&
        LOG_LEVELS.includes(expression.name.text) &&
        /logger$/i.test(expression.expression.getText()),
    )
    .map((call) => ({ path, line: getLine(file, call), given: [...call.arguments] }))

// A text made of values: a template that holds one, or texts added together
const isBuilt = (argument: ts.Expression): boolean =>
  ts.isTemplateExpression(argument) ||
  (ts.isBinaryExpression(argument) &&
    argument.operatorToken.kind === ts.SyntaxKind.PlusToken &&
    collectNodes(argument).some(ts.isStringLiteralLike))

// What a node of a decide does that a pure function does not
const getEffect = (node: ts.Node): string | undefined => {
  if (ts.isAwaitExpression(node)) return 'waits'

  if (
    ts.isFunctionLike(node) &&
    ts.canHaveModifiers(node) &&
    ts.getModifiers(node)?.some(({ kind }) => kind === ts.SyntaxKind.AsyncKeyword)
  )
    return 'is asynchronous'

  return ts.isCallExpression(node) && EFFECT.test(node.expression.getText())
    ? `calls ${node.expression.getText()}`
    : undefined
}

// The imports of a context from outside it, each with whether it enters the context's domain/
const getReaches = (
  source: ParsedSource,
  contexts: ReadonlyArray<string>,
  packages: ReadonlyArray<PackageManifest>,
) =>
  listImports({ path: source.path, text: source.file.text }, packages)
    .filter(({ target }) => isInScope(getContextHomes(contexts), target))
    .map(({ target, module, line }) => {
      const context = findContext(contexts, target)

      return {
        path: source.path,
        line,
        module,
        // A port is what the app implements: its DI token, an abstract class of the app, names it
        isDomain:
          context !== undefined &&
          target.startsWith(`${context}/domain/`) &&
          !/\.port(?:\.ts)?$/.test(target),
      }
    })

const judge = (
  sources: ReadonlyArray<JudgedFile>,
  { contexts, packages }: LayerConventionsInput,
): Judgement<ContentRule> => {
  const parsed = sources.filter(({ path }) => !isTestCode(path)).map(parseSource)
  const inContexts = parsed.filter(({ path }) => isInScope(getContextHomes(contexts), path))
  const inDomains = inContexts.filter(({ path }) => {
    const context = findContext(contexts, path)

    return context !== undefined && path.startsWith(`${context}/domain/`)
  })
  const inSlices = inContexts.filter(({ path }) => getSlice(contexts, path) !== undefined)
  const reaches = parsed
    .filter((source) => !inContexts.includes(source))
    .flatMap((source) => getReaches(source, contexts, packages))
  const logCalls = parsed.flatMap(getLogCalls)
  const decides = inSlices.filter(({ path }) => path.endsWith('.decide.ts'))

  return {
    breaches: [
      ...inDomains
        .flatMap(getModules)
        .filter(({ module }) => OBSERVABILITY.test(module))
        .map(({ path, module, line }) => ({
          rule: 'observability-in-domain' as const,
          path,
          problem: `domain/ imports ${module} on line ${String(line)}: a rule of the business depends on how it is observed`,
          fix: 'take it out, and record what happened in the handler or its decorator',
          see: SEE_RULE,
        })),
      ...inSlices
        .flatMap(getModules)
        .filter(({ module }) => EXPORTING.test(module))
        .map(({ path, module, line }) => ({
          rule: 'sdk-in-slice' as const,
          path,
          problem: `a slice imports ${module} on line ${String(line)}: it depends on the library that exports, not on a port`,
          fix: 'depend on the logger port, or on @opentelemetry/api through shared/infrastructure/observability/',
          see: SEE_RULE,
        })),
      ...inContexts
        .flatMap(getModules)
        .filter(({ module }) => module.startsWith(FRAMEWORK))
        .map(({ path, module, line }) => ({
          rule: 'framework-in-context' as const,
          path,
          problem: `a context imports ${module} on line ${String(line)}: it runs in no other app, and in no test without NestJS`,
          fix: "keep the NestJS code in the app, beside the module's controller",
          see: SEE_RULE,
        })),
      ...reaches
        .filter(({ isDomain }) => isDomain)
        .map(({ path, module, line }) => ({
          rule: 'domain-reached-by-an-app' as const,
          path,
          problem: `line ${String(line)} imports ${module}, inside a context's domain/: the app depends on what the context may change freely`,
          fix: "go through the context's contracts/, or the slice that owns it",
          see: SEE_RULE,
        })),
      ...logCalls
        .filter(({ given }) => given.some(isBuilt))
        .map(({ path, line }) => ({
          rule: 'message-built' as const,
          path,
          problem: `the log message on line ${String(line)} is built from values: no two lines share it, and a value in it escapes the redaction`,
          fix: 'write a constant message, and give the values as fields',
          see: SEE_RULE,
        })),
      ...decides.flatMap(({ path, file }) =>
        collectNodes(file).flatMap((node) => {
          const effect = getEffect(node)

          return effect === undefined
            ? []
            : [
                {
                  rule: 'decide-with-effect' as const,
                  path,
                  problem: `decide ${effect} on line ${String(getLine(file, node))}: the same command and the same state may give other events`,
                  fix: 'give decide what it needs in its command, and leave the effect to the handler',
                  see: SEE_RULE,
                },
              ]
        }),
      ),
    ],
    unread: [
      ...(inDomains.length > 0 ? [] : (['observability-in-domain'] as const)),
      ...(inSlices.length > 0 ? [] : (['sdk-in-slice'] as const)),
      ...(inContexts.length > 0 ? [] : (['framework-in-context'] as const)),
      ...(reaches.length > 0 ? [] : (['domain-reached-by-an-app'] as const)),
      ...(logCalls.length > 0 ? [] : (['message-built'] as const)),
      ...(decides.length > 0 ? [] : (['decide-with-effect'] as const)),
    ],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkLayerConventions = (input: LayerConventionsInput): CheckResult =>
  judgeFiles(
    {
      name: 'maintainability/modularity/layer-conventions',
      characteristicsByRule: LAYER_CONVENTIONS_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-source-read',
        problem: 'the check read no source file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
