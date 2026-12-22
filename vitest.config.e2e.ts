import { createE2EProject } from '@thyi/test-config'

export default createE2EProject({
  name: 'release-it-config-e2e',
  root: import.meta.dirname,
  include: ['src/**/*.e2e.test.ts'],
})
