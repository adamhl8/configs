import { describe, expect, it, setDefaultTimeout } from "bun:test"
import path from "node:path"

import { build } from "tsdown"

import { tsdownConfig } from "#configs/tsdown.base.ts"
import { copyFixture } from "#test-utils/fixture.ts"

setDefaultTimeout(60_000)

const BUNDLED_DEPENDENCY = path.join(import.meta.dir, "fixtures/bundled-dependency")
const CONSUMER = path.join(import.meta.dir, "fixtures/consumer")
// Any small package works here. This one is already installed, so the test doesn't need the registry.
const DEPENDENCY_ROOT = path.resolve(import.meta.dir, "../../../node_modules/ts-explicit-errors")

describe("tsdownConfig", () => {
  // `bun pm pack` drops every `node_modules` dir, so the import fails if a bundled dependency is left in one.
  it("should ship a bundled dependency that a consumer can import", async () => {
    const { dir } = await copyFixture(BUNDLED_DEPENDENCY, { packageRoot: DEPENDENCY_ROOT })
    await build({ ...tsdownConfig({ platform: "neutral" }), cwd: dir, config: false, logLevel: "silent" })

    const consumer = await copyFixture(CONSUMER, { packageRoot: dir })
    const { stdout } =
      await consumer.run`bun -e ${'import { message } from "bundled-dependency"; console.log(message)'}`

    expect(stdout).toBe("bundled")
  })
})
