/**
 * The package's public contract: the commands a set-up project runs, through its command line
 * (`COMMAND_LINE`), and the paths they read and write. The configuration a project extends is
 * `.release-it.json`, and the layers over it in `targets/`.
 */
export * from '#/release/contracts/command-line'
export * from '#/release/contracts/get-contract-json-schemas'
export * from '#/release/contracts/project-layout'
