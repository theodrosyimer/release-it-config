/** What a prd.json holds, as the functions that link a test to its spec read it. */
import { z } from 'zod'

const SliceSchema = z.object({
  id: z.string(),
  status: z.string(),
  acceptanceCriteria: z.array(z.object({ scenario: z.string() })),
  guarantees: z.record(z.string(), z.array(z.string())).optional(),
})

// A chapter holds its slices and sub-chapters, each a chapter: the getter is the form Zod requires
// of a recursive schema
const ChapterSchema = z.object({
  slices: z.array(SliceSchema),
  get subChapters() {
    return z.array(ChapterSchema).optional()
  },
})

type Chapter = z.infer<typeof ChapterSchema>

// An invariant and the records of the slices of its context: slice id → "held" | "n/a — <reason>"
const InvariantSchema = z.object({
  id: z.string(),
  statement: z.string(),
  slices: z.record(z.string(), z.string()),
})

/**
 * A prd.json. A context folder's may hold invariants and no chapter (the prd skill's prd-format.md,
 * "Invariants"); one holding neither is of another shape.
 */
export const PrdSchema = z
  .object({
    chapters: z.array(ChapterSchema).optional(),
    invariants: z.array(InvariantSchema).optional(),
  })
  .refine((prd) => prd.chapters !== undefined || prd.invariants !== undefined)

/** The slices of a chapter and, one after the other, of its sub-chapters. */
export const getChapterSlices = (chapter: Chapter): Array<z.infer<typeof SliceSchema>> => [
  ...chapter.slices,
  ...(chapter.subChapters ?? []).flatMap(getChapterSlices),
]
