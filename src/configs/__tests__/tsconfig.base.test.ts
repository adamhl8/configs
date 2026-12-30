import { describe, expect, it, setDefaultTimeout } from "bun:test"

import { createProject, ROOT } from "#__tests__/create-project.ts"

setDefaultTimeout(60_000)

describe("tsconfig.base.json", () => {
  it("should leave out the `dist/` of the project and of its packages", async () => {
    const { run } = await createProject({
      "tsconfig.json": JSON.stringify({ extends: `${ROOT}/src/configs/tsconfig.base.json` }),
      "dist/index.js": "",
      "packages/lib/dist/index.js": "",
      "packages/lib/src/index.ts": "",
      "src/index.ts": "",
    })
    const { stdout } = await run`tsc --showConfig`
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion - trust the shape that `tsc --showConfig` prints
    const { files } = JSON.parse(stdout) as { files: string[] }

    expect(files.toSorted()).toStrictEqual(["./packages/lib/src/index.ts", "./src/index.ts"])
  })
})
