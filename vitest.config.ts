import { defineConfig } from 'vitest/config'

// Every resolver selects the source condition: Vitest runs tests through the
// SSR resolver, which reads its own conditions.
const SOURCE_CONDITIONS = ['@repo/source', 'node', 'import', 'default']

export default defineConfig({
  resolve: { conditions: SOURCE_CONDITIONS },
  ssr: { resolve: { conditions: SOURCE_CONDITIONS } },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Most tests start a program (git, oxfmt, the command itself): the integration level's budget
    // of @thyi/test-config, since Vitest's 5 s is passed on a loaded machine
    testTimeout: 30_000,
  },
})
