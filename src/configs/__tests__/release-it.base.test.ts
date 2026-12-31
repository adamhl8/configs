// oxlint-disable no-template-curly-in-string - release-it replaces `${version}` itself
import { describe, expect, it } from "bun:test"
import path from "node:path"

import { createProject, ROOT } from "#__tests__/create-project.ts"
import type { releaseItConfig } from "#configs/release-it.base.ts"

const ROOT_FILES = {
  ".release-it.ts": `import { releaseItConfig } from "${ROOT}/src/index.ts"\n\nexport default releaseItConfig()\n`,
}

const NORMAL_REPO = {
  ...ROOT_FILES,
  "package.json": JSON.stringify({ name: "normal-repo" }),
}

// `web` uses `core` only through `shared`, and `core` and `shared` depend on each other.
const MONOREPO = {
  ...ROOT_FILES,
  "package.json": JSON.stringify({ name: "monorepo", private: true, workspaces: ["packages/*"] }),
  "packages/web/package.json": JSON.stringify({
    name: "@scope/web",
    dependencies: { "@scope/public": "workspace:*" },
    devDependencies: { "@scope/shared": "workspace:*", hono: "^4.0.0" },
  }),
  "packages/public/package.json": JSON.stringify({ name: "@scope/public" }),
  "packages/shared/package.json": JSON.stringify({
    name: "@scope/shared",
    private: true,
    dependencies: { "@scope/core": "workspace:*" },
  }),
  "packages/core/package.json": JSON.stringify({
    name: "@scope/core",
    private: true,
    devDependencies: { "@scope/shared": "workspace:*" },
  }),
  "packages/unused/package.json": JSON.stringify({ name: "@scope/unused", private: true }),
}

/** Loads the project's config from `packageDir`, and returns the settings that depend on that folder. */
const loadScope = async (files: Record<string, string>, packageDir = ".") => {
  const { dir, run } = await createProject(files)
  const script = `import config from "${dir}/.release-it.ts"; console.log(JSON.stringify(config))`
  const { stdout } = await run`bun -e ${script}`.cwd(path.join(dir, packageDir))

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion - the script prints what `releaseItConfig` returns
  const { git, plugins } = JSON.parse(stdout) as ReturnType<typeof releaseItConfig>
  const { tagPattern, includePaths } = plugins["release-it-git-cliff"]
  return { tagName: git.tagName, tagPattern, includePaths }
}

describe("releaseItConfig", () => {
  it("should count every commit in a normal repo", async () => {
    expect(await loadScope(NORMAL_REPO)).toStrictEqual({
      tagName: "v${version}",
      tagPattern: undefined,
      includePaths: [],
    })
  })

  it("should treat a monorepo's root like a normal repo", async () => {
    expect(await loadScope(MONOREPO)).toStrictEqual(await loadScope(NORMAL_REPO))
  })

  it("should only count commits in a package and in the private packages it uses", async () => {
    expect(await loadScope(MONOREPO, "packages/web")).toStrictEqual({
      tagName: "web@${version}",
      tagPattern: "^web@",
      includePaths: ["packages/web/**", "packages/shared/**", "packages/core/**"],
    })
  })
})
