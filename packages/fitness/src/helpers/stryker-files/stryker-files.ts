/**
 * Which of a project's files are Stryker's, read by the functions that hold the mutation testing
 * with Stryker note's sandbox convention (delivery/verification/stryker-sandbox-removal and
 * stryker-signal-cleanup): its configurations, and the copies a sandbox left behind.
 */
import { basename } from 'node:path'

// The names of a Stryker configuration: those Stryker finds one by, 10.1.1's
// SUPPORTED_CONFIG_FILE_NAMES (dist/src/config/config-file-formats.js: stryker, .conf or .config,
// then its format), and the same with a qualifier, as a parent several packages spread
// (stryker.parent.conf.json); a record beside one (stryker.parent.conf.decisions.json) is none
const CONFIGURATION_NAME = /^\.?stryker(?:\.[^.]+)*\.(?:conf|config)\.(?:json|js|mjs|cjs)$/

/**
 * Whether a file sits under a folder whose name starts with a dot: a sandbox Stryker left
 * (.stryker-tmp/sandbox-<suffix>/) holds a copy of the package, its configuration and its
 * manifest among it, and git lists it when nothing ignores it. Every dot-folder, a property rather than a
 * named list (the Stryker note, "The sandbox": every tool that walks a tree leaves .stryker-tmp/
 * out).
 *
 * @param path - A file's path, from the project's root.
 */
export const isUnderDotFolder = (path: string): boolean =>
  path
    .split('/')
    .slice(0, -1)
    .some((folder) => folder.startsWith('.'))

/**
 * Whether a file of the project is a Stryker configuration, by its name and its folder.
 *
 * @param path - A file's path, from the project's root.
 */
export const isStrykerConfiguration = (path: string): boolean =>
  CONFIGURATION_NAME.test(basename(path)) && !isUnderDotFolder(path)
