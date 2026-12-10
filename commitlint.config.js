/**
 * The shared commitlint configuration every project's `commitlint.config.js` extends, read from
 * the installed package, as `.release-it.json` is. Its types are the shared release
 * configuration's own, read from `.release-it.json` beside it, so a commit type cannot be allowed
 * here and unknown to the release (or the reverse): `feat`, `fix`, `perf` and `revert` cut a
 * release, the others never do. Its other rules are edec's (owner, 2026-12-10: "edec's rules,
 * all").
 */
import { readFileSync } from "node:fs";

const releaseConfiguration = JSON.parse(
  readFileSync(new URL("./.release-it.json", import.meta.url), "utf8"),
);
const commitTypes = releaseConfiguration.plugins[
  "@release-it/conventional-changelog"
].preset.types.map((entry) => entry.type);

export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "type-enum": [2, "always", commitTypes],
    "subject-case": [2, "always", "lower-case"],
    "header-max-length": [2, "always", 50],
    "body-leading-blank": [2, "always"],
    "body-max-line-length": [2, "always", 72],
  },
};
