import { describe, expect, it, setDefaultTimeout } from "bun:test"

import { createProject, ROOT } from "#__tests__/create-project.ts"

setDefaultTimeout(60_000)

const OXLINT_CONFIG = `import { oxlintConfig } from "${ROOT}/src/index.ts"\n\nexport default oxlintConfig()\n`
const CODE_WITH_BUN_SUGGESTION = `import { spawnSync } from "node:child_process"\n\nspawnSync("ls")\n`

const RUNTIME_FILES = ["packages/lib/src/index.ts", "packages/lib/src/nested/file.ts", "src/index.ts"]
const TEST_AND_TOOLING_FILES = [
  "packages/lib/scripts/tool.ts",
  "packages/lib/src/__tests__/helper.ts",
  "packages/lib/src/index.test.ts",
  "packages/lib/src/test-setup.ts",
  "packages/lib/src/test-utils.ts",
  "scripts/tool.ts",
  "src/__tests__/helper.ts",
]
const ALL_FILES = [...RUNTIME_FILES, ...TEST_AND_TOOLING_FILES]

interface OxlintReport {
  diagnostics: { code: string; filename: string }[]
}

const getFilesWithBunSuggestions = async (engine: "bun" | "node") => {
  const { run } = await createProject({
    "package.json": JSON.stringify({ engines: { [engine]: "*" } }),
    "oxlint.config.ts": OXLINT_CONFIG,
    ...Object.fromEntries(ALL_FILES.map((file) => [file, CODE_WITH_BUN_SUGGESTION])),
  })
  const { stdout } = await run`oxlint --format json`.nothrow()

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion - trust the shape that `oxlint --format json` prints
  const { diagnostics } = JSON.parse(stdout) as OxlintReport
  const bunSuggestions = diagnostics.filter(({ code }) => code.startsWith("bunisms("))
  return bunSuggestions.map(({ filename }) => filename).toSorted()
}

describe("oxlintConfig", () => {
  it("should only suggest Bun APIs outside of runtime code in a Node project", async () => {
    const files = await getFilesWithBunSuggestions("node")

    expect(files).toStrictEqual(TEST_AND_TOOLING_FILES)
  })

  it("should suggest Bun APIs everywhere in a Bun project", async () => {
    const files = await getFilesWithBunSuggestions("bun")

    expect(files).toStrictEqual(ALL_FILES.toSorted())
  })
})
