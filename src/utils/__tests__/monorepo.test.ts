import { describe, expect, it } from "bun:test"
import path from "node:path"

import { createProject, ROOT } from "#__tests__/create-project.ts"

const SCRIPT = `
  import path from "node:path"
  import { listPackageDirs } from "${ROOT}/src/utils/monorepo.ts"
  console.log(JSON.stringify(listPackageDirs().map((dir) => path.relative(process.cwd(), dir))))
`

const listDirsFrom = async (files: Record<string, string>, cwd: string) => {
  const { dir, run } = await createProject(files)
  const { stdout } = await run`bun -e ${SCRIPT}`.cwd(path.join(dir, cwd))
  return JSON.parse(stdout) as unknown
}

describe("listPackageDirs", () => {
  it("should find the packages when the repo's path has glob characters", async () => {
    const files = {
      "[a]{b,c}/package.json": JSON.stringify({ workspaces: ["packages/*"] }),
      "[a]{b,c}/packages/web/package.json": "{}",
    }

    expect(await listDirsFrom(files, "[a]{b,c}")).toStrictEqual(["", "packages/web"])
  })

  it("should not treat a separate repo inside a monorepo as part of it", async () => {
    const files = {
      "package.json": JSON.stringify({ workspaces: ["packages/*"] }),
      "packages/web/package.json": "{}",
      // `.git` is a file in a worktree or a submodule.
      "tools/other/.git": "gitdir: elsewhere",
      "tools/other/package.json": "{}",
    }

    expect(await listDirsFrom(files, "tools/other")).toStrictEqual([""])
  })
})
