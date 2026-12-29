/**
 * THE CHECK CONTRACT — what every check of fitness conforms to
 * (prd.json fitness/runner/run-checks).
 *
 * A project's composition is a list of checks conforming to it, which `runChecks` runs. This
 * module is the shape they all take, written down once.
 *
 * Why `failures` and `notices` are SEPARATE ordered lists rather than one: a runner prints every
 * notice BEFORE every failure, which a single list could not give.
 *
 * Why `Check` is an INTERFACE though it carries a `name` beside its one method: what
 * makes a declaration an interface here is that implementations CONFORM to it, not that every
 * member is a function.
 *
 * The output is a boundary (owner, 2026-12-13): `Failure`, `Notice` and `CheckResult` are `z.infer`
 * of one Zod schema, each field described in the schema itself, so the command line publishes it
 * as JSON Schema and an agent reads the records against it.
 */
import { z } from 'zod'

/**
 * The characteristics the functions protect, a fixed set so the compiler refuses a misspelled one
 * (owner, 2026-12-13; code-architecture, "Designing an API: wishful thinking", step 3), named by
 * standards (owner, 2026-12-14; the fitness-functions note, "What every fitness function
 * returns"): each a `<characteristic>.<subcharacteristic>` of ISO/IEC 25010:2023 (second edition,
 * 2023-11), its clause beside it, then the four families for what a product model does not
 * cover. A standard is cited by its number, edition and clause, never quoted.
 */
export const CHARACTERISTICS = [
  // ISO/IEC 25010:2023, 3.1 Functional suitability
  'functional-suitability.functional-completeness', // 3.1.1
  'functional-suitability.functional-correctness', // 3.1.2
  'functional-suitability.functional-appropriateness', // 3.1.3
  // ISO/IEC 25010:2023, 3.2 Performance efficiency
  'performance-efficiency.time-behaviour', // 3.2.1
  'performance-efficiency.resource-utilization', // 3.2.2
  'performance-efficiency.capacity', // 3.2.3
  // ISO/IEC 25010:2023, 3.3 Compatibility
  'compatibility.co-existence', // 3.3.1
  'compatibility.interoperability', // 3.3.2
  // ISO/IEC 25010:2023, 3.4 Interaction capability
  'interaction-capability.appropriateness-recognizability', // 3.4.1
  'interaction-capability.learnability', // 3.4.2
  'interaction-capability.operability', // 3.4.3
  'interaction-capability.user-error-protection', // 3.4.4
  'interaction-capability.user-engagement', // 3.4.5
  'interaction-capability.inclusivity', // 3.4.6
  'interaction-capability.user-assistance', // 3.4.7
  'interaction-capability.self-descriptiveness', // 3.4.8
  // ISO/IEC 25010:2023, 3.5 Reliability
  'reliability.faultlessness', // 3.5.1
  'reliability.availability', // 3.5.2
  'reliability.fault-tolerance', // 3.5.3
  'reliability.recoverability', // 3.5.4
  // ISO/IEC 25010:2023, 3.6 Security
  'security.confidentiality', // 3.6.1
  'security.integrity', // 3.6.2
  'security.non-repudiation', // 3.6.3
  'security.accountability', // 3.6.4
  'security.authenticity', // 3.6.5
  'security.resistance', // 3.6.6
  // ISO/IEC 25010:2023, 3.7 Maintainability
  'maintainability.modularity', // 3.7.1
  'maintainability.reusability', // 3.7.2
  'maintainability.analysability', // 3.7.3, observability among it (owner, 2026-12-14)
  'maintainability.modifiability', // 3.7.4
  'maintainability.testability', // 3.7.5
  // ISO/IEC 25010:2023, 3.8 Flexibility
  'flexibility.adaptability', // 3.8.1
  'flexibility.scalability', // 3.8.2
  'flexibility.installability', // 3.8.3
  'flexibility.replaceability', // 3.8.4
  // ISO/IEC 25010:2023, 3.9 Safety
  'safety.operational-constraint', // 3.9.1
  'safety.risk-identification', // 3.9.2
  'safety.fail-safe', // 3.9.3
  'safety.hazard-warning', // 3.9.4
  'safety.safe-integration', // 3.9.5
  // ISO/IEC/IEEE 29148:2018, 3.1.23 and 3.1.24
  'requirements.traceability',
  // ISO/IEC/IEEE 32675:2022 (IEEE Std 2675-2021), its 3.1 terms
  'delivery.continuous-integration',
  'delivery.verification',
  'delivery.configuration-management',
  'delivery.audit',
  'delivery.continuous-deployment',
  // ISO/IEC 5230:2020: 3.3.2 License compliance, 2.2 identified licenses, 3.1.5 License obligations
  'compliance.licence',
  // No standard covers an agent finding what a tool offers
  'agent.discoverability',
] as const

export type Characteristic = (typeof CHARACTERISTICS)[number]

/** The characteristics a rule puts at risk, the one most at risk first. */
export type AtRisk = readonly [Characteristic, ...ReadonlyArray<Characteristic>]

/** A failure before the characteristics its rule puts at risk are added, its rule typed. */
export interface RuleBreach<Rule extends string> extends Omit<
  Failure,
  'characteristic' | 'alsoAtRisk' | 'rule'
> {
  readonly rule: Rule
}

/**
 * The failure of a breach, with the characteristics its rule puts at risk: the first as
 * `characteristic`, the others, when there are any, as `alsoAtRisk`.
 *
 * @param characteristicsByRule - The function's characteristics, by rule.
 * @param breach - What broke.
 */
export const createRuleFailure = <Rule extends string>(
  characteristicsByRule: Readonly<Record<Rule, AtRisk>>,
  breach: RuleBreach<Rule>,
): Failure => {
  const [characteristic, ...alsoAtRisk] = characteristicsByRule[breach.rule]

  return { characteristic, ...(alsoAtRisk.length > 0 && { alsoAtRisk }), ...breach }
}

/**
 * One failure of a check, a record an agent reads as it is and a person reads as one line (owner,
 * 2026-12-12): the characteristic at risk first (the fitness-functions note, §3.4), the rule it
 * breaks, what broke, the fix when one is known, and always where to look.
 */
export const failureSchema = z
  .object({
    characteristic: z
      .enum(CHARACTERISTICS)
      .meta({ description: 'The characteristic most at risk.' }),
    alsoAtRisk: z
      .array(z.enum(CHARACTERISTICS))
      .min(1)
      .readonly()
      .exactOptional()
      .meta({
        description: 'The other characteristics the failure puts at risk, when there are any.',
      }),
    rule: z
      .string()
      .meta({
        description:
          'The stable id of the rule it breaks, <characteristic>/<subcharacteristic>/<function>/<rule>: a pending list matches it and the path, never the problem, so a problem can be reworded.',
      }),
    path: z
      .string()
      .meta({
        description:
          'The file or folder at fault, from the project root; "." for the project itself.',
      }),
    problem: z.string().meta({ description: 'What broke, in one sentence.' }),
    fix: z
      .string()
      .exactOptional()
      .meta({
        description:
          'The fix, when one is known; absent when several fit and see says where to choose.',
      }),
    see: z
      .string()
      .meta({
        description: 'Where to look: the note and its section, or the file, that states the rule.',
      }),
  })
  .readonly()
  .meta({ description: 'One failure of a check.' })

export type Failure = z.infer<typeof failureSchema>

/** A notice: a rule that has something to say and fails nothing, such as one that read nothing. */
export const noticeSchema = z
  .object({
    rule: z.string().meta({ description: 'The stable id of the rule it is about.' }),
    path: z
      .string()
      .meta({
        description:
          'The file or folder it is about, from the project root; "." for the project itself.',
      }),
    message: z.string().meta({ description: 'What the rule has to say.' }),
  })
  .readonly()
  .meta({ description: 'A notice: a rule that fails nothing, such as one that read nothing.' })

export type Notice = z.infer<typeof noticeSchema>

/** The fields of what a check reports: two ordered lists, kept apart because a runner prints them
 * in different places. */
export const checkResultShape = {
  failures: z
    .array(failureSchema)
    .readonly()
    .meta({ description: 'The failures, sorted by rule, then path.' }),
  notices: z.array(noticeSchema).readonly().meta({ description: 'The notices.' }),
}

export const checkResultSchema = z
  .object(checkResultShape)
  .readonly()
  .meta({ description: 'What a check reports.' })

export type CheckResult = z.infer<typeof checkResultSchema>

/** What a check's run makes of its pending list. */
export type MatchedList = {
  /** The failures the list names, found again: the check does not report them. */
  readonly listed: ReadonlyArray<Failure>
  /** The entries that no longer fail. */
  readonly fixed: ReadonlyArray<Pick<Failure, 'rule' | 'path'>>
  /** The entries a failure kept from being read: their rule did not run where they are. */
  readonly stopped: ReadonlyArray<Pick<Failure, 'rule' | 'path'>>
}

/** What a check's run gives the runner: what it reports, and beside it, when it read one, its list. */
export interface CheckRun extends CheckResult {
  readonly list?: MatchedList
}

/**
 * A check's tier in the pipeline (the fitness note, §2.2): a key failure fails the run, a relevant
 * one is reported without stopping it.
 */
export type Tier = 'key' | 'relevant'

/**
 * One check of a project, pointed at a ROOT rather than at the directory it
 * happens to be standing in — which is what makes it testable over a scratch
 * tree.
 *
 * A check REFUSES by returning failures and never by throwing. `runChecks`
 * guards a throw anyway, because one broken check must not
 * silence every other.
 */
export interface Check {
  readonly name: string
  /** The tier the owner confirmed for the function, its decisions' checklist-tier. */
  readonly tier: Tier
  /**
   * The packages the function applies to, from what each holds (AGENTS.md, "Every function runs
   * wherever it applies"); a check with none runs on the project.
   * The project's packages come too, for a fact that is the project's.
   */
  readonly appliesTo?: (applied: Package, packages: ReadonlyArray<Package>) => boolean
  /** False when the setup left the function out of this copy, no package of the project needing it. */
  readonly installed?: boolean
  /** Runs the check; `packages`, the folders it applies to, when the run computed them. */
  readonly run: (root: string, packages?: ReadonlyArray<string>) => Promise<CheckRun>
}

/** A package's folder, from the root, and its package.json. */
export type PackageManifest = { readonly path: string; readonly manifest: unknown }

/**
 * A package as a function's appliesTo reads it: with its own files, each from the root, those of a
 * package inside it left out.
 */
export interface Package extends PackageManifest {
  readonly files: ReadonlyArray<string>
}
