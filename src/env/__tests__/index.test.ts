import { describe, expect, it } from "bun:test"
import path from "node:path"

import { parseEnv, requireWhen } from "#env/index.ts"
import { createShell } from "#test-utils/shell.ts"
import { minimalEnv } from "#test-utils/shell/env.ts"

const INVALID_ENV = path.join(import.meta.dir, "fixtures/invalid-env.ts")

describe("parseEnv", () => {
  it("should return the coerced env without undeclared keys", () => {
    const env = parseEnv(
      { API_URL: "string.url", PORT: "number", DEBUG: "boolean = false" },
      { env: { API_URL: "https://example.com", PORT: "8080", OTHER: "other" } },
    )

    expect(env).toStrictEqual({ API_URL: "https://example.com", PORT: 8080, DEBUG: false })
  })

  it("should treat an empty var as unset", () => {
    const env = parseEnv(
      { PORT: "number = 3000", "API_URL?": "string.url", TOKEN: requireWhen(false, "string > 0", "dev") },
      { env: { PORT: "", API_URL: "", TOKEN: "" } },
    )

    expect(env).toStrictEqual({ PORT: 3000, TOKEN: "dev" })
  })

  it("should keep an empty var when `emptyAsUndefined` is off", () => {
    const env = parseEnv({ PREFIX: "string = 'app'" }, { env: { PREFIX: "" }, emptyAsUndefined: false })

    expect(env).toStrictEqual({ PREFIX: "" })
  })

  it("should print every issue and exit when the env is invalid", async () => {
    const run = createShell({ env: minimalEnv({ API_URL: "nope", PORT: "abc", LOG_LEVEL: "loud" }) })

    const { stdout, stderr, exitCode } = await run`bun ${INVALID_ENV}`.nothrow()

    expect(exitCode).toBe(1)
    expect(stdout).toBe("")
    expect(stderr.split("\n").toSorted()).toStrictEqual([
      "API_TOKEN must be a string (was missing)",
      'API_URL must be a URL string (was "nope")',
      'LOG_LEVEL must be "debug" or "info" (was "loud")',
      'PORT must be a number (was "abc")',
    ])
  })
})

describe("requireWhen", () => {
  it("should validate and coerce a set value", () => {
    const env = parseEnv(
      {
        REQUIRED: requireWhen(true, "number"),
        OPTIONAL: requireWhen(false, "number"),
        FALLBACK: requireWhen(false, "number", 1),
      },
      { env: { REQUIRED: "2", OPTIONAL: "3", FALLBACK: "4" } },
    )

    expect(env).toStrictEqual({ REQUIRED: 2, OPTIONAL: 3, FALLBACK: 4 })
  })

  it("should omit an unset var that has no fallback", () => {
    const env = parseEnv({ OPTIONAL: requireWhen(false, "string") }, { env: {} })

    expect(env).toStrictEqual({})
  })

  it("should use a fallback that the type would reject", () => {
    const env = parseEnv({ TOKEN: requireWhen(false, "string > 0", "") }, { env: {} })

    expect(env).toStrictEqual({ TOKEN: "" })
  })
})
