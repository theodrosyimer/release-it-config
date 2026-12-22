import { STRYKER_PARENT_CONFIG } from '@thyi/test-config'

export default {
  ...STRYKER_PARENT_CONFIG,
  mutate: [],
  tsconfigFile: 'tsconfig.json',
  vitest: { configFile: 'vitest.config.unit.ts' },
}
