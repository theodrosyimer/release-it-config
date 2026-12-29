/**
 * Image references (prd.json fitness/security/integrity/image-references): Every container image is named by its tag and its digest, in a file Renovate reads, so what runs is what was checked and each digest follows its tag.
 */
import { posix } from 'node:path'

import * as ts from 'typescript'
import { LineCounter, isMap, isPair, isScalar, parseDocument, visit } from 'yaml'

import { judgeFiles } from '#/helpers/judge-files/judge-files'
import type { JudgedFile, JudgedInput, Judgement } from '#/helpers/judge-files/judge-files'
import type { AtRisk, CheckResult } from '#/runner/check/check'

/** The rules of this check, each failure's stable id: a pending list and an agent match them. */
export const IMAGE_REFERENCES_RULES = [
  'security/integrity/image-references/image-not-pinned',
  'security/integrity/image-references/file-not-read-by-renovate',
  'security/integrity/image-references/pending-entry-fixed',
  'security/integrity/image-references/no-file-read',
] as const

type ImageReferencesRule = (typeof IMAGE_REFERENCES_RULES)[number]

/**
 * The characteristics each rule puts at risk, the one most at risk first
 * (image-references.decisions.json, checklist-characteristic).
 */
export const IMAGE_REFERENCES_CHARACTERISTICS_BY_RULE = {
  'security/integrity/image-references/image-not-pinned': [
    'security.integrity',
    'delivery.configuration-management',
  ],
  'security/integrity/image-references/file-not-read-by-renovate': [
    'security.integrity',
    'delivery.configuration-management',
  ],
  'security/integrity/image-references/pending-entry-fixed': ['security.integrity'],
  'security/integrity/image-references/no-file-read': ['security.integrity'],
} as const satisfies Record<ImageReferencesRule, AtRisk>

/** The inputs this check reads, each with the scenarios where it reads nothing. */
export const IMAGE_REFERENCES_INPUTS = [
  { input: 'the files it judges', emptyScenarios: ['A project with no such file'] },
  { input: 'the pending list', emptyScenarios: ['Correct code'] },
] as const

export type ImageReferencesInput = JudgedInput<ImageReferencesRule>

// Where each failure sends its reader: the note's section that states the rule
const SEE_RULE =
  'packages/fitness/src/security/integrity/image-references/image-references/image-references.decisions.json, rule-source; Docker — optimizing Dockerfiles, images and builds for performance, §16, Pin base images to a version and a digest'

// What each rule that read nothing leaves in its notice
const NOTHING_READ = {
  'image-not-pinned': 'no file names an image',
  'file-not-read-by-renovate': 'every image is in a file Renovate reads by itself',
} as const

type ContentRule = keyof typeof NOTHING_READ

const DOCKERFILE = /(?:^|[/.])(?:docker|container)file[^/]*$/i
const COMPOSE = /(?:^|\/)(?:docker-)?compose[^/]*\.ya?ml$/
const WORKFLOW = /^\.(?:github|gitea|forgejo)\/(?:workflows|actions)\/.*\.ya?ml$/
const KAMAL = /(?:^|\/)config\/deploy[^/]*\.ya?ml$/
const RENOVATE = /(?:^|\/)(?:renovate\.jsonc?|\.renovaterc(?:\.json)?)$/

// The files Renovate's own managers match with no configuration (renovatebot/renovate, 2026-12-21):
// a Kubernetes manifest and Kamal's configuration are read only when the project says so
const READ_BY_DEFAULT = [DOCKERFILE, COMPOSE, WORKFLOW]

/** An image a file names, and the line it is on. */
type Image = { readonly path: string; readonly line: number; readonly image: string }

// Whether a text is an image, never a value filled at build time nor Docker's empty base
const isImage = (text: string): boolean => text !== 'scratch' && !/[$\s]|\{\{/.test(text)

// The bases of a Dockerfile, less the stages of its own
const readDockerfile = ({ path, text }: JudgedFile): Array<Image> => {
  const bases = text.split('\n').flatMap((line, index) => {
    const match = /^\s*FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/i.exec(line)

    return match?.[1] === undefined ? [] : [{ image: match[1], stage: match[2], line: index + 1 }]
  })
  const stages = bases.map(({ stage }) => stage)

  return bases
    .filter(({ image }) => isImage(image) && !stages.includes(image))
    .map(({ image, line }) => ({ path, line, image }))
}

// The images of a YAML file, under image, or a workflow's container; less the one the file builds
// itself, and the app's own, at the top of Kamal's configuration
const readYaml = ({ path, text }: JudgedFile): Array<Image> => {
  const lineCounter = new LineCounter()
  const images: Array<Image> = []

  visit(parseDocument(text, { lineCounter }), {
    Pair: (_key, { key, value }, ancestors) => {
      if (!isScalar(key) || !isScalar(value) || typeof value.value !== 'string') return
      const holder = ancestors.at(-1)
      const isNamed = key.value === 'image' || (key.value === 'container' && WORKFLOW.test(path))
      const isBuilt = isMap(holder) && holder.has('build')
      const isOwn = KAMAL.test(path) && !ancestors.some(isPair)

      if (isNamed && !isBuilt && !isOwn && isImage(value.value))
        images.push({
          path,
          line: lineCounter.linePos(value.range?.[0] ?? 0).line,
          image: value.value,
        })
    },
  })

  return images
}

const isManifest = ({ path, text }: JudgedFile): boolean =>
  /\.ya?ml$/.test(path) && /^apiVersion:/m.test(text) && /^kind:/m.test(text)

const readImages = (file: JudgedFile): Array<Image> => {
  if (DOCKERFILE.test(file.path)) return readDockerfile(file)

  return [COMPOSE, WORKFLOW, KAMAL].some((name) => name.test(file.path)) || isManifest(file)
    ? readYaml(file)
    : []
}

// What an image lacks: its tag, after the last slash since a registry may name a port, or its digest
const getMissing = (image: string): Array<string> => {
  const [name = '', digest] = image.split('@')

  return [
    ...((name.split('/').at(-1) ?? '').includes(':') ? [] : ['tag']),
    ...(digest !== undefined && /^sha256:[0-9a-f]{64}$/.test(digest) ? [] : ['digest']),
  ]
}

// Every pattern a Renovate configuration gives a manager, its own or a custom one, comments allowed
const getPatterns = ({ path, text }: JudgedFile): Array<string> => {
  const file = ts.parseJsonText(path, text)
  const patterns: Array<string> = []

  const collect = (node: ts.Node): void => {
    if (
      ts.isPropertyAssignment(node) &&
      /^["']?(?:managerFilePatterns|fileMatch)["']?$/.test(node.name.getText(file)) &&
      ts.isArrayLiteralExpression(node.initializer)
    )
      patterns.push(
        ...node.initializer.elements.filter(ts.isStringLiteralLike).map((pattern) => pattern.text),
      )
    ts.forEachChild(node, collect)
  }

  collect(file)

  return patterns
}

// A pattern as Renovate reads it: a regular expression between slashes, else a glob
const isMatched = (path: string, pattern: string): boolean => {
  const [, source, flags] = /^\/(.*)\/(i?)$/.exec(pattern) ?? []

  return source === undefined
    ? posix.matchesGlob(path, pattern)
    : new RegExp(source, flags).test(path)
}

const judge = (sources: ReadonlyArray<JudgedFile>): Judgement<ContentRule> => {
  const images = sources.flatMap(readImages)
  const patterns = sources.filter(({ path }) => RENOVATE.test(path)).flatMap(getPatterns)
  // The files that hold an image and that Renovate reads only when the project says so
  const others = [...new Set(images.map(({ path }) => path))].filter(
    (path) => !READ_BY_DEFAULT.some((name) => name.test(path)),
  )

  return {
    breaches: [
      ...images
        .map((image) => ({ ...image, missing: getMissing(image.image) }))
        .filter(({ missing }) => missing.length > 0)
        .map(({ path, line, image, missing }) => ({
          rule: 'image-not-pinned' as const,
          path,
          problem: `line ${String(line)} names ${image} with no ${missing.join(' and no ')}: another image may run under the same name`,
          fix: 'write it <name>:<tag>@sha256:<digest>',
          see: SEE_RULE,
        })),
      ...others
        .filter((path) => !patterns.some((pattern) => isMatched(path, pattern)))
        .map((path) => ({
          rule: 'file-not-read-by-renovate' as const,
          path,
          problem: 'no Renovate manager reads this file: the images it names are never updated',
          fix: "add it to a customManagers entry of the project's Renovate configuration",
          see: SEE_RULE,
        })),
    ],
    unread: [
      ...(images.length > 0 ? [] : (['image-not-pinned'] as const)),
      ...(others.length > 0 ? [] : (['file-not-read-by-renovate'] as const)),
    ],
  }
}

/** The check as the runner runs it: its failures, and the notices of the rules that read nothing. */
export const checkImageReferences = (input: ImageReferencesInput): CheckResult =>
  judgeFiles(
    {
      name: 'security/integrity/image-references',
      characteristicsByRule: IMAGE_REFERENCES_CHARACTERISTICS_BY_RULE,
      nothingRead: NOTHING_READ,
      empty: {
        rule: 'no-file-read',
        problem: 'the check read no file: an empty read is a broken read',
      },
    },
    input,
    judge,
  )
