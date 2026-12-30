import { describe, expect, it, setDefaultTimeout } from "bun:test"
import path from "node:path"

import bun from "bun"

import { createProject, ROOT } from "#__tests__/create-project.ts"

setDefaultTimeout(60_000)

const DTS_TSCONFIG = '{ "extends": "@adamhl8/configs/tsconfig" }\n'
const NO_DTS_TSCONFIG = '{ "extends": "@adamhl8/configs/tsconfig/no-dts" }\n'

const PUBLISHES_TYPES = JSON.stringify({ types: "./dist/index.d.ts" })
const NO_TYPES = JSON.stringify({})

const syncTsconfig = async (tsconfig: string, files: Record<string, string>) => {
  const { dir, run } = await createProject({ "tsconfig.json": tsconfig, ...files })
  // Run the source, because the `adamhl8-tsconfig` bin runs the last build.
  await run`bun ${path.join(ROOT, "src/adamhl8-tsconfig/index.ts")}`
  return bun.file(path.join(dir, "tsconfig.json")).text()
}

describe("adamhl8-tsconfig", () => {
  it("should turn `declaration` on in a normal repo that publishes types", async () => {
    const tsconfig = await syncTsconfig(NO_DTS_TSCONFIG, { "package.json": PUBLISHES_TYPES })

    expect(tsconfig).toBe(DTS_TSCONFIG)
  })

  it("should turn `declaration` off in a normal repo that doesn't publish types", async () => {
    const tsconfig = await syncTsconfig(DTS_TSCONFIG, { "package.json": NO_TYPES })

    expect(tsconfig).toBe(NO_DTS_TSCONFIG)
  })

  it("should turn `declaration` on in a monorepo when one package publishes types", async () => {
    const tsconfig = await syncTsconfig(NO_DTS_TSCONFIG, {
      "package.json": JSON.stringify({ workspaces: ["packages/*"] }),
      "packages/a/package.json": NO_TYPES,
      "packages/b/package.json": PUBLISHES_TYPES,
    })

    expect(tsconfig).toBe(DTS_TSCONFIG)
  })

  it("should ignore types from outside of a monorepo's packages", async () => {
    const tsconfig = await syncTsconfig(DTS_TSCONFIG, {
      // Use `**`, because `packages/*` never looks in a `node_modules`.
      "package.json": JSON.stringify({ workspaces: ["packages/**"] }),
      "packages/a/package.json": NO_TYPES,
      "packages/a/node_modules/dependency/package.json": PUBLISHES_TYPES,
      "examples/package.json": PUBLISHES_TYPES,
    })

    expect(tsconfig).toBe(NO_DTS_TSCONFIG)
  })
})
