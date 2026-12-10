/**
 * CHANGELOG.md kept out of the project's formatter: release-it writes it in a form oxfmt's check
 * refuses, so the first push after a release failed CI and skipped the next release
 * (renovate-config, 2026-12-10, `validate` on `e3eded4`).
 */
import { z } from "zod";

import { CHANGELOG_PATH } from "#/release/contracts/project-layout";

const oxfmtConfigurationSchema = z.looseObject({
  ignorePatterns: z.array(z.string()).optional(),
});

/** `.oxfmtrc.json` with CHANGELOG.md among its ignorePatterns; the same text when it already is. */
export const addToOxfmtIgnore = (text: string): string => {
  const configuration = oxfmtConfigurationSchema.parse(JSON.parse(text));
  const patterns = configuration.ignorePatterns ?? [];
  if (patterns.includes(CHANGELOG_PATH)) return text;
  return `${JSON.stringify({ ...configuration, ignorePatterns: [...patterns, CHANGELOG_PATH] }, null, 2)}\n`;
};

/** `.prettierignore` holding CHANGELOG.md; the same text when it already does. */
export const addToPrettierIgnore = (text: string | undefined): string => {
  if (text === undefined) return `${CHANGELOG_PATH}\n`;
  const lines = text.split("\n").map((line) => line.trim());
  if (lines.includes(CHANGELOG_PATH)) return text;
  const separator = text.length === 0 || text.endsWith("\n") ? "" : "\n";
  return `${text}${separator}${CHANGELOG_PATH}\n`;
};
