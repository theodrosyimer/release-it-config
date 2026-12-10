/**
 * The project's GitHub Actions workflows, as the setup reads them: which ones are CI (they run on
 * push and on pull requests), the name the release's `workflow_run` trigger takes for each, and
 * the action digests they pin.
 */
import { parse } from "yaml";
import { z } from "zod";

import { RELEASE_WORKFLOW_PATH, WORKFLOWS_FOLDER_PATH } from "#/release/contracts/project-layout";
import type { ProjectPort } from "#/release/slices/set-up-project/project.port";

const workflowSchema = z.looseObject({
  name: z.string().optional(),
  on: z.unknown(),
});

export type ProjectWorkflow = {
  path: string;
  /** What `workflow_run` names it by: its `name`, or its path when it has none. */
  name: string;
  isCi: boolean;
  text: string;
};

/** A workflow's `on`, as its event names: a string, a list, or a map keyed by event. */
const getEventNames = (on: unknown): string[] => {
  if (typeof on === "string") return [on];
  const asList = z.array(z.string()).safeParse(on);
  if (asList.success) return asList.data;
  const asMap = z.record(z.string(), z.unknown()).safeParse(on);
  if (asMap.success) return Object.keys(asMap.data);
  return [];
};

const isWorkflowFile = (name: string): boolean => /\.ya?ml$/.test(name);

/** Every workflow of the project; the release workflow's text only for its pins. */
export const readProjectWorkflows = (project: ProjectPort): ProjectWorkflow[] =>
  project
    .listFiles(WORKFLOWS_FOLDER_PATH)
    .filter(isWorkflowFile)
    .flatMap((file) => {
      const path = `${WORKFLOWS_FOLDER_PATH}/${file}`;
      const text = project.readText(path);
      if (text === undefined) return [];
      const workflow = workflowSchema.parse(parse(text));
      const events = getEventNames(workflow.on);
      const isReleaseWorkflow = path === RELEASE_WORKFLOW_PATH || file === "release.yaml";
      return [
        {
          path,
          name: workflow.name ?? path,
          isCi: !isReleaseWorkflow && events.includes("push") && events.includes("pull_request"),
          text,
        },
      ];
    });

const PINNED_ACTION_PATTERN = /(uses:\s*)([\w.-]+\/[\w./-]+)@([0-9a-f]{40})([ \t]*#[^\n]*)?/g;

/** Each action the workflows pin to a commit digest: its digest and the comment naming its release. */
export const getActionPins = (workflows: ProjectWorkflow[]): Map<string, string> => {
  const pins = new Map<string, string>();
  for (const workflow of workflows)
    workflow.text.replace(
      PINNED_ACTION_PATTERN,
      (whole, _uses: string, action: string, digest: string, comment: string | undefined) => {
        pins.set(action, `${digest}${comment ?? ""}`);
        return whole;
      },
    );
  return pins;
};

const FROZEN_INSTALL_PATTERN =
  /^(\s*(?:-\s+)?run:\s*)pnpm (?:install|i) --frozen-lockfile[ \t]*$/gm;

/** A workflow whose `pnpm install --frozen-lockfile` steps are `pnpm ci` (owner, 2026-12-10). */
export const useCleanInstall = (text: string): string =>
  text.replace(FROZEN_INSTALL_PATTERN, "$1pnpm ci");

/** The template's pins replaced by the project's, for every action the project pins. */
export const usePins = (template: string, pins: ReadonlyMap<string, string>): string =>
  template.replace(PINNED_ACTION_PATTERN, (whole, uses: string, action: string) => {
    const pin = pins.get(action);
    return pin === undefined ? whole : `${uses}${action}@${pin}`;
  });
