/**
 * CHANGELOG.md kept out of the project's formatter: release-it writes it in a form oxfmt's check
 * refuses, so the first push after a release failed CI and skipped the next release
 * (renovate-config, 2026-12-10, `validate` on `e3eded4`).
 */
import { z } from "zod";

import { CHANGELOG_PATH } from "#/release/contracts/project-layout";
import { toJsonText } from "#/release/slices/set-up-project/json-text";

const oxfmtConfigurationSchema = z.looseObject({
  ignorePatterns: z.array(z.string()).optional(),
  printWidth: z.number().int().positive().optional(),
});

/** oxfmt's line width when its configuration sets none (oxc.rs, "Oxfmt-specific options"). */
const OXFMT_DEFAULT_PRINT_WIDTH = 100;

/** The line width the project's oxfmt prints JSON at: its `.oxfmtrc.json`'s, else oxfmt's own. */
export const getPrintWidth = (oxfmtConfiguration: string | undefined): number => {
  if (oxfmtConfiguration === undefined) return OXFMT_DEFAULT_PRINT_WIDTH;
  const { printWidth } = oxfmtConfigurationSchema.parse(JSON.parse(oxfmtConfiguration));
  return printWidth ?? OXFMT_DEFAULT_PRINT_WIDTH;
};

/** `.oxfmtrc.json` with CHANGELOG.md among its ignorePatterns; the same text when it already is. */
export const addToOxfmtIgnore = (text: string): string => {
  const configuration = oxfmtConfigurationSchema.parse(JSON.parse(text));
  const patterns = configuration.ignorePatterns ?? [];
  if (patterns.includes(CHANGELOG_PATH)) return text;
  return toJsonText(
    { ...configuration, ignorePatterns: [...patterns, CHANGELOG_PATH] },
    getPrintWidth(text),
  );
};

/** `.prettierignore` holding CHANGELOG.md; the same text when it already does. */
export const addToPrettierIgnore = (text: string | undefined): string => {
  if (text === undefined) return `${CHANGELOG_PATH}\n`;
  const lines = text.split("\n").map((line) => line.trim());
  if (lines.includes(CHANGELOG_PATH)) return text;
  const separator = text.length === 0 || text.endsWith("\n") ? "" : "\n";
  return `${text}${separator}${CHANGELOG_PATH}\n`;
};
