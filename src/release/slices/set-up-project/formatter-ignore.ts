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

const CHANGELOG_ENTRY = `'${CHANGELOG_PATH}'`;

/** An array that fits on one line, as oxfmt prints it: kept there, else one entry per line. */
const printIgnorePatterns = (indent: string, entries: string[]): string => {
  const line = `${indent}ignorePatterns: [${entries.join(", ")}],`;
  if (line.length <= OXFMT_DEFAULT_PRINT_WIDTH) return line;
  return [
    `${indent}ignorePatterns: [`,
    ...entries.map((entry) => `${indent}  ${entry},`),
    `${indent}],`,
  ].join("\n");
};

/**
 * `oxfmt.config.ts` as `oxc-config setup` writes it, with CHANGELOG.md last among its
 * ignorePatterns: on their one line, or on its own line before the array's closing one, or in a
 * new ignorePatterns after the preset's spread. The same text when it already lists it.
 */
export const addToOxfmtConfigurationModule = (text: string): string => {
  if (text.includes(CHANGELOG_ENTRY)) return text;
  const oneLine = /^( *)ignorePatterns: \[(.+)\],$/m.exec(text);
  if (oneLine !== null) {
    const [line, indent = "", entries = ""] = oneLine;
    return text.replace(
      line,
      printIgnorePatterns(indent, [...entries.split(", "), CHANGELOG_ENTRY]),
    );
  }
  const opening = /^( *)ignorePatterns: \[\n/m.exec(text);
  if (opening !== null) {
    const indent = opening[1] ?? "";
    const closing = text.indexOf(`\n${indent}],`, opening.index);
    return `${text.substring(0, closing)}\n${indent}  ${CHANGELOG_ENTRY},${text.substring(closing)}`;
  }
  return text.replace(
    /^( *)\.\.\.oxfmtConfig,\n/m,
    (spread: string, indent: string) => `${spread}${indent}ignorePatterns: [${CHANGELOG_ENTRY}],\n`,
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
