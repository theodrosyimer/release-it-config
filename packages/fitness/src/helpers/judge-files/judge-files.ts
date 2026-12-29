/**
 * What a function that judges files shares with every other: the failure of an empty read, its
 * pending list applied, its findings kept to the scope, and the notice of each rule that read
 * nothing. The function gives its judgement alone.
 */
import { applyPendingList } from '#/helpers/apply-pending-list/apply-pending-list'
import type { StoppedRule } from '#/helpers/apply-pending-list/apply-pending-list'
import { isInScope } from '#/helpers/is-in-scope/is-in-scope'
import type { AtRisk, CheckResult, RuleBreach } from '#/runner/check/check'
import { createRuleFailure } from '#/runner/check/check'

/** A file of the project, its path from the project's root. */
export type JudgedFile = { readonly path: string; readonly text: string }

export interface JudgedInput<Rule extends string> {
  /** The files to judge, and those outside the scope a rule needs to resolve what it judges. */
  readonly sources: ReadonlyArray<JudgedFile>
  readonly pending: ReadonlyArray<{ readonly rule: Rule; readonly path: string }>
  /** A scoped run's folders: only what they hold is reported. */
  readonly scope?: ReadonlyArray<string>
}

/**
 * What a function found, each rule by its last word: its breaches, the rules that read nothing, and
 * those that did not run, each where and why.
 */
export type Judgement<Rule extends string> = {
  readonly breaches: ReadonlyArray<RuleBreach<Rule>>
  readonly unread: ReadonlyArray<Rule>
  readonly stopped?: ReadonlyArray<StoppedRule & { readonly rule: Rule }>
}

type Definition<Name extends string, Rule extends string, Empty extends string> = {
  /** The function's name, `<characteristic>/<subcharacteristic>/<function>`. */
  readonly name: Name
  readonly characteristicsByRule: Readonly<
    Record<`${Name}/${Rule | Empty | 'pending-entry-fixed'}`, AtRisk>
  >
  /** What each rule's notice says when it read nothing. */
  readonly nothingRead: Readonly<Record<Rule, string>>
  /** The rule and the problem of a check given no file. */
  readonly empty: { readonly rule: Empty; readonly problem: string }
}

/**
 * The result of a function that judges files.
 *
 * @param definition - The function's name, its rules' characteristics and its messages.
 * @param input - The files, the pending list and the scope, with what else the function reads.
 * @param judge - The function's judgement of the files.
 */
export const judgeFiles = <
  Name extends string,
  Rule extends string,
  Empty extends string,
  Input extends JudgedInput<string>,
>(
  { name, characteristicsByRule, nothingRead, empty }: Definition<Name, Rule, Empty>,
  input: Input,
  judge: (sources: ReadonlyArray<JudgedFile>, input: Input) => Judgement<Rule>,
): CheckResult => {
  // A scan that reads no file has missed the project rather than proven it clean
  if (input.sources.length === 0)
    return {
      failures: [
        createRuleFailure(characteristicsByRule, {
          rule: `${name}/${empty.rule}`,
          path: '.',
          problem: empty.problem,
          see: 'fitness-functions reference, §6.2, silent passes on empty matches',
        }),
      ],
      notices: [],
    }
  const { breaches, unread, stopped = [] } = judge(input.sources, input)
  const applied = applyPendingList(
    breaches
      .filter(({ path }) => isInScope(input.scope, path))
      .map((breach) =>
        createRuleFailure(characteristicsByRule, { ...breach, rule: `${name}/${breach.rule}` }),
      ),
    input.pending,
    (path) =>
      createRuleFailure(characteristicsByRule, {
        rule: `${name}/pending-entry-fixed`,
        path,
        problem: 'it is listed as pending and no longer fails',
        fix: 'remove it from the pending list',
        see: 'rules/new-convention-ships-with-its-check.md',
      }),
    stopped.map((rule) => ({ ...rule, rule: `${name}/${rule.rule}` })),
  )

  return {
    failures: applied.failures,
    // A rule that read nothing leaves a notice, never a failure
    notices: [
      ...applied.notices,
      ...unread.map((rule) => ({
        rule: `${name}/${rule}`,
        path: '.',
        message: `the rule read nothing: ${nothingRead[rule]}`,
      })),
    ],
  }
}
