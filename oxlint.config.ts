import { baseIgnorePatterns, baseSettings, defaultConfig } from '@thyi/oxc-config'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [defaultConfig],
  ignorePatterns: baseIgnorePatterns,
  settings: baseSettings,
})
