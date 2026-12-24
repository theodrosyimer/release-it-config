/**
 * A monorepo's compiled output between the jobs of its workflows: the `dist` of every package in one
 * archive, which keeps each in its place, since `actions/upload-artifact` drops the folders its paths
 * share. The archive sits in the runner's temporary folder, so the release's tree stays clean.
 */
import { type Document, type YAMLSeq, isMap } from 'yaml'

const STEP = {
  archive: 'Archive compiled output',
  upload: 'Upload compiled output',
  download: 'Download compiled output',
  unpack: 'Unpack compiled output',
} as const

const ARCHIVE_RUN =
  'find . -type d -name node_modules -prune -o -type d -name dist -prune -print | tar --create --file "$RUNNER_TEMP/compiled-output.tar" --files-from -'

const UNPACK_RUN = 'tar --extract --file "$RUNNER_TEMP/compiled-output.tar"'

const findStep = (steps: YAMLSeq, name: string): number =>
  steps.items.findIndex((step) => isMap(step) && step.get('name') === name)

const createStep = (document: Document, step: Record<string, unknown>) => {
  const node = document.createNode(step)
  node.spaceBefore = true

  return node
}

/** The steps of a job, the archive made before it is uploaded, and unpacked once downloaded. */
export const archiveCompiledOutput = (document: Document, steps: YAMLSeq): void => {
  const upload = findStep(steps, STEP.upload)
  const uploadStep = steps.items[upload]

  if (isMap(uploadStep)) {
    uploadStep.setIn(['with', 'path'], '${{ runner.temp }}/compiled-output.tar')
    steps.items.splice(upload, 0, createStep(document, { name: STEP.archive, run: ARCHIVE_RUN }))
  }

  const download = findStep(steps, STEP.download)
  const downloadStep = steps.items[download]

  if (!isMap(downloadStep)) return
  downloadStep.setIn(['with', 'path'], '${{ runner.temp }}')
  // The release downloads only the commit CI tested: the unpacking follows the same condition
  const condition = downloadStep.get('if')
  steps.items.splice(
    download + 1,
    0,
    createStep(document, {
      name: STEP.unpack,
      ...(condition !== undefined && { if: condition }),
      run: UNPACK_RUN,
    }),
  )
}
