/**
 * The review reminder (prd.json fitness/runner/review-reminder; AGENTS.md, "Each function is
 * reviewed at least once a year"): a temporal fitness function, as the fitness note's §2 names
 * it. Each function's decisions record the date of its last review; a run notices, never fails,
 * a function reviewed more than a year before it, or one whose decisions record no review.
 */
import { readFileSync } from 'node:fs'

import { z } from 'zod'

import type { Notice } from '#/runner/check/check'

// The part of a decisions file the reminder reads: each decision's id and its text
const decisionsSchema = z.array(z.object({ id: z.string(), decision: z.string() }))

/**
 * The date a function's decisions record for its last review: the `decision` of its `last-review`
 * record, an ISO date; none when the file holds no such record.
 *
 * @param decisionsFile - The function's decisions file.
 */
export const readLastReview = (decisionsFile: string): Temporal.PlainDate | undefined => {
  const decisions = decisionsSchema.parse(JSON.parse(readFileSync(decisionsFile, 'utf8')))
  const lastReview = decisions.find(({ id }) => id === 'last-review')

  return lastReview === undefined ? undefined : Temporal.PlainDate.from(lastReview.decision)
}

/** The rules of the reminder, each notice's stable id. */
export const REVIEW_REMINDER_RULES = [
  'runner/review-reminder/review-overdue',
  'runner/review-reminder/no-review-recorded',
] as const

/** The inputs the reminder reads, each with the scenarios where it reads nothing. */
export const REVIEW_REMINDER_INPUTS = [
  {
    input: "each function's decisions",
    emptyScenarios: ['A function whose decisions record no review'],
  },
] as const

/** A function and the date its decisions record for its last review, none when they record none. */
export type Review = { readonly name: string; readonly lastReview: Temporal.PlainDate | undefined }

// What a review does, the same words in every notice
const REVIEW_STEP =
  "review it with the fitness note's four questions (§3.6) and record the date in its last-review decision"

/**
 * The reminder's notices.
 *
 * @param reviews - Each function the run names and its last review.
 * @param today - The run's date.
 */
export const getReviewNotices = (
  reviews: ReadonlyArray<Review>,
  today: Temporal.PlainDate,
): Array<Notice> =>
  reviews.flatMap(({ name, lastReview }): Array<Notice> => {
    if (lastReview === undefined)
      return [
        {
          rule: 'runner/review-reminder/no-review-recorded',
          path: '.',
          message: `${name} records no review: ${REVIEW_STEP}`,
        },
      ]

    if (Temporal.PlainDate.compare(lastReview.add({ years: 1 }), today) >= 0) return []

    return [
      {
        rule: 'runner/review-reminder/review-overdue',
        path: '.',
        message: `${name} was last reviewed on ${lastReview.toString()}, more than a year ago: ${REVIEW_STEP}`,
      },
    ]
  })
