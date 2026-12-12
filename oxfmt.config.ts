import { oxfmtConfig } from '@thyi/oxc-config/oxfmt'
import { defineConfig } from 'oxfmt'

export default defineConfig({
  ...oxfmtConfig,
  ignorePatterns: ['CHANGELOG.md', 'templates'],
})
