/**
 * Two texts in code-unit order, never a locale's collation, which a runtime upgrade can change
 * (CLAUDE.md: a byte-stable artifact orders by code unit).
 */
export const compareCodeUnits = (first: string, second: string): number => {
  if (first < second) return -1

  return first > second ? 1 : 0
}
