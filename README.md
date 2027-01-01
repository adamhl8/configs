# configs

Configs, tasks, and workflows I use across my TS projects.

- Base configs for `tsconfig`, `oxfmt`, `oxlint`, `knip`, `tsdown`, `commitlint`, `release-it`, and `lefthook`, each extended through a typed merge function
- Shared [bask](https://github.com/adamhl8/bask) tasks for linting, building, testing, and releasing
- `bunfig.toml` and `.gitignore` entries synced into each project
- Reusable GitHub Actions workflows for CI, dependency updates, and releases
- An OpenTofu module for each repo's GitHub settings and Actions secrets
- Utilities for validated env vars and integration tests

---

<!-- toc -->

- [Installation](#installation)
- [Setup](#setup)
- [Monorepos](#monorepos)
  - [Packages](#packages)
  - [Releasing packages](#releasing-packages)
- [Configs](#configs)
  - [Config merging](#config-merging)
  - [tsconfig](#tsconfig)
  - [oxfmt](#oxfmt)
  - [oxlint](#oxlint)
  - [knip](#knip)
  - [tsdown](#tsdown)
  - [commitlint](#commitlint)
  - [release-it](#release-it)
  - [lefthook](#lefthook)
- [bask tasks](#bask-tasks)
  - [Dependency report](#dependency-report)
- [Synced files](#synced-files)
  - [bunfig](#bunfig)
  - [gitignore](#gitignore)
  - [tsconfig extends](#tsconfig-extends)
- [Utilities](#utilities)
  - [env](#env)
  - [test](#test)
- [GitHub Actions](#github-actions)
  - [CI](#ci)
  - [Update dependencies](#update-dependencies)
  - [Release](#release)
  - [Secrets](#secrets)
- [GitHub repo settings](#github-repo-settings)
- [Developing this repo](#developing-this-repo)

<!-- tocstop -->

---

## Installation

```sh
bun add -D @adamhl8/configs
```

The tasks run each tool's bin from the project, so install the tools directly too. With bun's `isolated` linker, a bin that's only a dependency of `@adamhl8/configs` isn't on the project's `PATH`.

```sh
bun add -D @adamhl8/bask @commitlint/cli @commitlint/config-conventional @types/bun knip markdown-toc oxfmt oxlint oxlint-tsgolint typescript
```

Some tools are only needed by some projects:

- Published packages: `tsdown publint @arethetypeswrong/core`
- Releases: `release-it release-it-git-cliff` (see [release-it](#release-it))
- Astro projects that use Tailwind: `tailwint @tailwindcss/language-server` (see [bask tasks](#bask-tasks))

## Setup

A project using everything here has these files:

| File                      | Section                                       |
| ------------------------- | --------------------------------------------- |
| `bask.ts`                 | [bask tasks](#bask-tasks)                     |
| `package.json` `prepare`  | [bask tasks](#bask-tasks)                     |
| `tsconfig.json`           | [tsconfig](#tsconfig)                         |
| `oxfmt.config.ts`         | [oxfmt](#oxfmt)                               |
| `oxlint.config.ts`        | [oxlint](#oxlint)                             |
| `knip.ts`                 | [knip](#knip)                                 |
| `tsdown.config.ts`        | [tsdown](#tsdown)                             |
| `commitlint.config.ts`    | [commitlint](#commitlint)                     |
| `.release-it.ts`          | [release-it](#release-it)                     |
| `lefthook.yaml`           | [lefthook](#lefthook)                         |
| `.github/workflows/*.yml` | [GitHub Actions](#github-actions)             |
| `github.tofu`             | [GitHub repo settings](#github-repo-settings) |

`bunfig.toml`, `.gitignore`, and the `extends` in `tsconfig.json` are kept up to date by the [synced files](#synced-files).

## Monorepos

A monorepo is set up like any other project, with one set of [config files](#setup) and dev tools in the root. The checks and the build run from the root and cover the whole repo. Only these files are different:

- `package.json` lists the packages in `workspaces`. This has to be a plain list of patterns. The object form, and patterns that start with `!`, aren't supported.

  ```json
  // package.json
  {
    "private": true,
    "workspaces": ["packages/*"]
  }
  ```

- `tsconfig.json` points at the packages' source. Published packages that depend on each other need the `paths` setting. Without it, the checks fail until the packages are built, and the published types can turn into `any`.

  ```json
  // tsconfig.json
  {
    "extends": "@adamhl8/configs/tsconfig",
    "compilerOptions": {
      "paths": { "@scope/*": ["./packages/*/src/index.ts"] }
    }
  }
  ```

  The pattern works when each folder has the package's name without the scope. Otherwise, list each package. An entry other than `index.ts` needs its own line, like `"@scope/web/server": ["./packages/web/src/server.ts"]`.

- `tsdown.config.ts` picks the packages to build in `workspace`. Use the same patterns, and leave out the packages that have nothing to build, like shared code that other packages bundle. With patterns, tsdown also builds the packages you add later. tsdown doesn't warn when `workspace` misses a package, and that package would be published without its `dist/`.

  ```ts
  // tsdown.config.ts
  const config = tsdownConfig({
    workspace: ["packages/*", "!packages/shared"],
    platform: "node",
  })
  ```

- `.github/workflows/release.yml` takes the names of the packages to release (see [Release](#release)).

### Packages

- The oxlint and oxfmt configs only read the root's `package.json`. Set `engines.node` there when the packages run on Node. The Hono, React, and Tailwind lint plugins only load when the root depends on `hono`, `react`, or `tailwindcss`. Add the ones your packages use to the root's `devDependencies`, and to `ignoreDependencies` in `knip.ts`, because knip reports them as unused there.
- A package's lint exceptions go in the root's `oxlint.config.ts`, in `overrides` with `files` like `["packages/web/**"]`. An `oxlint.config.ts` in the package that extends the root's doesn't work, because the paths in the root's `overrides` then start from the package's folder.
- For a package's own knip settings, see [knip](#knip).
- Each published package needs its own `README.md` and `LICENSE`. The root's aren't published with it.
- A package that needs other build options gets its own `tsdown.config.ts`. tsdown merges it over the root's, so only list what's different. Don't use `tsdownConfig` there, because its base settings would replace the root's.

  ```ts
  // packages/web/tsdown.config.ts
  import { defineConfig } from "tsdown"

  const config = defineConfig({ entry: ["./src/index.ts", "./src/server.ts"] })

  export default config
  ```

  For a CLI or an app, use `tsdownBinConfig` or `tsdownBundleConfig` there (see [tsdown](#tsdown)). Their base settings replace the root's too, which is what a CLI or an app needs.

- Packages that depend on each other use the `workspace:` protocol. With a normal range, `bump-deps` can replace it with one from npm, and `bun install` can fail after a release.
  - Use `workspace:^` for a published package, in `dependencies`. It's published as a range like `^0.2.0`, so users get its fixes without a new release of the package that depends on it.
  - Use `workspace:*` for a private package (one with `"private": true`), in `devDependencies`. tsdown then bundles its code. Point its `exports` at its source, like `"./src/index.ts"`, because it isn't built. In `dependencies`, users would have to install a package that isn't on npm.

### Releasing packages

Each published package has its own version, tag, and changelog. See [Release](#release) for how to release them, and [release-it](#release-it) for the tags and which commits count.

- A new package starts at version `0.0.0` and needs no tag. Its first release is `0.1.0`.
- A package that was published before it moved into the monorepo needs a tag for its current version, like `@scope/web@1.2.0`. Put the tag on a commit that changed the package, because git-cliff skips it on any other commit, and then picks a wrong version. Push the tag too. The package's next release replaces its old `CHANGELOG.md`.
- When a package needs unreleased changes from another one, or the other one was never released, name the other one first, like `bunx bask release @scope/api @scope/web` when `web` depends on `api`.
- If the project sets its own git-cliff `config` in `.release-it.ts`, use `path.join(import.meta.dirname, "cliff.toml")`. release-it runs in the package's folder, so a relative path or `path.resolve("cliff.toml")` would start from there. When git-cliff can't find the file, it uses its default config.

## Configs

### Config merging

Each `fooConfig({ ... })` function deep merges your config into the base config. Arrays are appended to the base array by default. To use arrays as-is instead, put them in a second config object, which is merged the same way except its arrays replace the base array:

```ts
import { oxlintConfig } from "@adamhl8/configs"

const config = oxlintConfig(
  {
    // appended to the base plugins
    plugins: ["my-plugin"],
  },
  {
    // used as-is, the base overrides are dropped
    overrides: [],
  },
)
```

The second config works at any depth: only the arrays you provide are replaced, sibling keys still merge normally, and a key in both objects gets the second object's value. Required keys (e.g. `platform` for `tsdownConfig`) must be provided in the first object. A function with no required keys can be called with no arguments to get the base config as-is.

### tsconfig

```json
// tsconfig.json
{
  "extends": "@adamhl8/configs/tsconfig"
}
```

The base tsconfig adds stricter checks like `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`, with no emit and bundler module resolution. It sets `types: ["bun"]`, so the project needs `@types/bun` installed. It covers dotfiles and dot folders too, like `.release-it.ts`, and leaves out every `dist/`. A project's own `exclude` replaces that instead of adding to it.

The base sets `declaration: true` so `tsc` fails on an export whose type can't be named. tsdown doesn't catch this: with Bun's isolated linker, it silently publishes that export as `any`.

`@adamhl8/configs/tsconfig/no-dts` is the same config with `declaration` off, so `tsc` doesn't report these errors in a project that never publishes a `.d.ts`. You don't need to choose between them because the [tsconfig sync](#tsconfig-extends) sets `extends` for you.

### oxfmt

```ts
// oxfmt.config.ts
import { oxfmtConfig } from "@adamhl8/configs"
import { defineConfig } from "oxfmt"

const config = oxfmtConfig({ ... })

export default defineConfig(config)
```

The base uses a 120 character line width and no semicolons, and sorts imports, `package.json`, and Tailwind classes.

In projects that depend on `tailwindcss`, Tailwind classes are sorted against the project's Tailwind stylesheet, so classes from plugins and `@theme` sort correctly. The stylesheet is found the same way the Tailwind language server finds it: the first CSS file, in sorted order, that does `@import "tailwindcss"`. oxfmt has to run from the project root for this to find the file. If it picks the wrong file, set `sortTailwindcss: { stylesheet: "path/to/global.css" }`.

### oxlint

```ts
// oxlint.config.ts
import { oxlintConfig } from "@adamhl8/configs"
import { defineConfig } from "oxlint"

const config = oxlintConfig({ ... })

export default defineConfig(config)
```

The base turns on every rule category as an error, with type-aware linting, then turns off the rules that don't fit. It also loads these JS plugins with every rule on, except the rules a native rule already covers:

- Always: [bunisms](https://github.com/himynameisdave/eslint-plugin-bunisms), [clean-modules](https://github.com/adamhl8/oxlint-plugin-clean-modules), [directive-comments](https://github.com/tunderadev/oxlint-plugin-directive-comments), [e18e](https://github.com/e18e/eslint-plugin), [package-boundaries](https://github.com/adamhl8/oxlint-plugin-package-boundaries), and [regexp](https://github.com/ota-meshi/eslint-plugin-regexp)
- When the project depends on `hono`: [hono](https://github.com/ouka-lab/eslint-plugin-hono)
- When the project depends on `react`: [react-web-api](https://github.com/Rel1cx/eslint-react) and [react-you-might-not-need-an-effect](https://github.com/nickjvandyke/eslint-plugin-react-you-might-not-need-an-effect)
- When the project has a Tailwind stylesheet: [oxlint-tailwindcss](https://github.com/sergioazoc/oxlint-tailwindcss)

package-boundaries needs no override for tests. Its rules leave test code out themselves: test files, and anything in a `__tests__` folder.

The plugins are loaded from `@adamhl8/configs`'s own dependencies, so the project doesn't install them. In a project whose `package.json` has `engines.node`, the bunisms rules are off in every `src/` (except in tests), because that code runs on Node.

oxlint-tailwindcss runs every rule except `enforce-sort-order` and `enforce-consistent-line-wrapping` (oxfmt handles these), `enforce-logical` (it conflicts with `enforce-physical`), and `max-class-count`. It reads the design system from the same stylesheet oxfmt sorts against. If that's the wrong file, set `settings: { tailwindcss: { entryPoint: "path/to/global.css" } }`, alongside the oxfmt `sortTailwindcss` override.

### knip

```ts
// knip.ts
import { knipConfig } from "@adamhl8/configs"

const config = knipConfig({ ... })

export default config
```

The base leaves `fixtures` and `fixture` dirs out of the analysis, at any depth. It adds `**/*.test.ts` and `bask.ts` to the bun plugin's entries rather than the top-level `entry`. knip doesn't see commands run through bask's `sh`, so a dependency that's only run there goes in `ignoreDependencies`.

`knipConfig` returns a function, because knip passes it the CLI arguments. The `lint` task runs knip twice:

- `knip` checks everything, tests included.
- `knip --production` leaves out tests and devDependencies. It reports an export that only tests use, unless its own module uses it too, so a test can still import it from that module. It reports a package in `dependencies` that only tests import, because that belongs in `devDependencies`. It also leaves `__tests__` dirs out, and skips binaries, because dev tools come from devDependencies.

The production run starts from the entries marked with a trailing `!`. The base tsconfig's `outDir` lets knip map the `dist/` files in `package.json`'s `main`, `bin`, and `exports` back to `src/`, so those count without any marking. knip's default entries (`index`, `cli`, and `main`, at the root or in `src/`) are marked too. A project's own top-level `entry` replaces knip's default entries. So mark each runtime entry the project lists, like `entry: ["src/server.ts!"]`. An entry without the `!`, like a script or a test that runs by path, counts only in the plain run.

In a [monorepo](#monorepos), the base covers the root and every package. knip ignores a top-level `entry` or `project` there, so put a project's own under the pattern from `workspaces`:

```ts
const config = knipConfig({
  workspaces: {
    "packages/*": { entry: ["src/index.ts!", "src/server.ts!"] },
  },
})
```

- This keeps the base's `project`, but the `entry` replaces knip's default entries in every package that matches. So list `src/index.ts!` too.
- Settings for a single package, like `"packages/lib"`, replace the ones from `"packages/*"` for that package, so they have to repeat the base's `project`.
- knip finds a package's other entries when they're listed in its own `tsdown.config.ts`. When they're listed in the root's instead, give the package a `tsconfig.json` with only `{ "extends": "../../tsconfig.json" }`. Otherwise knip reports them as unused.

### tsdown

```ts
// tsdown.config.ts
import { tsdownConfig } from "@adamhl8/configs"
import { defineConfig } from "tsdown"

const config = tsdownConfig({ platform: "node" })

export default defineConfig(config)
```

The base builds `src/index.ts` as an unbundled ESM library with sourcemaps and type declarations, and checks the package with `attw` and `publint`. Any warning fails the build. `platform` is required.

A dependency the build bundles (any devDependency the code imports) is written under `dist/vendor/` instead of `dist/node_modules/`. Unbundle mode keeps each module's source path, and `bun pm pack` drops every `node_modules` dir, even one that `files` lists.

`tsdownBundleConfig` is also exported for single-file bundles that aren't published libraries: everything is bundled, with no type declarations or publish checks. `tsdownBinConfig` builds `package.json` bin executables: the same bundle for node, with an extensionless output file.

### commitlint

```ts
// commitlint.config.ts
import { commitlintConfig } from "@adamhl8/configs"

const config = commitlintConfig({ ... })

export default config
```

The allowed commit types are the conventional types without `test`, `style`, and `build`, plus `improve` and `release`. `bunx bask commit-types` prints them.

<details>
<summary><i>Why is <code>@commitlint/config-conventional</code> both a dependency and a peer dependency?</i></summary>

- Dependency: `commitlint.base.ts` imports it to read the conventional commit types.
- Peer dependency: `commitlint.base.ts` also sets `extends: ["@commitlint/config-conventional"]`. commitlint resolves that string from the consumer's project root, not from `@adamhl8/configs`.

With bun's `isolated` linker, our copy lives only in `@adamhl8/configs`'s own `node_modules` and is never hoisted to the consumer's root. So commitlint can't find it unless the consumer installs it directly, which the peer dependency asks them to do.

</details>

### release-it

```ts
// .release-it.ts
import { releaseItConfig } from "@adamhl8/configs"

const config = releaseItConfig({ ... })

export default config
```

The release config registers the [`release-it-git-cliff`](https://github.com/adamhl8/release-it-git-cliff) plugin with the bundled git-cliff config (`cliff.base.toml`), so there is no per-project `cliff.toml` to write. git-cliff picks the next version from the commits, and the plugin writes `CHANGELOG.md` (formatted with `oxfmt`) and sets the release notes. A project's first release says "Initial release" instead of listing its commits. A release starts by running `bunx bask build`. After the version bump, it runs `bun install --lockfile-only`, because `bun.lock` has the version of each package in a monorepo, and `bunx bask bundle` again, because tsdown inlines the `package.json` version into the bundle. The release commit includes every changed file in the repo. Its message is `release: v${version}`, and the tag is `v${version}`. It publishes with `bun publish --ignore-scripts`. A package with a scope in its name needs `"publishConfig": { "access": "public" }` in its `package.json`, because npm restricts access to scoped packages by default.

In a monorepo, release a package with [bask](#release), not by running `release-it` in its folder. The task passes the package's own tag and paths to `release-it`. The tag is `<name>@${version}`, with the name from the package's `package.json`, like `@scope/web@0.1.0`, and the commit is `release: <name>@${version}`. A commit counts when it changes a file in the package, or in a private package that it depends on, directly or through another private one.

git-cliff must be on `PATH`, and the project needs `release-it-git-cliff` installed directly:

```sh
bun add -D release-it release-it-git-cliff
```

Preview the next version or the unreleased changelog section with `release-it --release-version` or `release-it --changelog`. This doesn't work for the packages of a monorepo, or for its root once a package has a tag.

<details>
<summary><i>Why does the project install <code>release-it-git-cliff</code>?</i></summary>

`release-it-git-cliff` is an optional peer dependency. release-it resolves plugins from its own location or the working directory, so with bun's `isolated` linker it can't find a plugin that's only a dependency of `@adamhl8/configs`.

</details>

### lefthook

`lefthook.base.yaml` runs `bunx bask build` on pre-commit and `commitlint` on commit-msg. The pre-commit hook fails when the build changes any files, so you can stage the lint fixes and formatting and commit again. Extend it from your `lefthook.yaml`:

```yaml
# lefthook.yaml
extends:
  - node_modules/@adamhl8/configs/dist/configs/lefthook.base.yaml
```

`lefthook install` (the `prepare` task runs it) sets up the hooks.

## bask tasks

Tasks live in a shared [bask](https://github.com/adamhl8/bask) tasks module instead of being copied into every project's `package.json`. Re-export them from your `bask.ts`:

```ts
// bask.ts
export * from "@adamhl8/configs/bask"
```

Run `bunx bask` to list them along with the allowed commit types.

| Task           | What it does                                                                                                                                                                                                    |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lint`         | Updates the table of contents in every README, runs oxlint (with fixes), oxfmt, tailwint, `tofu fmt`, `tsc`, knip, and actionlint, then `test`                                                                  |
| `build`        | Runs `lint`, `bundle`, and `tofu-check`. In CI, it fails when lint fixes or formatting changed any files                                                                                                        |
| `bundle`       | Runs `tsdown`                                                                                                                                                                                                   |
| `test`         | Runs `bun test`, which passes when there are no tests                                                                                                                                                           |
| `bump-deps`    | Updates every dependency to its latest version, then reinstalls without the lockfile, `node_modules`, or bun's cache. With `-r`/`--report`, [reports](#dependency-report) what the changes mean for the project |
| `release`      | Starts the [release workflow](#release) (`gh workflow run release.yml`). In a monorepo, pass the names of the packages to release                                                                               |
| `release-run`  | Runs `release-it --ci`. In a monorepo, pass the names of the packages to release. It's hidden because only the release workflow runs it                                                                         |
| `tofu-check`   | Runs `tofu plan` to check the [GitHub repo settings](#github-repo-settings) for drift. Drift exits with code 2 without reporting a failed task                                                                  |
| `commit-types` | Prints the allowed commit types                                                                                                                                                                                 |
| `prepare`      | Runs `lefthook install`, the [synced files](#synced-files), and `tofu init -upgrade`                                                                                                                            |

The tasks skip the steps a project doesn't need, so projects can use them as-is:

- `lint` runs tailwint only when the project has a Tailwind stylesheet and `.astro` files, `tofu fmt` only when it has tofu files, and actionlint only when it has `.github/workflows`. It updates the table of contents in every `README.md` with [markdown-toc](https://github.com/jonschlinkert/markdown-toc)'s `toc` and `tocstop` comment markers.
- `bundle` runs `tsdown` only when the project has a `tsdown.config.ts`.
- `tofu-check` and `tofu init` run only outside CI, in a project with a root `.tofu` file, on a machine with the `adamhl8` AWS profile.
- `prepare` skips `lefthook install` in CI, so commits made by the workflows don't run the hooks.
- `bump-deps` updates the root and every package in a [monorepo](#monorepos). The root's `.ncurc` applies to every package, but can't have `workspaces: true`. Packages that depend on each other use the `workspace:` protocol (see [Packages](#packages)).
- `bump-deps -r` runs the [dependency report](#dependency-report) only when a range changed by more than a patch, on a machine with `pi` installed.

tailwint runs on `.astro` files because oxlint can't see Astro markup. It only checks and never fixes, because tailwint resolves a class conflict by deleting a class by position, not by which one wins. Projects with `.astro` files install it:

```sh
bun add -D tailwint @tailwindcss/language-server
```

Both are optional peer dependencies. bask runs `bun tailwint` from the project, so with bun's `isolated` linker the bin has to be installed by the project, not just by `@adamhl8/configs`.

To customize a task, add hooks to it from your `bask.ts`. A hook also runs when another base task calls that task, so extending `lint` extends `build` too:

```ts
// bask.ts
import { task } from "@adamhl8/bask"
import { bumpDeps, lint } from "@adamhl8/configs/bask"

export * from "@adamhl8/configs/bask"

export const astroSync = task(async ({ sh }) => {
  await sh`astro sync`
})

lint.before(astroSync)
bumpDeps.after(async ({ sh }) => {
  await sh`prisma generate`
})
```

The only script left in `package.json` is `prepare`, which hands off to bask:

```json
"scripts": {
  "prepare": "bask prepare"
}
```

The `prepare` script and task `sh` calls run local bins by their bare name, because `bun run` and bask both put `node_modules/.bin` on `PATH`. Git hooks and the workflows run `bunx bask` rather than `bun bask`, because `bun bask` runs `bask.ts` instead of the bask bin.

### Dependency report

With `-r`/`--report` (`bunx bask bump-deps -r`), `bump-deps` runs [Pi](https://pi.dev) without its interface (`pi -p`) on the ranges that changed, after it reinstalls. It skips patch-only bumps of 1.0+ packages, but keeps 0.x patch bumps, because those can add features or break things. In a monorepo, a range that changed in several packages is listed once, with the packages it applies to. Pi reads the release notes, compares rule lists and config schemas between versions, and runs the project's checks. It prints a report of what needs action, what's worth knowing, and what needs nothing. The last line is a `pi --session` command to pick up that session and act on the report.

The run has the file-editing and subagent tools turned off, and the prompt tells Pi not to change the project. It can still run shell commands. The report runs before a project's own `bumpDeps.after` hooks. The prompt lives in `src/configs/bask/dep-report-prompt.md`.

## Synced files

### bunfig

bun has no extends mechanism for `bunfig.toml`, so shared settings are synced into the project's `bunfig.toml`. The `prepare` task runs the `adamhl8-bunfig` bin, which merges the shared base config (`bunfig.base.toml`) with the project's `bunfig.toml` and writes the result back. `prepare` then formats it with oxfmt. The project's values win over the base's, arrays merge by index, and a project without a `bunfig.toml` gets the base config as-is.

The base config:

- turns on coverage for `bun test`, leaving out test files and `__tests__` dirs
- only prints failing tests
- runs `**/*.test.ts` files concurrently
- skips `fixtures` and `fixture` dirs at any depth
- uses the isolated install linker
- makes `bun run` run scripts with bun instead of node

Because the merged result is written back, a change to a base value doesn't reach a project that already has that key. Delete the key from the project's `bunfig.toml` and run the sync again to pick it up.

Since the file is regenerated from the merged config, comments in `bunfig.toml` don't survive the sync. The sync can also be run manually by running `adamhl8-bunfig`.

### gitignore

git has no include mechanism for `.gitignore`, so shared entries are synced into the project's `.gitignore`. The `prepare` task runs the `adamhl8-gitignore` bin, which keeps the shared list at the top of the file above a marker line: the first run prepends it, later runs replace everything above the marker with the current shared list, so changes propagate on package updates:

```gitignore
node_modules/
dist/
# The above patterns are managed by @adamhl8/configs. Anything manually added above this line will be replaced.

# project-specific entries go below the marker
.env.local
```

Everything below the marker is left untouched. The sync can also be run manually by running `adamhl8-gitignore`.

### tsconfig extends

A tsconfig can't branch on the project, so the right base config is synced into the project's `tsconfig.json`. The `prepare` task runs the `adamhl8-tsconfig` bin, which sets `extends` based on whether the `package.json` declares types:

- `@adamhl8/configs/tsconfig` when it has a top-level `types` or `typings` field, or a `types` condition or declaration file path anywhere in `exports`
- `@adamhl8/configs/tsconfig/no-dts` otherwise

A package that publishes types has to declare them for this to work. TypeScript also finds a `.d.ts` next to its `.js` without one, but this sync would then turn off the `declaration` check that protects those types.

In a [monorepo](#monorepos), the sync checks the root and every package, and one that declares types is enough. The root's `tsconfig.json` covers the whole repo, so `tsc` then checks the declarations of the other packages too.

Only the `extends` value changes, so comments, formatting, and other options are left untouched. To opt out, extend anything other than these two configs, or set `declaration` in the project's own `compilerOptions`. The sync can also be run manually by running `adamhl8-tsconfig`.

## Utilities

### env

Utilities for validated environment variables, exported from the `/env` subpath:

```ts
import { parseEnv, requireWhen } from "@adamhl8/configs/env"

const isProd = process.env["NODE_ENV"] === "production"

export const env = parseEnv({
  API_URL: "string.url",
  // required in production, optional otherwise
  SENTRY_DSN: requireWhen(isProd, "string.url"),
})
```

`parseEnv` is `arkenv` from `@arkenv/core` with friendlier failures: invalid env prints the validation message and exits instead of throwing. It also treats an empty var (`PORT=`) as unset, so defaults apply. Pass `{ emptyAsUndefined: false }` as the second argument to keep empty strings. `requireWhen` makes a var required while its condition is true and optional otherwise. An optional third argument supplies a fallback for when the var is unset (the fallback is exempt from validation, a set value never is).

### test

Helpers for integration tests that run real commands in temp dirs, exported from the `/test` subpath. They're built on Bun's shell, as a replacement for `execa`:

```ts
import { copyFixture, minimalEnv } from "@adamhl8/configs/test"

const { dir, run } = await copyFixture(FIXTURE, { packageRoot: ROOT, shell: { env: minimalEnv() } })

const { stdout, stderr, exitCode } = await run`my-cli --version`
// Like Bun's `$`, a command's own settings chain before it's awaited and don't change the shell.
const { exitCode: failedCode } = await run`my-cli --bad-flag`.nothrow()
```

- `createShell(options)` returns a shell that runs commands quietly. Awaiting a command returns its `stdout` and `stderr` (with one trailing newline stripped) plus its `exitCode`.
  - `cwd` defaults to `process.cwd()`.
  - `env` replaces `process.env` instead of merging into it. It defaults to `process.env`.
  - `localBins` (default `true`) puts `node_modules/.bin` of the cwd and each of its parents first on `PATH`.
  - `throws` (default `true`) makes a non-zero exit code throw Bun's `ShellError`, which `bun test` prints with its `exitCode`, `stdout`, and `stderr`.
  - Each command can chain `.cwd()`, `.env()` (merged over the shell's), `.localBins()`, and `.nothrow()`.
  - The `node` shims from `bask` and `bun run --bun` are taken off `PATH`, so `node` is always the real Node.
  - Commands read the test runner's stdin, so add `< /dev/null` to a command that might prompt.
- `copyFixture(fixture, { packageRoot, shell })` copies a fixture dir into a temp dir and returns the `dir` plus a `run` shell bound to it.
  - `packageRoot` is the root of a package to add to the copy's `node_modules`, so the fixture can import it and run its bins. It's packed with `packPackage` and installed with `bun add` once per resolved root for the life of the test process. Concurrent callers share that install, and a failed one fails every caller the same way.
    - Each copy gets its own files for the package and its bins, so a test can edit the package and add or remove bins.
    - The package's `node_modules` links to the shared install's dependencies, so a test must not edit a dependency.
    - The fixture's own dependencies aren't installed, and its `package.json` isn't changed.
  - `shell` takes the `createShell` options except `cwd`. It doesn't apply to the install, which runs with `process.env`.
- `packPackage(root)` runs `bun tsdown` when `root` has a `tsdown.config.ts`, then packs it with `bun pm pack --ignore-scripts` into a temp dir, and returns the tarball path. It runs once per resolved `root` for the life of the test process, so call it wherever a test needs the tarball itself. Concurrent callers share one build, and a failed pack fails every caller the same way.
- `minimalEnv(extra)` returns just `PATH` and `HOME`, plus `extra`.
- `makeTempDir()` makes a temp dir that's removed after the test run. Its name starts with the name of the current working directory, so a dir left behind by a killed run shows which project it came from. `copyFixture` and `packPackage` use it.

The temp dirs are removed by a preload, which gives the removal up to 60 seconds. Each project adds it to its `bunfig.toml`:

```toml
[test]
preload = ["@adamhl8/configs/test/preload"]
```

A project with its own preload imports it at the top of that file instead, so all of its test setup stays in one place:

```ts
import "@adamhl8/configs/test/preload"
```

It isn't in the shared bunfig base because `adamhl8-bunfig` merges arrays by index, so a project's own `preload` would replace it.

## GitHub Actions

This repo hosts three reusable workflows you can call from other projects instead of copy/pasting them. The calling project must use `bun`, have a `bask.ts` that re-exports the base tasks (see [bask tasks](#bask-tasks)), and have a commitlint config (e.g. via these configs). The workflows set up bun, actionlint, and OpenTofu themselves.

- `ci.yml`: runs `build` on pushes and PRs, and lints the commit message on pushes and the PR title on PRs
- `update-deps.yml`: weekly `bump-deps` run that opens a dependency-update PR
- `release.yml`: manually dispatched release where git-cliff sets the version, then publishes to npm and cuts a GitHub release (commit and tag signed)

Reference `@main` for latest, or pin to a release tag or commit SHA to update deliberately.

### CI

```yaml
# .github/workflows/ci.yml
name: CI
on:
  push:
    branches: [main]
  pull_request:
    types: [opened, edited, synchronize, reopened]
jobs:
  ci:
    uses: adamhl8/configs/.github/workflows/ci.yml@main
```

On a PR, CI lints the PR title instead of the PR's commits, because squash merges (the only merge type the [GitHub repo settings](#github-repo-settings) allow) use the title as the commit message. The `edited` type reruns the title check when the title changes. An edit skips the build, because it only changes the title or body.

The `bunx bask build` step runs with `GITHUB_TOKEN` set, for builds that call the GitHub API. It comes from the optional `GH_TOKEN` secret (see [Secrets](#secrets)): the names differ because Actions secrets can't be named `GITHUB_*`, so a build reading `GITHUB_TOKEN` can't be fed by a secret of the same name.

When the secret is unset it falls back to the workflow's auto-provisioned token, so fork PRs (which receive no secrets) still build. To supply your own token, pass it. Prefer naming it over `secrets: inherit` here: CI runs on every PR, so it shouldn't be handed the release and deploy secrets it never uses.

```yaml
jobs:
  ci:
    uses: adamhl8/configs/.github/workflows/ci.yml@main
    secrets:
      GH_TOKEN: ${{ secrets.GH_TOKEN }}
```

### Update dependencies

Needs the `CI_TOKEN` secret (see [Secrets](#secrets)).

```yaml
# .github/workflows/update-deps.yml
name: Update dependencies
on:
  schedule:
    - cron: "0 13 * * 5" # Fridays, 13:00 UTC
  workflow_dispatch: {}
jobs:
  update-deps:
    uses: adamhl8/configs/.github/workflows/update-deps.yml@main
    secrets: inherit
```

### Release

Manually dispatched. `release-it` uses git-cliff (via `release-it-git-cliff`, see [release-it](#release-it)) to compute the next version from the commits, then bumps `package.json`, regenerates the changelog, commits and tags (both SSH-signed), publishes to npm, and cuts a GitHub release. There is no automatic trigger, so run it when a release is ready (the `release` task just does `gh workflow run release.yml`). A dispatch with no releasable commits fails fast because the plugin finds nothing to release.

In a monorepo, name the packages to release, like `bunx bask release @scope/web @scope/api`. The task checks that each one is a public package with something to release, then starts the workflow with the names in its `packages` input. The check runs git-cliff on your local commits and tags, so install git-cliff and pull first.

Needs the `CI_SIGNING_KEY` secret, and `NPM_CI_TOKEN` to publish to npm (see [Secrets](#secrets)). The workflow installs git-cliff and runs the `release-run` task, which runs `release-it --ci`. With package names, like `bunx bask release-run @scope/web @scope/api`, the task releases those packages of a monorepo in that order. First it checks that each one is a public package with something to release, and stops if one isn't. If a release fails, the packages after it aren't released.

```yaml
# .github/workflows/release.yml
name: Release
on:
  workflow_dispatch: {}
jobs:
  release:
    permissions:
      contents: write
    uses: adamhl8/configs/.github/workflows/release.yml@main
    secrets: inherit
```

In a monorepo, the workflow takes the names of the packages and passes them on:

```yaml
# .github/workflows/release.yml
name: Release
on:
  workflow_dispatch:
    inputs:
      packages:
        description: Names of the packages to release, separated by spaces
        type: string
        required: true
jobs:
  release:
    permissions:
      contents: write
    uses: adamhl8/configs/.github/workflows/release.yml@main
    with:
      packages: ${{ inputs.packages }}
    secrets: inherit
```

Keep the input required. GitHub then refuses to start the workflow when `bunx bask release` runs without names, which would release the root.

If a run fails after it released some of the packages, pull and run `bunx bask release` with the names that are left. "Re-run failed jobs" doesn't work then, because it uses the old commit.

Only one release runs at a time in a repo. A second run waits for the first, then fails before it publishes anything, because its commit is out of date. Start it again after the first one is done.

Pass `before-release` to run shell commands after the install, just before the release, such as installing system tools the build needs:

```yaml
jobs:
  release:
    permissions:
      contents: write
    uses: adamhl8/configs/.github/workflows/release.yml@main
    with:
      before-release: |
        sudo apt update
        sudo apt install -y fontforge
    secrets: inherit
```

#### Docker

Pass `docker-image` to build the repo's `Dockerfile` and push it to `ghcr.io/<owner>/<docker-image>:latest` once the release lands. The image name is separate from the repo name, since they often differ. Omit the input and no image is built.

The build checks out the tag the release just created, not `main`, so the image matches the released commit. Callers that use it must also grant `packages: write`, because a called workflow's permissions are capped by what the calling job grants.

The optional `GH_TOKEN` secret is passed to the build as a BuildKit secret named `GH_TOKEN`, for images whose build calls the GitHub API. Mount it in the Dockerfile with `RUN --mount=type=secret,id=GH_TOKEN,env=GITHUB_TOKEN`. A Dockerfile that doesn't mount it is unaffected.

To deploy after the push, add a job that needs the release. A job waiting on a called workflow waits for all of its jobs, so it runs after the image is pushed.

```yaml
jobs:
  release:
    permissions:
      contents: write
      packages: write
    uses: adamhl8/configs/.github/workflows/release.yml@main
    with:
      docker-image: actual-budget-venmo-importer
    secrets: inherit
```

### Secrets

The [GitHub repo settings](#github-repo-settings) module sets these on each repo that uses the workflows. To set them by hand, use Settings -> Secrets and variables -> Actions.

| Secret           | Used by                          | What it is                                                                                                                                                                                                                        |
| ---------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CI_TOKEN`       | `update-deps.yml`, `release.yml` | PAT with `contents` and `pull-requests` write, so the opened PR triggers CI. `release.yml` passes it to the release step as `CI_TOKEN`, for release hooks that need it.                                                           |
| `GH_TOKEN`       | `ci.yml`, `release.yml`          | Optional. PAT for a build that calls the GitHub API. Reaches a `ci.yml` build as `GITHUB_TOKEN`, and a `release.yml` docker build as the `GH_TOKEN` BuildKit secret. Unset, the `ci.yml` build falls back to the automatic token. |
| `NPM_CI_TOKEN`   | `release.yml`                    | npm automation token with publish access                                                                                                                                                                                          |
| `CI_SIGNING_KEY` | `release.yml`                    | Private SSH key that signs the release commit and tag. Add the matching public key to your GitHub account as a Signing Key so the signature verifies as you. Use a dedicated, passphrase-less key, not your personal auth key.    |

`GITHUB_TOKEN` is provided automatically. The release wrapper grants it `contents: write` to push the release commit and tag and to create the GitHub release.

## GitHub repo settings

The `github` OpenTofu module manages a repo's GitHub settings and its Actions [secrets](#secrets). Use it from the project's `github.tofu`:

```hcl
# github.tofu
terraform {
  backend "s3" {
    profile = "adamhl8"
    bucket  = "<state-bucket>"
    key     = "adamhl8/<repo>.tfstate"
    region  = "<region>"
  }
}

module "github" {
  source    = "./node_modules/@adamhl8/configs/dist/tofu/github"
  repo_name = "<repo>"
  actions_secrets = {
    NPM_CI_TOKEN = true
  }
  repo_settings = {
    visibility = "public"
  }
}
```

The repo's description, homepage, and topics come from the `description`, `homepage`, and `keywords` in `package.json`. A homepage that points at the repo itself is left out. The repo only allows squash merges, which use the PR title as the commit message, and deletes branches once they're merged. Secret scanning, push protection, and vulnerability alerts are on.

`actions_secrets` picks the secrets to set. `CI_SIGNING_KEY` and `CI_TOKEN` are on by default, and `NPM_CI_TOKEN` and `GH_TOKEN` are off. `additional_secrets` adds other secrets by name. Each value is read from `~/homelab/secrets/credentials.yaml` (a sops file) under the secret's lowercased name. A secret on the repo that the module doesn't manage shows up as a warning in `tofu plan`, naming the secrets, and doesn't fail the plan.

The `prepare` task runs `tofu init -upgrade`, and the `tofu-check` task (which `build` runs) checks for drift with `tofu plan`. See [bask tasks](#bask-tasks) for when they run.

## Developing this repo

bun links a dependency's `package.json` bin executables into the local `node_modules/.bin`, but not the bins of the package being developed itself. This repo depends on itself (`"@adamhl8/configs": "file:."`) so that its own bins can be run directly, e.g. `adamhl8-bunfig` instead of `src/adamhl8-bunfig/index.ts`. That's also why this repo's `bask.ts` runs `bundle` before the `prepare` task: the bins point at `dist/`, so those builds need to be available.

The self-dependency is a symlink to the repo root, so it always has the current `dist/`. After adding or moving an export, run `bunx bask bundle`, or type checks of code that imports the new export fail. This needs bun 1.4.4 or later, because older versions make a copy at install time with the `isolated` linker.

`bun.lock` records this repo's bins on the self-dependency's entry, and `bun install` doesn't update an existing entry. After adding a bin, add it to that entry by hand, or `bun install` fails in the `prepare` task with `Script not found`. Running `rm bun.lock && bun install` also updates the entry, but it can pick up newer dependency versions.
