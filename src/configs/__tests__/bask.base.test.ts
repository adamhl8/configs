import { describe, expect, it, setDefaultTimeout } from "bun:test"
import { existsSync } from "node:fs"
import path from "node:path"

import bun from "bun"

import { createProject, ROOT } from "#__tests__/create-project.ts"

setDefaultTimeout(60_000)

const README = "# Title\n\n<!-- toc -->\n\n<!-- tocstop -->\n\n## Section\n"
const README_WITH_TOC = "# Title\n\n<!-- toc -->\n\n- [Section](#section)\n\n<!-- tocstop -->\n\n## Section\n"

const LINT_PROJECT = {
  "bask.ts": `export { lint } from "${ROOT}/src/configs/bask.base.ts"\n`,
  "package.json": JSON.stringify({ name: "project", type: "module", knip: { entry: ["bask.ts!", "src/index.ts!"] } }),
  "tsconfig.json": JSON.stringify({
    extends: `${ROOT}/src/configs/tsconfig.base.json`,
    compilerOptions: { types: [] },
    include: ["src"],
  }),
  "src/index.ts": "export {}\n",
  ".gitignore": "ignored/\n",
}

describe("lint", () => {
  it("should update the table of contents in every README", async () => {
    const { dir, run } = await createProject({
      ...LINT_PROJECT,
      "README.md": README,
      "packages/lib/README.md": README,
      "ignored/README.md": README,
      "deleted/README.md": README,
    })
    await run`git init`
    await run`git add --all`
    await run`rm deleted/README.md`
    await run`bask lint`

    const read = async (file: string) => bun.file(path.join(dir, file)).text()

    expect(await read("README.md")).toBe(README_WITH_TOC)
    expect(await read("packages/lib/README.md")).toBe(README_WITH_TOC)
    expect(await read("ignored/README.md")).toBe(README)
  })
})

// A stand-in for the real `npm-check-updates`, which gets the versions from npm.
const FAKE_NPM_CHECK_UPDATES = `#!/bin/sh
sed 's/1.0.0/2.0.0/' package.json > bumped.json && mv bumped.json package.json
`

// A stand-in for the real `pi`, which is a paid service.
// It writes its last argument, the prompt, to a file.
const FAKE_PI = `#!/bin/sh
for prompt; do :; done
echo "$prompt" > prompt.md
`

/** Creates a `package.json` with an optional peer dependency, because `bun install` doesn't download those. */
const createPackageJson = (name: string, dependency: string, fields: object = {}) =>
  JSON.stringify({
    name,
    peerDependencies: { [dependency]: "^1.0.0" },
    peerDependenciesMeta: { [dependency]: { optional: true } },
    ...fields,
  })

const MONOREPO = {
  "package.json": createPackageJson("monorepo", "react", { workspaces: ["packages/*"] }),
  "packages/a/package.json": createPackageJson("a", "hono"),
  "packages/b/package.json": createPackageJson("b", "hono"),
}

const bumpDeps = async (files: Record<string, string>) => {
  const { dir, run } = await createProject({
    "bask.ts": `export { bumpDeps } from "${ROOT}/src/configs/bask.base.ts"\n`,
    // Use a registry that doesn't exist, so nothing can come from npm.
    ".npmrc": "registry=http://127.0.0.1:9/\n",
    // Use the hoisted linker, because the isolated one replaces each `node_modules` by itself.
    "bunfig.toml": '[install]\nlinker = "hoisted"\n',
    "bin/npm-check-updates": FAKE_NPM_CHECK_UPDATES,
    "bin/pi": FAKE_PI,
    ...files,
  })
  await run`chmod +x bin/npm-check-updates bin/pi`
  // Set `HOME`, so `bun install` doesn't read the developer's own settings.
  const { exitCode } = await run`HOME="$PWD" PATH="$PWD/bin:$PATH" bask bump-deps --report`.nothrow()

  const promptFile = bun.file(path.join(dir, "prompt.md"))
  const prompt = (await promptFile.exists()) ? await promptFile.text() : ""
  const changes = prompt.split("## Changed ranges\n").at(1)?.trim().split("\n")
  return { dir, exitCode, changes }
}

describe("bump-deps", () => {
  it("should bump and report the ranges of a normal repo", async () => {
    const { changes } = await bumpDeps({ "package.json": createPackageJson("normal-repo", "react") })

    expect(changes).toStrictEqual(["peerDependencies react: ^1.0.0 -> ^2.0.0"])
  })

  it("should bump the root and every package in a monorepo, and report each change once", async () => {
    const { changes } = await bumpDeps(MONOREPO)

    expect(changes).toStrictEqual([
      "peerDependencies react: ^1.0.0 -> ^2.0.0 (root)",
      "peerDependencies hono: ^1.0.0 -> ^2.0.0 (packages/a, packages/b)",
    ])
  })

  it("should delete the `node_modules` of the root and every package", async () => {
    const { dir } = await bumpDeps({
      ...MONOREPO,
      "node_modules/old/package.json": "{}",
      "packages/a/node_modules/old/package.json": "{}",
    })

    expect(existsSync(path.join(dir, "node_modules/old"))).toBe(false)
    expect(existsSync(path.join(dir, "packages/a/node_modules/old"))).toBe(false)
  })

  it("should delete nothing when a package's bump fails", async () => {
    const { dir, exitCode } = await bumpDeps({
      ...MONOREPO,
      "node_modules/old/package.json": "{}",
      "bin/npm-check-updates": '#!/bin/sh\n[ "$(basename "$PWD")" != a ]\n',
    })

    expect(exitCode).toBe(1)
    expect(existsSync(path.join(dir, "node_modules/old"))).toBe(true)
  })
})
