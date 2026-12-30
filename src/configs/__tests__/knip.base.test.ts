import { describe, expect, it, setDefaultTimeout } from "bun:test"

import { createProject, ROOT } from "#__tests__/create-project.ts"

setDefaultTimeout(60_000)

const createKnipFile = (userConfig: object) =>
  `import { knipConfig } from "${ROOT}/src/index.ts"\n\nexport default knipConfig(${JSON.stringify(userConfig)})\n`

const ROOT_FILES = {
  "knip.ts": createKnipFile({}),
  "tsconfig.json": JSON.stringify({ extends: `${ROOT}/src/configs/tsconfig.base.json` }),
}

const createSourceFiles = (dir: string) => ({
  [`${dir}/src/index.ts`]: 'import "./used.ts"\n',
  [`${dir}/src/used.ts`]: "",
  [`${dir}/src/unused.ts`]: "",
  [`${dir}/src/__tests__/index.test.ts`]: 'import "./helper.ts"\n',
  [`${dir}/src/__tests__/helper.ts`]: "",
  [`${dir}/src/__tests__/fixtures/fixture.ts`]: "",
})

const NORMAL_REPO = {
  ...ROOT_FILES,
  "package.json": JSON.stringify({ name: "normal-repo", type: "module" }),
  ...createSourceFiles("."),
}

const MONOREPO = {
  ...ROOT_FILES,
  "package.json": JSON.stringify({ name: "monorepo", type: "module", workspaces: ["packages/*"] }),
  ...createSourceFiles("."),
  "packages/lib/package.json": JSON.stringify({ name: "lib", type: "module" }),
  ...createSourceFiles("packages/lib"),
}

const runKnip = async (files: Record<string, string>, args: string[]) => {
  const { run } = await createProject(files)
  // Include stderr, because knip prints its configuration hints there.
  const { stdout, stderr } = await run`knip-bun ${args}`.nothrow()
  return `${stdout}\n${stderr}`
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
}

const KNIP_RUNS: { name: string; args: string[] }[] = [
  { name: "knip", args: [] },
  { name: "knip --production", args: ["--production"] },
]

describe.each(KNIP_RUNS)("knipConfig with $name", ({ args }) => {
  it("should only report the unused file in a normal repo", async () => {
    const lines = await runKnip(NORMAL_REPO, args)

    expect(lines).toStrictEqual(["Unused files (1)", "src/unused.ts"])
  })

  it("should only report the unused files of the root and the packages in a monorepo", async () => {
    const lines = await runKnip(MONOREPO, args)

    expect(lines).toStrictEqual(["Unused files (2)", "packages/lib/src/unused.ts", "src/unused.ts"])
  })

  it("should keep the base's `project` when a monorepo adds an entry for its packages", async () => {
    const files = {
      ...MONOREPO,
      "knip.ts": createKnipFile({ workspaces: { "packages/*": { entry: ["src/index.ts!", "src/server.ts!"] } } }),
      "packages/lib/src/server.ts": "",
    }
    const lines = await runKnip(files, args)

    expect(lines).toStrictEqual(["Unused files (2)", "packages/lib/src/unused.ts", "src/unused.ts"])
  })
})
