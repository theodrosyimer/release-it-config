# Changelog

## [7.0.2](https://github.com/theodrosyimer/release-it-config/compare/7.0.1...7.0.2) (2026-12-31)

### 🐛 Bug Fixes

* **deps:** update dependencies ([#19](https://github.com/theodrosyimer/release-it-config/issues/19)) ([73751ef](https://github.com/theodrosyimer/release-it-config/commit/73751ef608fed8e2f1161786ecb686d6f70a22df))

## [7.0.1](https://github.com/theodrosyimer/release-it-config/compare/7.0.0...7.0.1) (2026-12-30)

### 🐛 Bug Fixes

* **deps:** update thyi packages ([#14](https://github.com/theodrosyimer/release-it-config/issues/14)) ([7d99557](https://github.com/theodrosyimer/release-it-config/commit/7d99557e02bfb157f74dcff03d991efb5b6ca39a))

## [7.0.0](https://github.com/theodrosyimer/release-it-config/compare/6.2.0...7.0.0) (2026-12-29)

### ⚠ BREAKING CHANGES

* project setup and package publish are no longer
  commands of this package.

### ♻️ Code Refactoring

* keep the preset, move the setup out ([a94f9d0](https://github.com/theodrosyimer/release-it-config/commit/a94f9d030956088644e5486cc4c1e00922e525fb))

## [6.2.0](https://github.com/theodrosyimer/release-it-config/compare/6.1.0...6.2.0) (2026-12-25)

### ✨ Features

* end a project's releases with --ci-only ([91c75b2](https://github.com/theodrosyimer/release-it-config/commit/91c75b254b1945ab4acc1c3437f309e090a4115b))
* hold the ci of a project never released ([939c02e](https://github.com/theodrosyimer/release-it-config/commit/939c02ea12fb1e6d82a4b7d5967293085f2a5f52))
* know the workflows that are mine ([43def24](https://github.com/theodrosyimer/release-it-config/commit/43def24cebf3ef301aa24dfd04e5178ee78976a2))
* set up the ci of a project never released ([7c5450f](https://github.com/theodrosyimer/release-it-config/commit/7c5450f20e2cb427cbbba09d2330056f35caeeb7))

### 🐛 Bug Fixes

* name no project of mine in what it writes ([7434196](https://github.com/theodrosyimer/release-it-config/commit/7434196810edfd1b6f5ff001d98b5b225894f775))

### 📚 Documentation

* **prd:** give each slice its category ([e19563c](https://github.com/theodrosyimer/release-it-config/commit/e19563ce8c4c35e894016f0122151e95a37f8a64))
* **prd:** match the scenarios to the code ([786bf6f](https://github.com/theodrosyimer/release-it-config/commit/786bf6f4c3b3214bf277e2a1c10275f45b09c474))
* **prd:** say any package, any app ([4638030](https://github.com/theodrosyimer/release-it-config/commit/4638030a5a72c5b57388695890246b93ee9005ff))
* **prd:** specify the end of a release ([0c7cc0b](https://github.com/theodrosyimer/release-it-config/commit/0c7cc0b04d6285b5c39081dadd7cc7eeab3a30aa))
* **prd:** specify the setup of a ci alone ([3f63c2a](https://github.com/theodrosyimer/release-it-config/commit/3f63c2aa35d8a383f6ced546ec0c6709b3765c83))
* **prd:** specify what a workflow of mine is ([37f20fb](https://github.com/theodrosyimer/release-it-config/commit/37f20fba98629803ebd71d8846afc12e8facfcab))

### ♻️ Code Refactoring

* keep a zod object loose only when used ([f7685a3](https://github.com/theodrosyimer/release-it-config/commit/f7685a37bd4f8a1e65da4b251ac01d2118dc75c2))

## [6.1.0](https://github.com/theodrosyimer/release-it-config/compare/6.0.3...6.1.0) (2026-12-23)

### ✨ Features

* **ci:** skip the ci for documents alone ([c246ceb](https://github.com/theodrosyimer/release-it-config/commit/c246ceb40a1a8463685c4cca3ecdf5ca85b188e1))
* keep private in line with the target ([9cb8ca6](https://github.com/theodrosyimer/release-it-config/commit/9cb8ca6cf5744051eaaa30d392cd89362c67e241))

### 🐛 Bug Fixes

* **ci:** fail a release git cannot compare, check all npm takes ([0450a8e](https://github.com/theodrosyimer/release-it-config/commit/0450a8ed68d2ad21f2bca099042751574a9a97fa))
* **ci:** read the documents as github reads them ([d790697](https://github.com/theodrosyimer/release-it-config/commit/d790697a418fc1f7e01d00cb0cda1d1fbee78d62))
* **ci:** refuse a + in a checked document, by name ([95cbded](https://github.com/theodrosyimer/release-it-config/commit/95cbdede0c0470c08ec2739aa946d5061964036b))
* **ci:** take plain paths for documents, never patterns ([c994f87](https://github.com/theodrosyimer/release-it-config/commit/c994f87a7216b7b0334b13e7f5a77656fd2b64f6))
* take back the literal slice ids, stay on test-config 1.0.1 ([6fba017](https://github.com/theodrosyimer/release-it-config/commit/6fba017760699b23ee24e8062a192340e5cb2dba))

### 📚 Documentation

* declare the mit licence ([9ac400d](https://github.com/theodrosyimer/release-it-config/commit/9ac400dd8130244ff036b33061a41f488bf7315d))

### ♻️ Code Refactoring

* run the command line on @thyi/command-line ([460bc7f](https://github.com/theodrosyimer/release-it-config/commit/460bc7f3283384dea79f3031be6260e682c01e62))

## [6.0.3](https://github.com/theodrosyimer/release-it-config/compare/6.0.2...6.0.3) (2026-12-22)

### 🐛 Bug Fixes

* **ci:** run once for each commit ([1b7fd79](https://github.com/theodrosyimer/release-it-config/commit/1b7fd7974955da84dbf1a2e08b53aa002e95ba64))

## [6.0.2](https://github.com/theodrosyimer/release-it-config/compare/6.0.1...6.0.2) (2026-12-22)

### 🐛 Bug Fixes

* **setup:** refuse what it would overwrite or lose ([ed49f13](https://github.com/theodrosyimer/release-it-config/commit/ed49f139edb09e4af7588b58b08de3a6a5dccd8f))

## [6.0.1](https://github.com/theodrosyimer/release-it-config/compare/6.0.0...6.0.1) (2026-12-22)

### 🐛 Bug Fixes

* **setup:** leave the fitness copy out of a workspace ([1c2f7a2](https://github.com/theodrosyimer/release-it-config/commit/1c2f7a22e5edd46a2824e28c90d20f63d4c6c68f))

## [6.0.0](https://github.com/theodrosyimer/release-it-config/compare/5.2.0...6.0.0) (2026-12-22)

### ⚠ BREAKING CHANGES

* `setup` and `publish` answer a usage error. Run
  `pnpm dlx @thyi/release-it-config project setup` again in a project: it
  writes the new command into its release:first-publish script.

### ✨ Features

* name every command by a noun and a verb ([30b452b](https://github.com/theodrosyimer/release-it-config/commit/30b452b633eb5dd537a1c3c4c88621ddd9ab783f))

## [5.2.0](https://github.com/theodrosyimer/release-it-config/compare/5.1.0...5.2.0) (2026-12-22)

### ✨ Features

* fix each day the vulnerabilities Renovate cannot ([d80a01c](https://github.com/theodrosyimer/release-it-config/commit/d80a01c9b39789fa092f3645e50bec4b4466166d))

### 📚 Documentation

* name oxc-config's setup by its new command ([df4468d](https://github.com/theodrosyimer/release-it-config/commit/df4468df02476dff80ebc54aa3e1762bab6eec3e))

## [5.1.0](https://github.com/theodrosyimer/release-it-config/compare/5.0.0...5.1.0) (2026-12-22)

### ✨ Features

* write a monorepo its CI workflow ([af48d6b](https://github.com/theodrosyimer/release-it-config/commit/af48d6b1e33011093335eb1e7b8659db8a2bb4f1))

## [5.0.0](https://github.com/theodrosyimer/release-it-config/compare/4.3.2...5.0.0) (2026-12-22)

### ⚠ BREAKING CHANGES

* a refusal goes to standard output, not standard error,
  and a step that failed on npm exits with 1, not 3. A package that
  records its contract needs @thyi/contract 2, whose commands the CI the
  setup writes calls.

### ✨ Features

* answer in json, as contract 2 does ([8347339](https://github.com/theodrosyimer/release-it-config/commit/834733920c273743b90abc15c36d8ed73d532799))

### 🐛 Bug Fixes

* call the names contract 2 gives its commands ([5a3f9a4](https://github.com/theodrosyimer/release-it-config/commit/5a3f9a47a0bcb5141bbe5bb0d38a8e8896954713))

## [4.3.2](https://github.com/theodrosyimer/release-it-config/compare/4.3.1...4.3.2) (2026-12-22)

### 🐛 Bug Fixes

* publish with provenance or not at all ([b00b570](https://github.com/theodrosyimer/release-it-config/commit/b00b5705457a8c8659666749b0305457721b1fe5))

## [4.3.1](https://github.com/theodrosyimer/release-it-config/compare/4.3.0...4.3.1) (2026-12-22)

### 🐛 Bug Fixes

* publish a release main has moved past ([9107486](https://github.com/theodrosyimer/release-it-config/commit/910748654d5be439824a25b6af02d4c64a23d66f))

### 📚 Documentation

* say the contract workflow is optional ([4c6e586](https://github.com/theodrosyimer/release-it-config/commit/4c6e586831c2d4fa6e24b625689c7d580e1e17ea))

## [4.3.0](https://github.com/theodrosyimer/release-it-config/compare/4.2.0...4.3.0) (2026-12-22)

### ✨ Features

* check the contract reference in the CI it writes ([aeeb430](https://github.com/theodrosyimer/release-it-config/commit/aeeb430d160b3b2cbf760798ec2c51e79a8c487a))

### 🐛 Bug Fixes

* write test-config its own CI workflow ([d290d3e](https://github.com/theodrosyimer/release-it-config/commit/d290d3e11f948ca5db9f679f4af3ca820ee9adba))

## [4.2.0](https://github.com/theodrosyimer/release-it-config/compare/4.1.0...4.2.0) (2026-12-22)

### ✨ Features

* test the compiled output in CI ([b16ea0f](https://github.com/theodrosyimer/release-it-config/commit/b16ea0ff464425d7dfd5e3f4f39056458d6fafc2))

## [4.1.0](https://github.com/theodrosyimer/release-it-config/compare/4.0.1...4.1.0) (2026-12-22)

### ✨ Features

* publish the release npm does not hold ([f533bd9](https://github.com/theodrosyimer/release-it-config/commit/f533bd9a69674717d8a768b3a04f39b0685fe533))
* stamp each skill with the new version ([df7eebb](https://github.com/theodrosyimer/release-it-config/commit/df7eebb629abc1ed9141a657f12c075602874d64))

## [4.0.1](https://github.com/theodrosyimer/release-it-config/compare/4.0.0...4.0.1) (2026-12-22)

### 🐛 Bug Fixes

* drop the npm note for GitHub Packages ([2c04997](https://github.com/theodrosyimer/release-it-config/commit/2c04997ec2688e50d7cc56d709a427480b88274e))
* show why npm refuses a release ([45fee92](https://github.com/theodrosyimer/release-it-config/commit/45fee92a2a54105f04392b1137e9046a390d8458))

## [4.0.0](https://github.com/theodrosyimer/release-it-config/compare/3.1.2...4.0.0) (2026-12-22)

### ⚠ BREAKING CHANGES

* COMMAND_LINE records each command with its options and
  its usage, no longer its arguments; its details moved to inDetail.

### ✨ Features

* read the command words with contract ([de723fa](https://github.com/theodrosyimer/release-it-config/commit/de723fa643d55fa5104bce89cdc91def43764c6a))

### 🐛 Bug Fixes

* publish a manifest naming shipped files ([b4141a4](https://github.com/theodrosyimer/release-it-config/commit/b4141a4c1a053b69f995c0e28a175ce2e1cf7e9f))

## [3.1.2](https://github.com/theodrosyimer/release-it-config/compare/3.1.1...3.1.2) (2026-12-22)

### 🐛 Bug Fixes

* set up a project fitness has not ([8a14ccf](https://github.com/theodrosyimer/release-it-config/commit/8a14ccfa446968757ac9de9d7a135830c36d2d3d))

## [3.1.1](https://github.com/theodrosyimer/release-it-config/compare/3.1.0...3.1.1) (2026-12-21)

### 🐛 Bug Fixes

* name every target in the usage ([f9a0a5e](https://github.com/theodrosyimer/release-it-config/commit/f9a0a5e7c007661fee9c83af743079fd39acdc74))

### 📚 Documentation

* rewrite the docs and the contract in my words ([b37de2a](https://github.com/theodrosyimer/release-it-config/commit/b37de2a3e7037c2e0247b4eb79e1dcd691601a77))
* rewrite the README in my own words ([18dfbf1](https://github.com/theodrosyimer/release-it-config/commit/18dfbf1e28b835a0cbe2b9cf5e3cd042f7174f86))

## [3.1.0](https://github.com/theodrosyimer/release-it-config/compare/3.0.0...3.1.0) (2026-12-21)

### ✨ Features

* keep the action digests of the setup's CI workflow ([39611c7](https://github.com/theodrosyimer/release-it-config/commit/39611c77675dd3ac9c39f718e3b0ffdd025939a0))
* release only the commit CI tested ([fb26b6f](https://github.com/theodrosyimer/release-it-config/commit/fb26b6faf80d8e5adac1321e79ab2dcb5a972c62))
* write a single package's CI workflow ([d1a0098](https://github.com/theodrosyimer/release-it-config/commit/d1a00989bcc88808542f6594d86021f14b1efe23))

### 🐛 Bug Fixes

* run the first publish again safely ([3abc660](https://github.com/theodrosyimer/release-it-config/commit/3abc6601eb4a13476857d72bc3b4c61aba9df84d))
* say when npm does not list a release yet ([e3851c6](https://github.com/theodrosyimer/release-it-config/commit/e3851c6e190f0f30370b03b3e4c43fd98a8123f2))

### 📚 Documentation

* write the README, the docs and the contract in my own voice ([440f76a](https://github.com/theodrosyimer/release-it-config/commit/440f76a3a9746a074b9acccbbc0bfef8d5ffd6b7))

### ♻️ Code Refactoring

* rebuild the CI workflow's code test by test ([dada7cb](https://github.com/theodrosyimer/release-it-config/commit/dada7cb7284ec2c84935003b048505616b331ef9))

## [3.0.0](https://github.com/theodrosyimer/release-it-config/compare/2.0.1...3.0.0) (2026-12-20)

### ⚠ BREAKING CHANGES

* a re-run of a project that publishes to npm needs
  --target npm, where it kept publishing without it.

### ✨ Features

* a monorepo publishes to GitHub Packages ([f7df61c](https://github.com/theodrosyimer/release-it-config/commit/f7df61ca6fe90e3a1de4c5f03bab2d24086787ec))
* guard the GitHub Packages target ([5111d9a](https://github.com/theodrosyimer/release-it-config/commit/5111d9aa0000a9c46f922768aad6a63d82dbd93a))
* publish to GitHub Packages ([3c91172](https://github.com/theodrosyimer/release-it-config/commit/3c91172ea165623fead1393b9f98142f2a06e64c))
* publishing is named on every run ([f9dc817](https://github.com/theodrosyimer/release-it-config/commit/f9dc8178fa8898d67cc4b965fe26e3718860ec6e))

### 📚 Documentation

* publishing is named on every run ([ff91048](https://github.com/theodrosyimer/release-it-config/commit/ff9104827c346c5ea0985a04d7122e506ecc65e9))
* **release:** specify the GitHub Packages target ([5ad5605](https://github.com/theodrosyimer/release-it-config/commit/5ad5605c866d72ce593638dd62e1718c0dd0efbe))
* the GitHub Packages target is done ([a9d90fa](https://github.com/theodrosyimer/release-it-config/commit/a9d90fa4c9ffa02fb8c9f3f3b8bfb40de3825c2d))
* the test scripts are test-config's ([a7c50e9](https://github.com/theodrosyimer/release-it-config/commit/a7c50e99951acf3a7950131656d4673a2c2c3dd4))
* validate with prd spec validate ([7ed0b6b](https://github.com/theodrosyimer/release-it-config/commit/7ed0b6b9505c089721dfb15d192452b3dc389835))

## [2.0.1](https://github.com/theodrosyimer/release-it-config/compare/2.0.0...2.0.1) (2026-12-18)

### 🐛 Bug Fixes

* print written files with the project's oxfmt ([e71f836](https://github.com/theodrosyimer/release-it-config/commit/e71f836ed45eb8ea6916d4ae5233c97408f39cd3))

### 📚 Documentation

* the setup gives tools their pipeline too ([a847fcb](https://github.com/theodrosyimer/release-it-config/commit/a847fcba12bd73ec3c0d7ae6a8589af0358b49d8))
* validate through the prd skill's entry point ([1e58ac1](https://github.com/theodrosyimer/release-it-config/commit/1e58ac18f3cb30930592bb4e16ffdfaa603925e7))

## [2.0.0](https://github.com/theodrosyimer/release-it-config/compare/1.4.0...2.0.0) (2026-12-12)

### ⚠ BREAKING CHANGES

* the package no longer ships commitlint.config.js, and
  setup refuses --git-hooks and --no-git-hooks as unknown options. A
  commitlint.config.mjs extending ./node_modules/@thyi/release-it-config/
  commitlint.config.js stops working: run oxc-config setup 4.6.0 or later
  first, which replaces it with its commitlint preset.

### ✨ Features

* leave the git hooks to oxc-config setup ([a8248bd](https://github.com/theodrosyimer/release-it-config/commit/a8248bd660e1eba1329450c8d2a321e719208db5))

## [1.4.0](https://github.com/theodrosyimer/release-it-config/compare/1.3.1...1.4.0) (2026-12-12)

### ✨ Features

* name an npm package's GitHub repository ([48e7f83](https://github.com/theodrosyimer/release-it-config/commit/48e7f83723351ba31be05b222261cbaa757d2ca0))

## [1.3.1](https://github.com/theodrosyimer/release-it-config/compare/1.3.0...1.3.1) (2026-12-12)

### 🐛 Bug Fixes

* no .prettierignore in a project oxfmt formats ([cb732a6](https://github.com/theodrosyimer/release-it-config/commit/cb732a6000da79eb2b77c8b70b60a4208d00991f))

## [1.3.0](https://github.com/theodrosyimer/release-it-config/compare/1.2.1...1.3.0) (2026-12-12)

### ✨ Features

* list an npm package's files from its entries ([1de081f](https://github.com/theodrosyimer/release-it-config/commit/1de081f3f5e1459cfd0b8e317cf5d561017fc7fe))

### 🐛 Bug Fixes

* drop the first-publish script with npm ([14a6070](https://github.com/theodrosyimer/release-it-config/commit/14a607024bf64a09738dc7a0baff3f2892733510))

### 📚 Documentation

* record that the setup owns a library's CI ([31344f1](https://github.com/theodrosyimer/release-it-config/commit/31344f1033c2cf0ae394c33b00e1204169c33d3a))

## [1.2.1](https://github.com/theodrosyimer/release-it-config/compare/1.2.0...1.2.1) (2026-12-12)

### 🐛 Bug Fixes

* read the project's own repository in a hook ([978279f](https://github.com/theodrosyimer/release-it-config/commit/978279f71fe84b39dae24293227035b297082b86))

## [1.2.0](https://github.com/theodrosyimer/release-it-config/compare/1.1.2...1.2.0) (2026-12-11)

### ✨ Features

* set git hooks up in git's own folder ([682125f](https://github.com/theodrosyimer/release-it-config/commit/682125f6209183b7cf4643d075f5163e9f846db9))

### 🐛 Bug Fixes

* quote the release workflow as oxfmt does ([c0bc358](https://github.com/theodrosyimer/release-it-config/commit/c0bc35877537c48bced95237c8090fd8d768e71e))

### 📚 Documentation

* cite the release noise, not a deleted log ([29537bf](https://github.com/theodrosyimer/release-it-config/commit/29537bfbecab99ebd6490ccb9d288f99c4cc4857))
* record that the git hooks leave this setup ([4b1182d](https://github.com/theodrosyimer/release-it-config/commit/4b1182d52c7779a2134ac51ed13c8d0fba7bfd93))

## [1.1.2](https://github.com/theodrosyimer/release-it-config/compare/1.1.1...1.1.2) (2026-12-11)

### 🐛 Bug Fixes

* keep the changelog out of oxfmt.config.ts ([091c35d](https://github.com/theodrosyimer/release-it-config/commit/091c35dabd783ff75c1742e16256517864de78be))

## [1.1.1](https://github.com/theodrosyimer/release-it-config/compare/1.1.0...1.1.1) (2026-12-10)

### 🐛 Bug Fixes

* run lint-staged wherever it is installed ([a390e94](https://github.com/theodrosyimer/release-it-config/commit/a390e94e0823021f698a0286976cb412c48dd2a8))

## [1.1.0](https://github.com/theodrosyimer/release-it-config/compare/1.0.6...1.1.0) (2026-12-10)

### ✨ Features

* git hooks with lint-staged and commitlint ([38ce6f4](https://github.com/theodrosyimer/release-it-config/commit/38ce6f4be0d66193903e605c024ea856b0a18e55))

## [1.0.6](https://github.com/theodrosyimer/release-it-config/compare/1.0.5...1.0.6) (2026-12-10)

### 🐛 Bug Fixes

* the pre-commit hook refuses a commit a check rewrote, naming the check ([23f9db0](https://github.com/theodrosyimer/release-it-config/commit/23f9db0a95e64bd11f87c28970e6f289c3cea575))

### 📚 Documentation

* **handoff:** the hook rework's commit after the rebase, and 1.0.5 ([6d0f3dd](https://github.com/theodrosyimer/release-it-config/commit/6d0f3dd8c8f39fc793b21c9e80516b04760c3a03))
* **handoff:** the releases of the two hook fixes ([bf7a806](https://github.com/theodrosyimer/release-it-config/commit/bf7a806480b57617cbee7996fde13c1b7d2473b6))

## [1.0.5](https://github.com/theodrosyimer/release-it-config/compare/1.0.4...1.0.5) (2026-12-10)

### 🐛 Bug Fixes

* the pre-commit hook leaves out CI steps that rewrite files ([25f2ed5](https://github.com/theodrosyimer/release-it-config/commit/25f2ed57230abfb9b71b991750f79e2d05db1301))

### 📚 Documentation

* **handoff:** the hook fix's commit after the rebase ([090df49](https://github.com/theodrosyimer/release-it-config/commit/090df49dc4ebdfb8f6d1d2187a22c1420dc4acb0))
* oxc-config and eslint-config are set up; webcapt next ([6be6413](https://github.com/theodrosyimer/release-it-config/commit/6be6413dc2667afb17a6c6a0a825211658f008b1))

## [1.0.4](https://github.com/theodrosyimer/release-it-config/compare/1.0.3...1.0.4) (2026-12-10)

### 🐛 Bug Fixes

* the setup writes JSON its project's oxfmt check accepts ([6c76838](https://github.com/theodrosyimer/release-it-config/commit/6c76838071ecc4c0454abb5c9e71192e75cc2cc7))

### 📚 Documentation

* npq only when a new package is chosen by name ([c4a4ec6](https://github.com/theodrosyimer/release-it-config/commit/c4a4ec672b0921ae560ab319b4f2df0b0da7ca64))

## [1.0.3](https://github.com/theodrosyimer/release-it-config/compare/1.0.2...1.0.3) (2026-12-10)

### 🐛 Bug Fixes

* a package that asks for Oxc as a peer gets the Oxc release workflow ([d7272f9](https://github.com/theodrosyimer/release-it-config/commit/d7272f97db24e5c4eb6a7253734e205530ffb11c))

### 📚 Documentation

* every install goes through npq, never plain pnpm ([3927c95](https://github.com/theodrosyimer/release-it-config/commit/3927c954de5b934c799e4cb5201539dcb99d70db))
* **handoff:** what the next session needs after renovate-config ([8fb1286](https://github.com/theodrosyimer/release-it-config/commit/8fb1286af4f936e279397daf6a52449a8f790cbc))
* **plan:** renovate-config is set up; oxc-config and eslint-config next ([3c3c5f5](https://github.com/theodrosyimer/release-it-config/commit/3c3c5f513a114741369f0a0e59976c13f84f7892))

## [1.0.2](https://github.com/theodrosyimer/release-it-config/compare/1.0.1...1.0.2) (2026-12-10)

### 🐛 Bug Fixes

* the install step names the pre-commit hook only when the setup wrote one ([b98c58c](https://github.com/theodrosyimer/release-it-config/commit/b98c58cf76f428fcf784467875fd7ead94e791f5))

### 📚 Documentation

* npm lists a published version about two minutes after its Publish step ([ce7ba1b](https://github.com/theodrosyimer/release-it-config/commit/ce7ba1b8ad04f11aae9d90a57618b16d40fc1f97))
* npm serves a new version's tarball after its metadata ([e8211bc](https://github.com/theodrosyimer/release-it-config/commit/e8211bc66cf6a8704e8c780bf3ed41b8cfd3f1bb))

## [1.0.1](https://github.com/theodrosyimer/release-it-config/compare/1.0.0...1.0.1) (2026-12-10)

### 🐛 Bug Fixes

* the published setup reads its own pnpm from package-manager.txt ([3d3cf37](https://github.com/theodrosyimer/release-it-config/commit/3d3cf37e985733ef39f30fc2b45d1b30c7966030))

### 📚 Documentation

* **handoff:** what step 4's session needs ([d400ed5](https://github.com/theodrosyimer/release-it-config/commit/d400ed5033b9fa6117f3df26fa567b8b192098b3))

## [1.0.0](https://github.com/theodrosyimer/release-it-config/compare/0.3.1...1.0.0) (2026-12-10)

### ⚠ BREAKING CHANGES

* `release-it-config setup` refuses a project with no CI
  workflow (exit 1, NoCiWorkflowError), where it used to set one up that
  released on every push to main.

### ✨ Features

* a CI workflow is required to add release-it to a project ([26e30f4](https://github.com/theodrosyimer/release-it-config/commit/26e30f4ce936caf6af133b583afa2fd901bdbcfe))
* monorepos publish every public workspace package at one version ([383fe20](https://github.com/theodrosyimer/release-it-config/commit/383fe20b0bd47797b9b9f1cb59dd36cef7df6151))

### 📚 Documentation

* CI required, and trunk-based development with no pull requests ([71d5118](https://github.com/theodrosyimer/release-it-config/commit/71d511862868aae3464425d8a61b4566861157de))
* the monorepo path, step by step ([f73e4b7](https://github.com/theodrosyimer/release-it-config/commit/f73e4b74def4cde61b57e54df13cfec0e47ba26d))

## [0.3.1](https://github.com/theodrosyimer/release-it-config/compare/0.3.0...0.3.1) (2026-12-10)

### 🐛 Bug Fixes

* give a project without .nvmrc the setup's own Node version ([ea4412d](https://github.com/theodrosyimer/release-it-config/commit/ea4412daa039237a078749cbb02eb10b9db5a0f9))

### 📚 Documentation

* step 3 is done, @thyi/release-it-config is on npm ([6eec2ec](https://github.com/theodrosyimer/release-it-config/commit/6eec2ece501a7eeab8d5d94c0a1a946a52bab4ff))

## [0.3.0](https://github.com/theodrosyimer/release-it-config/compare/0.2.0...0.3.0) (2026-12-10)

### ✨ Features

* unpublish npm's 0.0.0-stage placeholder after the trusted publisher ([ccc7653](https://github.com/theodrosyimer/release-it-config/commit/ccc7653bdc6a81d2d4532ecb607112415959a018))

### 🐛 Bug Fixes

* pass npm trust its sign-in as --userconfig=<file> ([47a6c53](https://github.com/theodrosyimer/release-it-config/commit/47a6c53e04ce0cda5586785991db7c8423553a8f))

### 📚 Documentation

* **agents:** two commands, the domain folder, the latest pnpm, the process ([96c083b](https://github.com/theodrosyimer/release-it-config/commit/96c083b57007aee67b72959d08514fb5e27fbece))
* **plan:** step 3, 0.2.0 on npm and the trusted publisher next ([31ab209](https://github.com/theodrosyimer/release-it-config/commit/31ab209b081a7ad86746231418544dfbaff07d4c))
* pnpm release:first-publish in the README and the first-publish page ([007880c](https://github.com/theodrosyimer/release-it-config/commit/007880cb8fe80ff5fa5ade121f1a1346ebe75cf0))
* when to run pnpm release:first-publish, step by step ([2a1af31](https://github.com/theodrosyimer/release-it-config/commit/2a1af3151f4cc61f99ec3b02fa3787dc717b3f11))

## [0.2.0](https://github.com/theodrosyimer/release-it-config/compare/0.1.1...0.2.0) (2026-12-10)

### ✨ Features

* release-it-config publish, run as pnpm release:first-publish ([3804e96](https://github.com/theodrosyimer/release-it-config/commit/3804e969e5fe9e56f23b4d33d9e3916582d4cfc5))

### 📚 Documentation

* the first publish is pnpm release:first-publish ([5f845f6](https://github.com/theodrosyimer/release-it-config/commit/5f845f6c521d801fc1d2060369cff2e423aba2da))

### ♻️ Code Refactoring

* the npm steps and the ports into src/release/domain/ ([0653872](https://github.com/theodrosyimer/release-it-config/commit/065387224b5f988439f2e917e531234a7e57e415))

## [0.1.1](https://github.com/theodrosyimer/release-it-config/compare/0.1.0...0.1.1) (2026-12-10)

### 🐛 Bug Fixes

* no LAN address in the package or its docs ([d4b9d0e](https://github.com/theodrosyimer/release-it-config/commit/d4b9d0e1288e1a56f70f8bee8dfca7117a96628b))

### 📚 Documentation

* **handoff:** the first release, and what waits for its first publish ([a923811](https://github.com/theodrosyimer/release-it-config/commit/a9238116881348196d4f8d47c67d4cf6d8344b3a))
* **plan:** the first publish from this repository, at 0.1.1, no clone ([12c71b5](https://github.com/theodrosyimer/release-it-config/commit/12c71b5eecd91f511eec4c27fbeab66ecd6df93b))

## 0.1.0 (2026-12-10)

### ✨ Features

* a pre-commit hook for a project with none, and npm's sign-in ([73ea562](https://github.com/theodrosyimer/release-it-config/commit/73ea56211996a78d5203d6f0565154d660f8e9f5))
* move a project to the setup's own pnpm instead of refusing it ([182f83b](https://github.com/theodrosyimer/release-it-config/commit/182f83b65a0025eb1e4157e0f7a30346f90d82e8))
* npm's first publish and trusted publisher, opted in with the target ([4092161](https://github.com/theodrosyimer/release-it-config/commit/409216119739190a9945985fc714bdab34d9b51b))
* pnpm ci in the project's workflows, and pnpm 11 required ([f84ba35](https://github.com/theodrosyimer/release-it-config/commit/f84ba35982f128065c3acf4057677bdb54872d05))
* the setup command, release-it-config setup ([cfc1ff6](https://github.com/theodrosyimer/release-it-config/commit/cfc1ff6a2c8dddeee10d80bc21bb8a7d5848e10c))

### 🐛 Bug Fixes

* **config:** cut a release only when a consumer gets something new ([ead7217](https://github.com/theodrosyimer/release-it-config/commit/ead72172e7faeae3422eae5b4fe0a9972757ccc3))
* **config:** drop the two settings that do nothing ([04e8b7c](https://github.com/theodrosyimer/release-it-config/commit/04e8b7c8a018c436a0bd77681974f9bd18233183))
* **config:** no echo hook and no git pull ([84fa636](https://github.com/theodrosyimer/release-it-config/commit/84fa636abf0895c5686389fe1763bcd8f1947767))
* **deps:** oxfmt 0.81.0, past tinypool's critical advisories ([78b734f](https://github.com/theodrosyimer/release-it-config/commit/78b734f871a8305d459b9ee31e2764564bd47cd9))
* **templates:** publish only when release-it cut a release ([bff16df](https://github.com/theodrosyimer/release-it-config/commit/bff16dfc777e36bc541da1c80e68a0292fcd39e0))
* the install step no longer claims a hook the setup kept ([7041754](https://github.com/theodrosyimer/release-it-config/commit/704175481085ab6940cecb867317abf33a2d30bc))

### 📚 Documentation

* a new npm package's first publish and its trusted publisher ([c79f87d](https://github.com/theodrosyimer/release-it-config/commit/c79f87d3cea94bc1d5ae72bf04ba3994979dd7ff)), references [npm/cli#8544](https://github.com/npm/cli/issues/8544)
* **agents:** every release type is set up here, with a GitHub release ([83e5f11](https://github.com/theodrosyimer/release-it-config/commit/83e5f1149c8f39236a8279f2c04ea98ca7c10891))
* **agents:** the tag form, the hooks and the release workflow, ruled ([5845fc6](https://github.com/theodrosyimer/release-it-config/commit/5845fc6ca187d9fcd689f0dcb66a10197b100806))
* assess the release-it settings by kind of project ([e6aceec](https://github.com/theodrosyimer/release-it-config/commit/e6aceeca1b5425ed9c129c7b0f15a78ccc4b36d1))
* **handoff:** what is unpushed, what waits on the owner, what is not proven ([25d9904](https://github.com/theodrosyimer/release-it-config/commit/25d99044ff10dbb8ab5fdea22c5257d3a2de68b5))
* **handoff:** what the owner pushed, measured with git fetch ([adfeaa5](https://github.com/theodrosyimer/release-it-config/commit/adfeaa5197c06b1dab1c6dc534329358af10da6a))
* how the setup command is built, and npm as opt-in ([e5d8110](https://github.com/theodrosyimer/release-it-config/commit/e5d8110bdfa220421c3983b285d327df62ace28d))
* measure where a release starts and where it can go ([e3f31f1](https://github.com/theodrosyimer/release-it-config/commit/e3f31f127963dc23e9a0e30c168f51d7c7fbb899))
* permissions per release target; renovate-setup now publishes ([cf7af7e](https://github.com/theodrosyimer/release-it-config/commit/cf7af7e3d827cb34815edf95f13d4236e7d8f708))
* **plan:** release targets as the script's features; the tag form settled ([5f1c901](https://github.com/theodrosyimer/release-it-config/commit/5f1c90157eff50ac1a4fd4cfb80b50d9acb9d17d))
* **plan:** step 2 built, its three open parts; step 3 waits on a ruling ([aab75e9](https://github.com/theodrosyimer/release-it-config/commit/aab75e9dd8d2e5715f2ccde791f16af424fa3459))
* **plan:** the copies are assessed; the setup script's inputs ([a806501](https://github.com/theodrosyimer/release-it-config/commit/a806501fbc39672bfc8c1b99416ee1d0c2d958d4))
* **plan:** the move is done; permissions per target ([7c8d57a](https://github.com/theodrosyimer/release-it-config/commit/7c8d57a5b3276e55d4c42f721cb18e27ac393552))
* **plan:** the release workflow is the owner's template; three fixes renovate-config found ([2f5c11a](https://github.com/theodrosyimer/release-it-config/commit/2f5c11af9603113c5b83ea3926e6ee411e66487a))
* **plan:** this repository is the source of truth of every release setup ([fbfdbd3](https://github.com/theodrosyimer/release-it-config/commit/fbfdbd3118d011b4e788a9f7a98b1e8c03df1c2b))
* public and on npm; step 3's sequence; the GitHub App's steps ([8c65b71](https://github.com/theodrosyimer/release-it-config/commit/8c65b71cc5a49cc2e5a07cbe8bbf74d4607749ec))
* record the contract and generate its reference ([7d14f79](https://github.com/theodrosyimer/release-it-config/commit/7d14f798ac33493dea35473f45894b188c5b8f04))
* step 2 is done; pnpm ci and pnpm 11 in AGENTS.md; steps 5 and 6 ([f88c25f](https://github.com/theodrosyimer/release-it-config/commit/f88c25fd748cdb2fcafd92cf3ec4e5a131971ad6))
* when a release is cut; step 1 leaves the plan ([e222794](https://github.com/theodrosyimer/release-it-config/commit/e222794b7673171528477bd55615513c60e18ed4))

### 💎 Style Changes

* **docs:** format the documents with oxfmt ([9dc7998](https://github.com/theodrosyimer/release-it-config/commit/9dc7998817da97a98268556b4af826811d8a1c4f))
