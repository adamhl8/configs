import { describe, expect, it, setDefaultTimeout } from "bun:test"

import { createProject, ROOT } from "#__tests__/create-project.ts"

setDefaultTimeout(60_000)

/** Lists the files that a project with the base tsconfig checks, when it has `files`. */
const listCheckedFiles = async (files: string[]) => {
  const { run } = await createProject({
    "tsconfig.json": JSON.stringify({ extends: `${ROOT}/src/configs/tsconfig.base.json` }),
    ...Object.fromEntries(files.map((file) => [file, ""])),
  })
  const { stdout } = await run`tsc --showConfig`
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion - trust the shape that `tsc --showConfig` prints
  const config = JSON.parse(stdout) as { files: string[] }
  return config.files.toSorted()
}

describe("tsconfig.base.json", () => {
  it("should leave out the `dist/` of the project and of its packages", async () => {
    const checkedFiles = await listCheckedFiles([
      "dist/index.js",
      "packages/lib/dist/index.js",
      "packages/lib/src/index.ts",
      "src/index.ts",
    ])

    expect(checkedFiles).toStrictEqual(["./packages/lib/src/index.ts", "./src/index.ts"])
  })

  it("should include dotfiles and dot folders, but not `node_modules`", async () => {
    const checkedFiles = await listCheckedFiles([
      ".config/.hidden.ts",
      ".config/scripts/build.ts",
      ".release-it.ts",
      "node_modules/.bun/lib/index.ts",
      "node_modules/.hidden.ts",
      "src/.hidden.ts",
      "src/index.ts",
    ])

    expect(checkedFiles).toStrictEqual([
      "./.config/.hidden.ts",
      "./.config/scripts/build.ts",
      "./.release-it.ts",
      "./src/.hidden.ts",
      "./src/index.ts",
    ])
  })
})
