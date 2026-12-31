import type { KnipConfig, KnipConfiguration } from "knip"

import type { ArgsMergeConfigFn } from "#merge-config.ts"
import { createArgsMergeConfigFn } from "#merge-config.ts"
import { readPackageJson } from "#utils/package-json.ts"

type KnipCliArgs = Parameters<Extract<KnipConfig, (...args: never[]) => unknown>>[0]

/**
 * The CLI arguments knip passes to its config. Wrap them in an interface so a hover shows `KnipArgs` instead of every
 * option. Export it so a project's `knip.ts` can name it in its declarations.
 */
// oxlint-disable-next-line typescript/no-empty-interface, typescript/no-empty-object-type - name knip's CLI args so a hover shows the name, not every option
export interface KnipArgs extends KnipCliArgs {}

// Mark `**/*` with `!`, because `knip --production` only reads marked patterns.
// Mark the `__tests__` exclusion too, so it applies only to the production run.
// Exclude fixtures with negated `project` globs because knip hints to remove an `ignore` glob that hides nothing.
const PROJECT_PATTERNS = ["**/*!", "!**/__tests__/**!", "!**/fixtures/**", "!**/fixture/**"]

// The settings that are different in a monorepo.
// Their types are plain, because a project's `knip.ts` can't emit declarations with knip's own.
interface ProjectConfig {
  project?: string[]
  workspaces?: Record<string, { project: string[] }>
}

/** Sets `project` for the root and every package in a monorepo, because a top-level one never reaches the packages. */
const createProjectConfig = (): ProjectConfig => {
  const { workspaces } = readPackageJson()
  if (workspaces.length === 0) return { project: PROJECT_PATTERNS }

  const workspaceConfigs = Object.fromEntries(
    [".", ...workspaces].map((workspace) => [workspace, { project: PROJECT_PATTERNS }]),
  )
  return { workspaces: workspaceConfigs }
}

/** Builds the base config for one knip run. `knip --production` leaves out tests and devDependencies. */
const createBaseConfig = ({ production }: KnipArgs) => {
  const isProduction = production === true
  return {
    ...createProjectConfig(),
    bun: {
      // List `bask.ts` because bask loads it by path and nothing imports it.
      // Add it here because a top-level `entry` replaces knip's default entries, and knip ignores one in a monorepo.
      entry: ["**/*.test.ts", "bask.ts"],
    },
    // Keep an export that its own module uses, so a test can import it from that module.
    // Any other export that only tests use still shows up.
    ignoreExportsUsedInFile: isProduction,
    // Skip binaries in the production run, because it ignores devDependencies and reports the dev tools that configs run.
    // Mark each branch `as const`, because the outer `as const` doesn't reach into a conditional.
    exclude: isProduction ? (["binaries"] as const) : ([] as const),
  } as const satisfies KnipConfiguration
}

type BaseConfig = ReturnType<typeof createBaseConfig>

// Return the config as a function, because knip calls it with its CLI arguments and the production run needs its own settings.
// Annotate the export so the published types name knip's types instead of spelling them out.
export const knipConfig: ArgsMergeConfigFn<KnipConfiguration, BaseConfig, KnipArgs> = createArgsMergeConfigFn<
  KnipConfiguration,
  BaseConfig,
  KnipArgs
>(createBaseConfig)
