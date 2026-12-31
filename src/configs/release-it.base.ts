// oxlint-disable no-template-curly-in-string - These aren't real string templates, they are templates replaced by release-it
import process from "node:process"

import type { Config } from "release-it"

import { resolveReleaseScope } from "#configs/release-it/scope.ts"
import { createMergeConfigFn } from "#merge-config.ts"
import { configFilePath } from "#utils/paths.ts"

// release-it's `Hooks` type only lists the hooks of its built-in plugins.
type PluginHooks = Partial<Record<`${"before" | "after"}:${string}`, string | string[]>>
type ReleaseItConfig = Config & { hooks?: PluginHooks }

const { tagPrefix, tagPattern, includePaths } = resolveReleaseScope(process.cwd())

const baseConfig = {
  hooks: {
    "before:init": "bunx bask build",
    // Update `bun.lock` because it has the version of each package in a monorepo.
    // Rebuild after the version bump because tsdown inlines the `package.json` version into the bundle.
    // Use an array so a project's own `after:bump` array is appended to it instead of replacing it.
    "after:bump": ["bun install --lockfile-only", "bunx bask bundle"],
    "after:release-it-git-cliff:beforeRelease": "bun oxfmt CHANGELOG.md",
  },
  plugins: {
    "release-it-git-cliff": {
      config: configFilePath("cliff.base.toml"),
      output: "CHANGELOG.md",
      tagPattern,
      includePaths,
    },
  },
  git: {
    commitMessage: "release: ${tagName}",
    // Commit `bun.lock` too, because release-it only stages the folder it runs in.
    commitArgs: ["--all"],
    // Set the prefix explicitly because release-it only detects a `v`, and only from an existing tag.
    tagName: `${tagPrefix}\${version}`,
    tagAnnotation: "release ${tagName}",
    addUntrackedFiles: true,
  },
  github: {
    release: true,
    releaseName: "${tagName}",
  },
  npm: {
    publishPackageManager: "bun",
    publishPath: "",
    publishArgs: ["--ignore-scripts"],
  },
} as const satisfies ReleaseItConfig

export const releaseItConfig = createMergeConfigFn<ReleaseItConfig, typeof baseConfig>(baseConfig)
