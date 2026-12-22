import { getTddTestReport } from '@thyi/test-config'
import { coverageConfigDefaults, defineConfig } from 'vitest/config'

const reporters = process.env['CI'] ? ['default', 'github-actions'] : ['default']

export default defineConfig({
  // Every resolver selects the source condition: the projects through their factories, the root
  // graph through this copy
  resolve: { conditions: ['@repo/source'] },
  test: {
    reporters,
    // The report the tdd plugin reads: Vitest takes a run's reporters from this config alone,
    // never from a project's, so a run through it, test:related's, writes the report here
    ...getTddTestReport('root'),
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage',
      reporter: ['text', 'html', 'lcov'],
      exclude: [
        ...coverageConfigDefaults.exclude,
        '**/*.config.ts',
        '**/fixtures/**',
        '**/generated/**',
      ],
    },
    projects: ['vitest.config.unit.ts', 'vitest.config.integration.ts', 'vitest.config.e2e.ts'],
  },
})
